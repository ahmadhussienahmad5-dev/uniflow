import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";
import { getClientIp } from "@/lib/rate-limit";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/admin/security
 * Super-Admin Only: returns recent security events (new IP/UA logins, lockouts,
 * suspended blocks, kill switches) + staff security status for Emergency Kill Switch.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient } = auth;

  const [eventsRes, rolesRes, usersRes] = await Promise.all([
    adminClient
      .from("staff_security_events")
      .select(
        "id, user_id, email, event_type, severity, ip_address, user_agent, reason, metadata, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100),
    adminClient
      .from("user_roles")
      .select(
        "user_id, role, display_name, is_suspended, suspended_at, suspended_reason, last_login_ip, last_login_ua, last_login_at"
      )
      .in("role", ["super_admin", "coordinator", "lecturer"])
      .order("created_at", { ascending: true }),
    adminClient.auth.admin.listUsers({ perPage: 200 }),
  ]);

  if (eventsRes.error) {
    return jsonWithCors(
      request,
      {
        code: "SECURITY_EVENTS_ERROR",
        error: `تعذر تحميل تنبيهات الأمان: ${eventsRes.error.message}`,
      },
      { status: 500 }
    );
  }

  const emailByUserId = new Map<string, string>();
  for (const u of usersRes.data?.users ?? []) {
    if (u.id && u.email) {
      emailByUserId.set(u.id, u.email);
    }
  }

  const staffSecurityList = (rolesRes.data ?? []).map((r) => ({
    user_id: r.user_id as string,
    email: emailByUserId.get(r.user_id as string) ?? "",
    role: r.role as string,
    display_name: (r.display_name as string) ?? "",
    is_suspended: Boolean(r.is_suspended),
    suspended_at: (r.suspended_at as string | null) ?? null,
    suspended_reason: (r.suspended_reason as string | null) ?? null,
    last_login_ip: (r.last_login_ip as string | null) ?? null,
    last_login_ua: (r.last_login_ua as string | null) ?? null,
    last_login_at: (r.last_login_at as string | null) ?? null,
  }));

  const events = eventsRes.data ?? [];
  const criticalCount = events.filter((e) => e.severity === "critical").length;
  const warningCount = events.filter((e) => e.severity === "warning").length;
  const suspendedCount = staffSecurityList.filter((s) => s.is_suspended).length;

  return jsonWithCors(request, {
    events,
    staff: staffSecurityList,
    summary: {
      totalEvents: events.length,
      criticalCount,
      warningCount,
      suspendedCount,
    },
  });
}

/**
 * POST /api/staff/admin/security
 * Super-Admin Only Emergency Kill Switch & Unsuspend:
 * - action="kill_switch": sets is_suspended=true, calls auth.admin.signOut(userId, 'global'),
 *   and logs critical security event + audit log.
 * - action="unsuspend": restores access and logs audit trail.
 */
export async function POST(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;

  let body: {
    action?: "kill_switch" | "unsuspend";
    targetUserId?: string;
    reason?: string;
  };
  try {
    body = (await request.json()) as {
      action?: "kill_switch" | "unsuspend";
      targetUserId?: string;
      reason?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const action = body.action;
  const targetUserId = (body.targetUserId ?? "").trim();
  const reason = (body.reason ?? "").trim();

  if (!targetUserId) {
    return jsonWithCors(
      request,
      { error: "معرّف الحساب المستهدف مطلوب." },
      { status: 400 }
    );
  }

  if (targetUserId === user.id) {
    return jsonWithCors(
      request,
      { error: "لا يمكن تطبيق التجميد الفوري على حسابك الحالي." },
      { status: 400 }
    );
  }

  const { data: targetRole, error: roleLookupErr } = await adminClient
    .from("user_roles")
    .select("user_id, role, display_name, is_suspended")
    .eq("user_id", targetUserId)
    .maybeSingle();

  if (roleLookupErr || !targetRole) {
    return jsonWithCors(
      request,
      { error: "حساب الكادر المستهدف غير موجود." },
      { status: 404 }
    );
  }

  const ip = getClientIp(request);
  const ua = (request.headers.get("user-agent") ?? "").slice(0, 300);

  if (action === "kill_switch") {
    if (reason.length < 3) {
      return jsonWithCors(
        request,
        { error: "يرجى كتابة سبب تفعيل مفتاح الإيقاف الطارئ (3 أحرف على الأقل)." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const { error: updErr } = await adminClient
      .from("user_roles")
      .update({
        is_suspended: true,
        suspended_at: nowIso,
        suspended_reason: reason,
        suspended_by: user.id,
      })
      .eq("user_id", targetUserId);

    if (updErr) {
      return jsonWithCors(
        request,
        { error: `فشل تجميد الحساب في قاعدة البيانات: ${updErr.message}` },
        { status: 500 }
      );
    }

    // Revoke ALL active Supabase Auth sessions globally for this user!
    let signOutRevoked = true;
    try {
      const { error: signOutErr } = await adminClient.auth.admin.signOut(
        targetUserId,
        "global"
      );
      if (signOutErr) signOutRevoked = false;
    } catch {
      signOutRevoked = false;
    }

    await Promise.all([
      adminClient
        .from("staff_security_events")
        .insert({
          user_id: targetUserId,
          event_type: "emergency_kill_switch",
          severity: "critical",
          ip_address: ip,
          user_agent: ua,
          reason,
          metadata: {
            triggered_by: user.id,
            target_role: targetRole.role,
            global_signout_ok: signOutRevoked,
          },
        })
        .then(() => undefined, () => undefined),
      writeAuditLog(adminClient, {
        actor_user_id: user.id,
        actor_role: role,
        action: "emergency_kill_switch",
        target_table: "user_roles",
        target_id: targetUserId,
        new_data: {
          is_suspended: true,
          reason,
          global_signout_ok: signOutRevoked,
          target_display_name: targetRole.display_name ?? null,
        },
      }),
    ]);

    return jsonWithCors(request, {
      ok: true,
      message:
        "تم تجميد الحساب فوراً وإنهاء جميع جلساته النشطة على مستوى النظام (Emergency Kill Switch).",
    });
  }

  if (action === "unsuspend") {
    const { error: updErr } = await adminClient
      .from("user_roles")
      .update({
        is_suspended: false,
        suspended_at: null,
        suspended_reason: null,
        suspended_by: null,
      })
      .eq("user_id", targetUserId);

    if (updErr) {
      return jsonWithCors(
        request,
        { error: `تعذر فك تجميد الحساب: ${updErr.message}` },
        { status: 500 }
      );
    }

    await Promise.all([
      adminClient
        .from("staff_security_events")
        .insert({
          user_id: targetUserId,
          event_type: "account_unsuspended",
          severity: "info",
          ip_address: ip,
          user_agent: ua,
          reason: reason || "إعادة تفعيل الحساب بواسطة المشرف الأعلى",
          metadata: { triggered_by: user.id },
        })
        .then(() => undefined, () => undefined),
      writeAuditLog(adminClient, {
        actor_user_id: user.id,
        actor_role: role,
        action: "account_unsuspended",
        target_table: "user_roles",
        target_id: targetUserId,
        new_data: {
          is_suspended: false,
          reason: reason || "فك التجميد الأمني",
        },
      }),
    ]);

    return jsonWithCors(request, {
      ok: true,
      message: "تم فك تجميد الحساب وإعادة صلاحيات الوصول بنجاح.",
    });
  }

  return jsonWithCors(request, { error: "إجراء غير مدعوم." }, { status: 400 });
}
