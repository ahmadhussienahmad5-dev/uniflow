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
} from "@/lib/supabase-admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type StaffVerificationResult =
  | {
      ok: true;
      adminClient: SupabaseClient;
      user: User;
      role: StaffRole;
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
 * Zero-Trust Server Verification for all /api/staff/* endpoints:
 * 1. Validates server service_role configuration (detects anon/publishable misconfiguration).
 * 2. Authenticates via Authorization: Bearer <access_token> first, with SSR cookie fallback.
 * 3. Resolves MFA AAL2 from the verified JWT claims and/or token-bound/cookie Supabase client.
 * 4. Verifies user role from public.user_roles via adminClient (with explicit diagnostics on mismatch).
 */
export async function verifyStaffRequest(
  request: NextRequest,
  options: {
    allowedRoles: StaffRole[];
  }
): Promise<StaffVerificationResult> {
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
      // Cross-check with anon client in case SUPABASE_SERVICE_ROLE_KEY belongs to another project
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

  // Additional MFA AAL2 verification via token-bound client if JWT claim didn't already show aal2
  if (aal !== "aal2" && userBoundClient) {
    try {
      const { data: aalData } =
        await userBoundClient.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.currentLevel === "aal2") {
        aal = "aal2";
      }
    } catch {
      // Ignore if client cannot invoke getAuthenticatorAssuranceLevel without stored session
    }
  }

  // 3) Query public.user_roles via adminClient (service_role)
  const { data: roleRow, error: roleErr } = await adminClient
    .from("user_roles")
    .select("user_id, role, program_id")
    .eq("user_id", user.id)
    .maybeSingle();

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

  // If adminClient returned no row, cross-check with user-scoped client (RLS allows SELECT own row)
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
              "خطأ في صلاحية مفتاح الخادم: تم العثور على دورك عبر جلسة المستخدم لكن عميل supabaseAdmin لم يرَ الصف (تحقق أن SUPABASE_SERVICE_ROLE_KEY في البيئة الحالية هو المفتاح السري لنفس مشروع Supabase).",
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

  return {
    ok: true,
    adminClient,
    user,
    role: normalizedRole,
    programId: (roleRow.program_id as string | null) ?? null,
    aal,
  };
}
