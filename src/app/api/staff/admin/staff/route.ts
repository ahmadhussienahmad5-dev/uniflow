import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";
import type { AttendanceRole } from "@/lib/attendance-auth";

const ALLOWED_STAFF_ROLES: AttendanceRole[] = [
  "lecturer",
  "coordinator",
  "super_admin",
];

function generateInitialPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const special = "@#$!";
  const all = upper + lower + digits + special;
  const bytes = crypto.randomBytes(14);
  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    special[bytes[3] % special.length],
  ];
  for (let i = 4; i < 12; i++) {
    chars.push(all[bytes[i] % all.length]);
  }
  return `UF-${chars.join("")}`;
}

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/admin/staff
 * Lists all staff accounts from user_roles enriched with Auth emails and assigned section counts.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient } = auth;

  const [rolesRes, sectionsRes, usersRes] = await Promise.all([
    adminClient
      .from("user_roles")
      .select("user_id, role, program_id, assigned_by, display_name, created_at")
      .in("role", ALLOWED_STAFF_ROLES)
      .order("created_at", { ascending: false }),
    adminClient.from("course_sections").select("id, lecturer_user_id"),
    adminClient.auth.admin.listUsers({ page: 1, perPage: 500 }),
  ]);

  if (rolesRes.error) {
    return jsonWithCors(
      request,
      {
        code: "STAFF_QUERY_ERROR",
        reason: "USER_ROLES_LIST_FAILED",
        error: "تعذر تحميل قائمة الكادر الأكاديمي.",
        details: {
          dbCode: rolesRes.error.code ?? null,
          dbMessage: rolesRes.error.message,
        },
      },
      { status: 500 }
    );
  }

  const authUserMap = new Map<
    string,
    { email: string; fullName: string; lastSignInAt: string | null }
  >();
  for (const u of usersRes.data?.users ?? []) {
    const meta = (u.user_metadata ?? {}) as { full_name?: string };
    authUserMap.set(u.id, {
      email: u.email ?? "",
      fullName: meta.full_name ?? "",
      lastSignInAt: u.last_sign_in_at ?? null,
    });
  }

  const sectionCountByUser = new Map<string, number>();
  for (const s of sectionsRes.data ?? []) {
    const lid = s.lecturer_user_id as string | null;
    if (lid) {
      sectionCountByUser.set(lid, (sectionCountByUser.get(lid) ?? 0) + 1);
    }
  }

  const staff = (rolesRes.data ?? []).map((r) => {
    const uid = r.user_id as string;
    const authUser = authUserMap.get(uid);
    return {
      user_id: uid,
      role: r.role as AttendanceRole,
      program_id: (r.program_id as string | null) ?? null,
      display_name:
        (r.display_name as string) || authUser?.fullName || authUser?.email || "",
      email: authUser?.email ?? "",
      last_sign_in_at: authUser?.lastSignInAt ?? null,
      assigned_sections_count: sectionCountByUser.get(uid) ?? 0,
      created_at: r.created_at as string,
    };
  });

  return jsonWithCors(request, { staff });
}

/**
 * POST /api/staff/admin/staff
 * Creates a new coordinator or lecturer account via auth.admin.createUser
 * with confirmed email and a one-time copyable initial password, then writes user_roles & audit_logs.
 */
export async function POST(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  let body: {
    email?: string;
    fullName?: string;
    role?: string;
    programId?: string | null;
    initialPassword?: string;
  };
  try {
    body = (await request.json()) as {
      email?: string;
      fullName?: string;
      role?: string;
      programId?: string | null;
      initialPassword?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const fullName = (body.fullName ?? "").trim();
  const targetRole = (body.role ?? "").trim();
  const programId = body.programId?.trim() || null;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonWithCors(
      request,
      { error: "يرجى إدخال بريد إلكتروني رسمي صحيح." },
      { status: 400 }
    );
  }

  if (fullName.length < 3) {
    return jsonWithCors(
      request,
      { error: "يرجى إدخال الاسم الكامل لعضو الكادر (3 أحرف على الأقل)." },
      { status: 400 }
    );
  }

  if (targetRole !== "coordinator" && targetRole !== "lecturer") {
    return jsonWithCors(
      request,
      { error: "الدور المسموح عند الإنشاء هو coordinator أو lecturer فقط." },
      { status: 400 }
    );
  }

  if (targetRole === "coordinator" && !programId) {
    return jsonWithCors(
      request,
      { error: "يجب ربط حساب المنسق (coordinator) ببرنامج أكاديمي محدد." },
      { status: 400 }
    );
  }

  const customPassword = (body.initialPassword ?? "").trim();
  if (customPassword && customPassword.length < 8) {
    return jsonWithCors(
      request,
      { error: "كلمة المرور الأولية يجب أن تكون 8 أحرف على الأقل." },
      { status: 400 }
    );
  }

  const initialPassword = customPassword || generateInitialPassword();

  const { data: created, error: createErr } =
    await auth.adminClient.auth.admin.createUser({
      email,
      password: initialPassword,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        staff_role: targetRole,
      },
    });

  if (createErr || !created.user) {
    return jsonWithCors(
      request,
      {
        error: createErr?.message?.toLowerCase().includes("already")
          ? "هذا البريد الإلكتروني مسجّل مسبقاً في نظام المصادقة."
          : `تعذر إنشاء حساب الكادر: ${createErr?.message ?? "خطأ غير معروف"}`,
      },
      { status: 409 }
    );
  }

  const newUserId = created.user.id;

  const { error: roleInsertErr } = await auth.adminClient
    .from("user_roles")
    .upsert(
      {
        user_id: newUserId,
        role: targetRole,
        program_id: programId,
        assigned_by: auth.user.id,
        display_name: fullName,
      },
      { onConflict: "user_id" }
    );

  if (roleInsertErr) {
    return jsonWithCors(
      request,
      { error: `تم إنشاء المستخدم لكن تعذر تعيين الدور: ${roleInsertErr.message}` },
      { status: 500 }
    );
  }

  await writeAuditLog(auth.adminClient, {
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: "staff_account_created",
    target_table: "user_roles",
    target_id: newUserId,
    new_data: {
      user_id: newUserId,
      email,
      display_name: fullName,
      role: targetRole,
      program_id: programId,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    staffMember: {
      user_id: newUserId,
      email,
      display_name: fullName,
      role: targetRole,
      program_id: programId,
    },
    initialPassword,
    message:
      "تم إنشاء حساب الكادر وتأكيد بريده بنجاح. انسخ كلمة المرور الأولية الآن — لن تُعرض مرة أخرى.",
  });
}

/**
 * PATCH /api/staff/admin/staff
 * Updates a staff member's role, program_id, or display_name with audit logging.
 */
export async function PATCH(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  let body: {
    userId?: string;
    role?: string;
    programId?: string | null;
    displayName?: string;
  };
  try {
    body = (await request.json()) as {
      userId?: string;
      role?: string;
      programId?: string | null;
      displayName?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const userId = (body.userId ?? "").trim();
  const nextRole = (body.role ?? "").trim() as AttendanceRole;
  const programId = body.programId?.trim() || null;

  if (!userId) {
    return jsonWithCors(
      request,
      { error: "معرّف المستخدم مطلوب." },
      { status: 400 }
    );
  }

  if (
    nextRole !== "student" &&
    nextRole !== "lecturer" &&
    nextRole !== "coordinator" &&
    nextRole !== "super_admin"
  ) {
    return jsonWithCors(
      request,
      { error: "الدور المحدد غير صالح." },
      { status: 400 }
    );
  }

  // Prevent super_admin from locking themselves out
  if (userId === auth.user.id && nextRole !== "super_admin") {
    return jsonWithCors(
      request,
      { error: "لا يمكنك خفض صلاحية حسابك الشخصي كمشرف أعلى." },
      { status: 400 }
    );
  }

  if (nextRole === "coordinator" && !programId) {
    return jsonWithCors(
      request,
      { error: "يجب تحديد البرنامج الأكاديمي لدور المنسق (coordinator)." },
      { status: 400 }
    );
  }

  const { data: existing } = await auth.adminClient
    .from("user_roles")
    .select("user_id, role, program_id, display_name")
    .eq("user_id", userId)
    .maybeSingle();

  if (!existing) {
    return jsonWithCors(
      request,
      { error: "سجل الدور غير موجود." },
      { status: 404 }
    );
  }

  const nextDisplayName =
    body.displayName !== undefined
      ? body.displayName.trim()
      : (existing.display_name as string) ?? "";

  const { error: updateErr } = await auth.adminClient
    .from("user_roles")
    .update({
      role: nextRole,
      program_id: programId,
      display_name: nextDisplayName,
      assigned_by: auth.user.id,
    })
    .eq("user_id", userId);

  if (updateErr) {
    return jsonWithCors(
      request,
      { error: "تعذر تحديث الدور في قاعدة البيانات." },
      { status: 500 }
    );
  }

  await writeAuditLog(auth.adminClient, {
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: "staff_role_updated",
    target_table: "user_roles",
    target_id: userId,
    old_data: {
      role: existing.role,
      program_id: existing.program_id,
      display_name: existing.display_name,
    },
    new_data: {
      role: nextRole,
      program_id: programId,
      display_name: nextDisplayName,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    message: "تم تحديث صلاحية عضو الكادر وتوثيقها بنجاح.",
  });
}
