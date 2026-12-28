import type { NextRequest } from "next/server";
import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import { jsonWithCors } from "@/lib/cors";
import {
  isStaffRole,
  requiresMfaForRole,
  type StaffRole,
} from "@/lib/attendance-auth";
import {
  createSupabaseAdminClient,
  inspectSupabaseServiceKey,
  writeAuditLog,
} from "@/lib/supabase-admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getClientIp } from "@/lib/rate-limit";
import { isStudentMode } from "@/lib/app-mode";

export type StaffVerificationResult =
  | {
      ok: true;
      adminClient: SupabaseClient;
      user: User;
      role: StaffRole;
      displayName: string;
      programId: string | null;
      aal: "aal1" | "aal2";
    }
  | {
      ok: false;
      response: ReturnType<typeof jsonWithCors>;
    };

interface JwtClaims {
  aal?: string;
  amr?: Array<{ method?: string } | string>;
  sub?: string;
  iss?: string;
}

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

const TRUSTED_EXACT_ORIGINS = new Set([
  "https://localhost",
  "capacitor://localhost",
  "http://localhost",
  "http://localhost:3000",
  "https://uniflow-blond.vercel.app",
]);

function isTrustedOrigin(origin: string, requestHost: string | null): boolean {
  if (TRUSTED_EXACT_ORIGINS.has(origin)) return true;
  if (
    origin.startsWith("http://localhost:") ||
    origin.startsWith("https://localhost:") ||
    (origin.startsWith("https://uniflow") && origin.endsWith(".vercel.app"))
  ) {
    return true;
  }
  if (requestHost) {
    try {
      const parsed = new URL(origin);
      if (parsed.host.toLowerCase() === requestHost.toLowerCase()) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function decodeVerifiedJwtClaims(jwt: string): JwtClaims | null {
  try {
    const parts = jwt.split(".");
    if (parts.length < 2) return null;
    const payloadRaw = Buffer.from(parts[1], "base64url").toString("utf8");
    return JSON.parse(payloadRaw) as JwtClaims;
  } catch {
    return null;
  }
}

function resolveAalFromJwt(jwt: string): "aal1" | "aal2" {
  const claims = decodeVerifiedJwtClaims(jwt);
  if (!claims) return "aal1";
  if (claims.aal === "aal2") return "aal2";
  if (Array.isArray(claims.amr)) {
    const hasMfaMethod = claims.amr.some((item) => {
      const method =
        typeof item === "string"
          ? item.toLowerCase()
          : (item?.method ?? "").toLowerCase();
      return (
        method === "totp" ||
        method === "mfa/totp" ||
        method === "webauthn" ||
        method === "mfa"
      );
    });
    if (hasMfaMethod) return "aal2";
  }
  return "aal1";
}

function createTokenBoundUserClient(accessToken: string): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;

  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Zero-Trust Server Verification for ALL /api/staff/* endpoints:
 * 1. Validates server service_role configuration.
 * 2. Enforces strict Origin validation on mutating (POST/PATCH/PUT/DELETE) staff requests.
 * 3. Authenticates via Authorization: Bearer <access_token> first, with SSR cookie fallback.
 * 4. Resolves MFA AAL2 from verified JWT claims and/or token-bound/cookie Supabase client.
 * 5. Verifies role & checks is_suspended (instant Emergency Kill Switch enforcement even with active JWT).
 * 6. Enforces MFA AAL2 strictly on all staff requests without exception.
 */
export async function verifyStaffRequest(
  request: NextRequest,
  options: {
    allowedRoles: StaffRole[];
  }
): Promise<StaffVerificationResult> {
  // Defense-in-depth: block all staff APIs with 404 when running in isolated student mode
  if (isStudentMode()) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { code: "NOT_FOUND", error: "Not Found" },
        { status: 404 }
      ),
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "SUPABASE_NOT_CONFIGURED",
          reason: "MISSING_PUBLIC_SUPABASE_ENV",
          error: "إعدادات Supabase غير مكتملة في الخادم.",
        },
        { status: 500 }
      ),
    };
  }

  const keyInfo = inspectSupabaseServiceKey();
  const adminClient = createSupabaseAdminClient();

  if (!adminClient || keyInfo.keyKind === "missing") {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "SERVICE_ROLE_MISSING",
          reason: "SUPABASE_SERVICE_ROLE_KEY_MISSING",
          error: "متغير البيئة SUPABASE_SERVICE_ROLE_KEY غير مضبوط في الخادم.",
        },
        { status: 503 }
      ),
    };
  }

  if (keyInfo.keyKind === "anon_or_publishable") {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "INVALID_SERVICE_ROLE_KEY",
          reason: "SUPABASE_SERVICE_ROLE_KEY_IS_ANON_OR_PUBLISHABLE",
          error:
            "خطأ إعدادات الخادم: متغير SUPABASE_SERVICE_ROLE_KEY يحتوي على مفتاح عام (anon/publishable) بدلاً من مفتاح service_role السري.",
          details: {
            detectedKeyKind: keyInfo.keyKind,
            jwtRoleClaim: keyInfo.jwtRoleClaim,
          },
        },
        { status: 500 }
      ),
    };
  }

  // Strict Origin check on mutating requests (CSRF / Cross-Origin Takeover protection)
  if (MUTATING_METHODS.has(request.method.toUpperCase())) {
    const originHeader = request.headers.get("origin");
    const hostHeader =
      request.headers.get("x-forwarded-host") || request.headers.get("host");
    if (originHeader && !isTrustedOrigin(originHeader, hostHeader)) {
      const ip = getClientIp(request);
      const ua = request.headers.get("user-agent") ?? "";
      await adminClient
        .from("staff_security_events")
        .insert({
          event_type: "origin_rejected",
          severity: "critical",
          ip_address: ip,
          user_agent: ua.slice(0, 300),
          reason: `طلب ${request.method} من مصدر غير موثوق: ${originHeader}`,
          metadata: { origin: originHeader, host: hostHeader, path: request.nextUrl.pathname },
        })
        .then(() => undefined, () => undefined);

      return {
        ok: false,
        response: jsonWithCors(
          request,
          {
            code: "FORBIDDEN_ORIGIN",
            reason: "UNTRUSTED_REQUEST_ORIGIN",
            error: "تم رفض الطلب أمنياً: مصدر الطلب (Origin) غير مصرح به.",
          },
          { status: 403 }
        ),
      };
    }
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  let user: User | null = null;
  let aal: "aal1" | "aal2" = "aal1";
  let authSource: "bearer" | "cookie" | "none" = "none";
  let bearerVerifyError: string | null = null;
  let userBoundClient: SupabaseClient | null = null;

  // 1) Try explicit Authorization: Bearer <access_token> first
  if (bearerToken) {
    const { data: adminUserData, error: adminAuthErr } =
      await adminClient.auth.getUser(bearerToken);

    if (!adminAuthErr && adminUserData.user) {
      user = adminUserData.user;
      authSource = "bearer";
      aal = resolveAalFromJwt(bearerToken);
      userBoundClient = createTokenBoundUserClient(bearerToken);
    } else {
      bearerVerifyError = adminAuthErr?.message ?? "invalid_bearer_token";
      const tokenClient = createTokenBoundUserClient(bearerToken);
      if (tokenClient) {
        const { data: anonUserData, error: anonErr } =
          await tokenClient.auth.getUser(bearerToken);
        if (!anonErr && anonUserData.user) {
          return {
            ok: false,
            response: jsonWithCors(
              request,
              {
                code: "SERVICE_ROLE_PROJECT_MISMATCH",
                reason: "ADMIN_AUTH_REJECTED_VALID_USER_TOKEN",
                error:
                  "عدم تطابق مفاتيح الخادم: جلسة المستخدم صالحة لكن SUPABASE_SERVICE_ROLE_KEY رفض التحقق (قد يخص مشروع Supabase آخر).",
                details: {
                  adminAuthError: bearerVerifyError,
                  userId: anonUserData.user.id,
                  serviceKeyKind: keyInfo.keyKind,
                },
              },
              { status: 500 }
            ),
          };
        }
      }
    }
  }

  // 2) Fallback to SSR cookies if Bearer was absent or failed
  if (!user) {
    const serverSupabase = await createServerSupabaseClient();
    if (serverSupabase) {
      const { data, error } = await serverSupabase.auth.getUser();
      if (!error && data.user) {
        user = data.user;
        authSource = "cookie";
        userBoundClient = serverSupabase;

        const { data: sessionData } = await serverSupabase.auth.getSession();
        const cookieToken = sessionData.session?.access_token;
        if (cookieToken) {
          aal = resolveAalFromJwt(cookieToken);
        }
        if (aal !== "aal2") {
          const { data: aalData } =
            await serverSupabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (aalData?.currentLevel === "aal2") {
            aal = "aal2";
          }
        }
      }
    }
  }

  if (!user) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "UNAUTHORIZED",
          reason: bearerToken ? "BEARER_AND_COOKIE_INVALID" : "NO_ACTIVE_SESSION",
          error: "غير مصرح: يرجى تسجيل الدخول في بوابة الكادر أولاً.",
          details: {
            hadBearerHeader: Boolean(bearerToken),
            bearerVerifyError,
          },
        },
        { status: 401 }
      ),
    };
  }

  if (aal !== "aal2" && userBoundClient) {
    try {
      const { data: aalData } =
        await userBoundClient.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.currentLevel === "aal2") {
        aal = "aal2";
      }
    } catch {
      // ignore if token-bound client cannot read session AAL
    }
  }

  // 3) Query public.user_roles via adminClient (including is_suspended & display_name)
  // Fallback cleanly if is_suspended column is not yet migrated
  type StaffRoleRow = {
    user_id: string;
    role: string;
    program_id: string | null;
    display_name?: string | null;
    is_suspended?: boolean | null;
    suspended_reason?: string | null;
  };

  let roleRow: StaffRoleRow | null = null;

  const fullRoleQuery = await adminClient
    .from("user_roles")
    .select("user_id, role, program_id, display_name, is_suspended, suspended_reason")
    .eq("user_id", user.id)
    .maybeSingle();

  let roleErr = fullRoleQuery.error;
  if (roleErr && roleErr.message?.includes("is_suspended")) {
    const legacyQuery = await adminClient
      .from("user_roles")
      .select("user_id, role, program_id, display_name")
      .eq("user_id", user.id)
      .maybeSingle();
    roleErr = legacyQuery.error;
    roleRow = (legacyQuery.data as StaffRoleRow | null) ?? null;
  } else {
    roleRow = (fullRoleQuery.data as StaffRoleRow | null) ?? null;
  }

  if (roleErr) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "USER_ROLES_QUERY_ERROR",
          reason: "ADMIN_CLIENT_ROLE_QUERY_FAILED",
          error: `تعذر التحقق من صلاحيات الحساب في قاعدة البيانات: ${roleErr.message}`,
          details: {
            userId: user.id,
            dbCode: roleErr.code ?? null,
            dbMessage: roleErr.message,
            serviceKeyKind: keyInfo.keyKind,
          },
        },
        { status: 500 }
      ),
    };
  }

  if (!roleRow) {
    let userClientRole: string | null = null;
    if (userBoundClient) {
      const { data: selfRoleRow } = await userBoundClient
        .from("user_roles")
        .select("role, program_id")
        .eq("user_id", user.id)
        .maybeSingle();
      userClientRole = (selfRoleRow?.role as string | null) ?? null;
    }

    if (userClientRole) {
      return {
        ok: false,
        response: jsonWithCors(
          request,
          {
            code: "SERVICE_ROLE_RLS_MISMATCH",
            reason: "ADMIN_CLIENT_EMPTY_WHILE_USER_ROLE_EXISTS",
            error:
              "خطأ في صلاحية مفتاح الخادم: تم العثور على دورك عبر جلسة المستخدم لكن عميل supabaseAdmin لم يرَ الصف.",
            details: {
              userId: user.id,
              userVisibleRole: userClientRole,
              serviceKeyKind: keyInfo.keyKind,
              jwtRoleClaim: keyInfo.jwtRoleClaim,
              authSource,
            },
          },
          { status: 500 }
        ),
      };
    }

    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "FORBIDDEN_ROLE",
          reason: "NO_USER_ROLE_RECORD",
          error:
            "ممنوع: لم يتم العثور على سجل دور لهذا الحساب في جدول public.user_roles.",
          details: {
            userId: user.id,
            email: user.email ?? null,
            allowedRoles: options.allowedRoles,
            authSource,
          },
        },
        { status: 403 }
      ),
    };
  }

  // 4) Instant Kill Switch check: block suspended staff accounts even if JWT is still valid!
  if (roleRow.is_suspended === true) {
    const ip = getClientIp(request);
    const ua = request.headers.get("user-agent") ?? "";
    await Promise.all([
      adminClient
        .from("staff_security_events")
        .insert({
          user_id: user.id,
          email: user.email ?? null,
          event_type: "suspended_access_blocked",
          severity: "critical",
          ip_address: ip,
          user_agent: ua.slice(0, 300),
          reason: roleRow.suspended_reason ?? "محاولة استخدام حساب كادر مجمّد أمنياً",
          metadata: { path: request.nextUrl.pathname },
        })
        .then(() => undefined, () => undefined),
      writeAuditLog(adminClient, {
        actor_user_id: user.id,
        actor_role: roleRow.role,
        action: "suspended_access_blocked",
        target_table: "user_roles",
        target_id: user.id,
        new_data: {
          ip_address: ip,
          path: request.nextUrl.pathname,
          reason: roleRow.suspended_reason ?? "الحساب مجمّد أمنياً",
        },
      }),
    ]);

    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "ACCOUNT_SUSPENDED",
          reason: "STAFF_ACCOUNT_SUSPENDED",
          error:
            "تم تجميد حسابك أمنياً وإلغاء صلاحية الوصول الفوري. يرجى التواصل مع المشرف الأعلى للنظام.",
        },
        { status: 403 }
      ),
    };
  }

  const normalizedRole = String(roleRow.role ?? "").trim().toLowerCase();
  const isAllowed =
    isStaffRole(normalizedRole) &&
    (options.allowedRoles.includes(normalizedRole) ||
      (normalizedRole === "super_admin" &&
        options.allowedRoles.includes("super_admin")));

  if (!isAllowed || !isStaffRole(normalizedRole)) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "FORBIDDEN_ROLE",
          reason: "ROLE_NOT_IN_ALLOWED_LIST",
          error: `ممنوع: دورك الحالي (${normalizedRole || "غير محدد"}) لا يملك الصلاحية المطلوبة لهذا الإجراء.`,
          details: {
            userId: user.id,
            actualRole: normalizedRole || null,
            allowedRoles: options.allowedRoles,
            authSource,
          },
        },
        { status: 403 }
      ),
    };
  }

  // 5) Strict MFA AAL2 enforcement across ALL staff requests without exception
  if (requiresMfaForRole(normalizedRole) && aal !== "aal2") {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "MFA_REQUIRED",
          reason: "MFA_AAL2_REQUIRED",
          error:
            "يتطلب هذا الإجراء تفعيل وإتمام التحقق بخطوتين (MFA AAL2) قبل المتابعة.",
          details: {
            userId: user.id,
            role: normalizedRole,
            currentAal: aal,
            authSource,
          },
        },
        { status: 403 }
      ),
    };
  }

  const displayName =
    (roleRow.display_name ?? "").trim() ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "") ||
    user.email?.split("@")[0] ||
    "عضو كادر";

  return {
    ok: true,
    adminClient,
    user,
    role: normalizedRole,
    displayName,
    programId: (roleRow.program_id as string | null) ?? null,
    aal,
  };
}
