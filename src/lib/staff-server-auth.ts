import type { NextRequest } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { jsonWithCors } from "@/lib/cors";
import {
  isStaffRole,
  requiresMfaForRole,
  type StaffRole,
} from "@/lib/attendance-auth";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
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

function extractAalFromVerifiedJwt(jwt: string): "aal1" | "aal2" {
  try {
    const parts = jwt.split(".");
    if (parts.length < 2) return "aal1";
    const payloadRaw = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed = JSON.parse(payloadRaw) as { aal?: string };
    return parsed.aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

/**
 * Zero-Trust Server Verification for all /api/staff/* endpoints:
 * 1. Verifies Supabase session / Bearer JWT against Supabase Auth.
 * 2. Verifies user role strictly from public.user_roles via service_role.
 * 3. Enforces MFA AAL2 for super_admin and coordinator roles.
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
        { error: "إعدادات Supabase غير مكتملة في الخادم." },
        { status: 500 }
      ),
    };
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "متغير البيئة SUPABASE_SERVICE_ROLE_KEY غير مضبوط في الخادم." },
        { status: 503 }
      ),
    };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  let user: User | null = null;
  let aal: "aal1" | "aal2" = "aal1";

  if (bearerToken) {
    const { data, error } = await adminClient.auth.getUser(bearerToken);
    if (!error && data.user) {
      user = data.user;
      aal = extractAalFromVerifiedJwt(bearerToken);
    }
  } else {
    const serverSupabase = await createServerSupabaseClient();
    if (serverSupabase) {
      const { data, error } = await serverSupabase.auth.getUser();
      if (!error && data.user) {
        user = data.user;
        const { data: aalData } =
          await serverSupabase.auth.mfa.getAuthenticatorAssuranceLevel();
        aal = aalData?.currentLevel === "aal2" ? "aal2" : "aal1";
      }
    }
  }

  if (!user) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { code: "UNAUTHORIZED", error: "غير مصرح: يرجى تسجيل الدخول في بوابة الكادر أولاً." },
        { status: 401 }
      ),
    };
  }

  const { data: roleRow, error: roleErr } = await adminClient
    .from("user_roles")
    .select("role, program_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleErr) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "تعذر التحقق من صلاحيات الحساب في قاعدة البيانات." },
        { status: 500 }
      ),
    };
  }

  const role = roleRow?.role ?? null;
  if (!isStaffRole(role) || !options.allowedRoles.includes(role)) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "FORBIDDEN_ROLE",
          error: "ممنوع: لا تملك الصلاحية الكافية لتنفيذ هذا الإجراء.",
        },
        { status: 403 }
      ),
    };
  }

  if (requiresMfaForRole(role) && aal !== "aal2") {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          code: "MFA_REQUIRED",
          error:
            "يتطلب هذا الإجراء تفعيل وإتمام التحقق بخطوتين (MFA AAL2) قبل المتابعة.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    adminClient,
    user,
    role,
    programId: roleRow?.program_id ?? null,
    aal,
  };
}
