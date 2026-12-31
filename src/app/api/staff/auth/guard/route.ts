import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  createSupabaseAdminClient,
  writeAuditLog,
} from "@/lib/supabase-admin";
import { getClientIp } from "@/lib/rate-limit";
import { isStudentMode } from "@/lib/app-mode";

const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MINUTES = 15;

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * POST /api/staff/auth/guard
 * Anti-Takeover Server Guard for /staff/login:
 * - action="check": enforces 15-min lockout after 5 failed attempts per email OR IP.
 * - action="record_failure": persists failed login attempt & logs security event / lockout alert.
 * - action="record_success": verifies account is not suspended, detects new IP/User-Agent login,
 *   updates last_login_* on user_roles, and logs an alert for super_admin on anomaly.
 */
export async function POST(request: NextRequest) {
  if (isStudentMode()) {
    return jsonWithCors(request, { error: "Not Found" }, { status: 404 });
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return jsonWithCors(
      request,
      { error: "إعدادات الخادم غير مكتملة." },
      { status: 503 }
    );
  }

  let body: {
    action?: "check" | "record_failure" | "record_success";
    email?: string;
    reason?: string;
  };
  try {
    body = (await request.json()) as {
      action?: "check" | "record_failure" | "record_success";
      email?: string;
      reason?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const action = body.action ?? "check";
  const email = (body.email ?? "").trim().toLowerCase();
  const ip = getClientIp(request);
  const ua = (request.headers.get("user-agent") ?? "").slice(0, 320);
  const windowStartIso = new Date(
    Date.now() - LOCKOUT_WINDOW_MINUTES * 60 * 1000
  ).toISOString();

  async function countRecentFailures(): Promise<{
    byEmail: number;
    byIp: number;
    oldestIso: string | null;
  }> {
    const [ipRes, emailRes] = await Promise.all([
      adminClient!
        .from("staff_login_attempts")
        .select("created_at")
        .eq("ip_address", ip)
        .eq("succeeded", false)
        .gte("created_at", windowStartIso)
        .order("created_at", { ascending: true }),
      email
        ? adminClient!
            .from("staff_login_attempts")
            .select("created_at")
            .eq("email", email)
            .eq("succeeded", false)
            .gte("created_at", windowStartIso)
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [] as Array<{ created_at: string }>, error: null }),
    ]);

    const ipRows = ipRes.data ?? [];
    const emailRows = emailRes.data ?? [];
    const oldestIp = ipRows[0]?.created_at ?? null;
    const oldestEmail = emailRows[0]?.created_at ?? null;
    const oldestIso =
      oldestIp && oldestEmail
        ? oldestIp < oldestEmail
          ? oldestIp
          : oldestEmail
        : oldestIp ?? oldestEmail;

    return {
      byIp: ipRows.length,
      byEmail: emailRows.length,
      oldestIso,
    };
  }

  if (action === "check") {
    const counts = await countRecentFailures();
    const maxCount = Math.max(counts.byIp, counts.byEmail);
    if (maxCount >= LOCKOUT_MAX_ATTEMPTS) {
      const oldestMs = counts.oldestIso
        ? new Date(counts.oldestIso).getTime()
        : Date.now();
      const retryAfterSeconds = Math.max(
        60,
        Math.ceil(
          (oldestMs + LOCKOUT_WINDOW_MINUTES * 60 * 1000 - Date.now()) / 1000
        )
      );
      const minsLeft = Math.max(1, Math.ceil(retryAfterSeconds / 60));

      return jsonWithCors(
        request,
        {
          ok: false,
          locked: true,
          code: "ACCOUNT_LOCKED",
          retryAfterSeconds,
          error: `تم قفل تسجيل الدخول مؤقتاً لمدة ${minsLeft} دقيقة بعد 5 محاولات فاشلة متكررة لحماية حسابات الكادر.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfterSeconds) },
        }
      );
    }

    return jsonWithCors(request, {
      ok: true,
      locked: false,
      remainingAttempts: Math.max(0, LOCKOUT_MAX_ATTEMPTS - maxCount),
    });
  }

  if (action === "record_failure") {
    const reason = (body.reason ?? "invalid_credentials").slice(0, 200);
    await adminClient
      .from("staff_login_attempts")
      .insert({
        email: email || null,
        ip_address: ip,
        user_agent: ua,
        succeeded: false,
        failure_reason: reason,
      })
      .then(() => undefined, () => undefined);

    const counts = await countRecentFailures();
    const maxCount = Math.max(counts.byIp, counts.byEmail);
    const lockedNow = maxCount >= LOCKOUT_MAX_ATTEMPTS;

    await Promise.all([
      adminClient
        .from("staff_security_events")
        .insert({
          email: email || null,
          event_type: lockedNow ? "lockout_triggered" : "login_failed",
          severity: lockedNow ? "critical" : "warning",
          ip_address: ip,
          user_agent: ua,
          reason: lockedNow
            ? `تجاوز ${LOCKOUT_MAX_ATTEMPTS} محاولات دخول فاشلة — تفعيل القفل الأمني (15 دقيقة)`
            : `محاولة دخول فاشلة لبوابة الكادر (${reason})`,
          metadata: {
            failures_by_email: counts.byEmail,
            failures_by_ip: counts.byIp,
          },
        })
        .then(() => undefined, () => undefined),
      writeAuditLog(adminClient, {
        actor_user_id: null,
        actor_role: "anonymous",
        action: lockedNow ? "staff_login_lockout" : "staff_login_failed",
        target_table: "staff_login_attempts",
        target_id: email || ip,
        new_data: {
          email: email || null,
          ip_address: ip,
          user_agent: ua,
          reason,
          failures_by_email: counts.byEmail,
          failures_by_ip: counts.byIp,
        },
      }),
    ]);

    return jsonWithCors(request, {
      ok: true,
      locked: lockedNow,
      remainingAttempts: Math.max(0, LOCKOUT_MAX_ATTEMPTS - maxCount),
    });
  }

  if (action === "record_success") {
    const authHeader = request.headers.get("authorization") ?? "";
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";

    if (!bearerToken) {
      return jsonWithCors(
        request,
        { error: "رمز الجلسة مطلوب لتسجيل الدخول." },
        { status: 401 }
      );
    }

    const { data: userData, error: userErr } =
      await adminClient.auth.getUser(bearerToken);
    if (userErr || !userData.user) {
      return jsonWithCors(
        request,
        { error: "جلسة غير صالحة." },
        { status: 401 }
      );
    }

    const user = userData.user;
    const { data: roleRow } = await adminClient
      .from("user_roles")
      .select("role, is_suspended, suspended_reason, last_login_ip, last_login_ua")
      .eq("user_id", user.id)
      .maybeSingle();

    if (roleRow?.is_suspended === true) {
      return jsonWithCors(
        request,
        {
          ok: false,
          suspended: true,
          error:
            "تم تجميد هذا الحساب أمنياً بواسطة المشرف الأعلى. لا يمكن إكمال الدخول.",
        },
        { status: 403 }
      );
    }

    await adminClient
      .from("staff_login_attempts")
      .insert({
        email: (user.email ?? email) || null,
        ip_address: ip,
        user_agent: ua,
        succeeded: true,
      })
      .then(() => undefined, () => undefined);

    const prevIp = (roleRow?.last_login_ip as string | null) ?? null;
    const prevUa = (roleRow?.last_login_ua as string | null) ?? null;
    const isNewIpOrUa =
      (prevIp !== null && prevIp !== ip) ||
      (prevUa !== null && prevUa !== ua);

    await adminClient
      .from("user_roles")
      .update({
        last_login_ip: ip,
        last_login_ua: ua,
        last_login_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .then(() => undefined, () => undefined);

    if (isNewIpOrUa) {
      await Promise.all([
        adminClient
          .from("staff_security_events")
          .insert({
            user_id: user.id,
            email: user.email ?? null,
            event_type: "new_device_or_ip_login",
            severity: "warning",
            ip_address: ip,
            user_agent: ua,
            reason: `دخول عضو كادر (${roleRow?.role ?? "staff"}) من عنوان IP أو متصفح جديد`,
            metadata: {
              previous_ip: prevIp,
              new_ip: ip,
              previous_ua: prevUa?.slice(0, 140) ?? null,
              new_ua: ua.slice(0, 140),
            },
          })
          .then(() => undefined, () => undefined),
        writeAuditLog(adminClient, {
          actor_user_id: user.id,
          actor_role: (roleRow?.role as string) ?? "staff",
          action: "staff_new_device_or_ip_login",
          target_table: "user_roles",
          target_id: user.id,
          new_data: {
            email: user.email ?? null,
            previous_ip: prevIp,
            new_ip: ip,
            user_agent: ua.slice(0, 160),
          },
        }),
      ]);
    }

    return jsonWithCors(request, {
      ok: true,
      newDeviceDetected: isNewIpOrUa,
    });
  }

  return jsonWithCors(request, { error: "إجراء غير مدعوم." }, { status: 400 });
}
