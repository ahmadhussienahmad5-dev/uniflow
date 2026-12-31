import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { findAuthUserByEmail, writeAuditLog } from "@/lib/supabase-admin";
import { hashActivationCode } from "@/lib/activation-code";
import {
  normalizePracticalGroup,
  normalizeTheoryGroup,
  doesStudentMatchSection,
} from "@/lib/excel-import-parser";
import {
  ACADEMIC_ID_REGEX,
  buildUniversityEmail,
  cleanAcademicId,
} from "@/lib/attendance-auth";

const SAFE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateSecureActivationCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += SAFE_CODE_ALPHABET[bytes[i] % SAFE_CODE_ALPHABET.length];
  }
  return out;
}

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/coordinator/roster
 * Returns scoped student roster, stats, programs, and terms.
 * Strictly protected by JWT + MFA AAL2 + user_roles check.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["coordinator", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, role, programId: callerProgramId } = auth;
  const requestedProgramId =
    request.nextUrl.searchParams.get("programId")?.trim() || null;

  // Coordinator is strictly locked to their assigned program_id
  const effectiveProgramId =
    role === "super_admin" ? requestedProgramId : callerProgramId;

  const [programsRes, termsRes] = await Promise.all([
    adminClient
      .from("programs")
      .select("id, college_name, program_name, study_type, created_at")
      .order("created_at", { ascending: true }),
    adminClient
      .from("academic_terms")
      .select("id, name, is_active, created_at")
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  if (programsRes.error || termsRes.error) {
    return jsonWithCors(
      request,
      {
        code: "METADATA_QUERY_ERROR",
        reason: "PROGRAMS_OR_TERMS_QUERY_FAILED",
        error: "تعذر تحميل قائمة البرامج أو الفصول الدراسية من قاعدة البيانات.",
        details: {
          programsError: programsRes.error?.message ?? null,
          termsError: termsRes.error?.message ?? null,
        },
      },
      { status: 500 }
    );
  }

  let rosterQuery = adminClient
    .from("students_roster")
    .select(
      "academic_id, full_name, university_email, program_id, level, theory_group, practical_group, user_id, bound_device_id, activation_code_hash, is_activated, activation_code_generated_at, last_device_reset_at, last_device_reset_reason, created_at, updated_at"
    )
    .order("academic_id", { ascending: true });

  if (effectiveProgramId) {
    rosterQuery = rosterQuery.eq("program_id", effectiveProgramId);
  } else if (role !== "super_admin") {
    return jsonWithCors(
      request,
      {
        code: "COORDINATOR_PROGRAM_MISSING",
        reason: "COORDINATOR_HAS_NO_PROGRAM_ID",
        error:
          "حساب المنسق غير مرتبط ببرنامج أكاديمي بعد. تواصل مع المشرف الأعلى.",
      },
      { status: 400 }
    );
  }

  const { data: rows, error: rosterErr } = await rosterQuery;
  if (rosterErr) {
    return jsonWithCors(
      request,
      {
        code: "ROSTER_QUERY_ERROR",
        reason: "STUDENTS_ROSTER_QUERY_FAILED",
        error: "تعذر تحميل كشف الطلبة من قاعدة البيانات.",
        details: {
          dbCode: rosterErr.code ?? null,
          dbMessage: rosterErr.message,
        },
      },
      { status: 500 }
    );
  }

  const students = (rows ?? []).map((r) => ({
    academic_id: r.academic_id as string,
    full_name: r.full_name as string,
    university_email: r.university_email as string,
    program_id: (r.program_id as string | null) ?? null,
    level: (r.level as string) ?? "",
    theory_group: (r.theory_group as string) ?? "",
    practical_group: (r.practical_group as string) ?? "",
    is_activated: Boolean(r.is_activated),
    has_linked_account: Boolean(r.user_id),
    has_bound_device: Boolean(r.bound_device_id),
    bound_device_preview: r.bound_device_id
      ? `••••${String(r.bound_device_id).slice(-6)}`
      : null,
    has_activation_code: Boolean(r.activation_code_hash),
    activation_code_generated_at:
      (r.activation_code_generated_at as string | null) ?? null,
    last_device_reset_at: (r.last_device_reset_at as string | null) ?? null,
    last_device_reset_reason:
      (r.last_device_reset_reason as string | null) ?? null,
    updated_at: r.updated_at as string,
  }));

  const theoryGroupCounts: Record<string, number> = {};
  const practicalGroupCounts: Record<string, number> = {};
  let activatedCount = 0;
  let boundDeviceCount = 0;

  for (const s of students) {
    if (s.is_activated) activatedCount++;
    if (s.has_bound_device) boundDeviceCount++;
    const tKey = s.theory_group || "غير محدد";
    const pKey = s.practical_group || "غير محدد";
    theoryGroupCounts[tKey] = (theoryGroupCounts[tKey] ?? 0) + 1;
    practicalGroupCounts[pKey] = (practicalGroupCounts[pKey] ?? 0) + 1;
  }

  const total = students.length;
  const activationRate =
    total > 0 ? Math.round((activatedCount / total) * 100) : 0;

  return jsonWithCors(request, {
    students,
    stats: {
      total,
      activatedCount,
      pendingCount: total - activatedCount,
      activationRate,
      boundDeviceCount,
      theoryGroupCounts,
      practicalGroupCounts,
    },
    programs: programsRes.data ?? [],
    terms: termsRes.data ?? [],
    effectiveProgramId,
  });
}

type RosterActionBody =
  | {
      action: "update_groups";
      academicId: string;
      theoryGroup: string;
      practicalGroup: string;
      level?: string;
      syncEnrollments?: boolean;
    }
  | {
      action: "generate_activation_code";
      academicId: string;
    }
  | {
      action: "reset_device";
      academicId: string;
      reason: string;
    }
  | {
      action: "reset_password";
      academicId: string;
    };

/**
 * PATCH /api/staff/coordinator/roster
 * Performs Zero-Trust coordinator actions with mandatory audit logging.
 */
export async function PATCH(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["coordinator", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role, programId: callerProgramId } = auth;

  let body: RosterActionBody;
  try {
    body = (await request.json()) as RosterActionBody;
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const academicId = cleanAcademicId(body.academicId ?? "");
  if (!ACADEMIC_ID_REGEX.test(academicId)) {
    return jsonWithCors(
      request,
      { error: "الرقم الأكاديمي غير صالح." },
      { status: 400 }
    );
  }

  const { data: student, error: fetchErr } = await adminClient
    .from("students_roster")
    .select(
      "academic_id, full_name, program_id, level, theory_group, practical_group, user_id, is_activated, bound_device_id"
    )
    .eq("academic_id", academicId)
    .maybeSingle();

  if (fetchErr || !student) {
    return jsonWithCors(
      request,
      { error: "الطالب غير موجود في كشوفات النظام." },
      { status: 404 }
    );
  }

  // super_admin مسموح له صراحةً بدون اشتراط تطابق program_id
  if (
    role !== "super_admin" &&
    (!callerProgramId || student.program_id !== callerProgramId)
  ) {
    return jsonWithCors(
      request,
      {
        code: "PROGRAM_SCOPE_MISMATCH",
        reason: "STUDENT_OUTSIDE_COORDINATOR_PROGRAM",
        error: "ممنوع: هذا الطالب لا يتبع التخصص المسند إليك.",
        details: {
          callerProgramId,
          studentProgramId: student.program_id ?? null,
        },
      },
      { status: 403 }
    );
  }

  if (body.action === "update_groups") {
    const nextTheory = normalizeTheoryGroup(body.theoryGroup ?? "");
    const nextPractical = normalizePracticalGroup(body.practicalGroup ?? "");
    const nextLevel = (body.level ?? student.level ?? "").trim() || student.level;

    const { error: updateErr } = await adminClient
      .from("students_roster")
      .update({
        theory_group: nextTheory,
        practical_group: nextPractical,
        level: nextLevel,
      })
      .eq("academic_id", academicId);

    if (updateErr) {
      return jsonWithCors(
        request,
        { error: "تعذر تحديث مجموعة الطالب." },
        { status: 500 }
      );
    }

    let syncedEnrollments = 0;
    if (body.syncEnrollments && student.program_id) {
      const { data: activeTerm } = await adminClient
        .from("academic_terms")
        .select("id")
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (activeTerm?.id) {
        const { data: programCourses } = await adminClient
          .from("courses")
          .select("id")
          .eq("program_id", student.program_id);
        const courseIds = (programCourses ?? []).map((c) => c.id as string);

        if (courseIds.length > 0) {
          const { data: termSections } = await adminClient
            .from("course_sections")
            .select("id, section_type, target_group")
            .eq("term_id", activeTerm.id)
            .in("course_id", courseIds);

          const matchingIds = (termSections ?? [])
            .filter((sec) =>
              doesStudentMatchSection(
                { theory_group: nextTheory, practical_group: nextPractical },
                {
                  section_type: sec.section_type,
                  target_group: sec.target_group ?? "",
                }
              )
            )
            .map((sec) => sec.id as string);

          if (matchingIds.length > 0) {
            await adminClient.from("student_enrollments").upsert(
              matchingIds.map((section_id) => ({
                student_academic_id: academicId,
                section_id,
              })),
              { onConflict: "student_academic_id,section_id", ignoreDuplicates: true }
            );
            syncedEnrollments = matchingIds.length;
          }
        }
      }
    }

    await writeAuditLog(adminClient, {
      actor_user_id: user.id,
      actor_role: role,
      action: "student_groups_updated",
      target_table: "students_roster",
      target_id: academicId,
      old_data: {
        program_id: student.program_id,
        theory_group: student.theory_group,
        practical_group: student.practical_group,
        level: student.level,
      },
      new_data: {
        program_id: student.program_id,
        theory_group: nextTheory,
        practical_group: nextPractical,
        level: nextLevel,
        synced_enrollments: syncedEnrollments,
      },
    });

    return jsonWithCors(request, {
      ok: true,
      message: "تم تحديث مجموعات الطالب بنجاح.",
      syncedEnrollments,
    });
  }

  if (body.action === "generate_activation_code") {
    const plainCode = generateSecureActivationCode();
    const hashed = hashActivationCode(plainCode);
    const nowIso = new Date().toISOString();

    const { error: updateErr } = await adminClient
      .from("students_roster")
      .update({
        activation_code_hash: hashed,
        activation_code_generated_at: nowIso,
      })
      .eq("academic_id", academicId);

    if (updateErr) {
      return jsonWithCors(
        request,
        { error: "تعذر توليد رمز التفعيل المؤقت." },
        { status: 500 }
      );
    }

    await writeAuditLog(adminClient, {
      actor_user_id: user.id,
      actor_role: role,
      action: "activation_code_generated",
      target_table: "students_roster",
      target_id: academicId,
      old_data: {
        program_id: student.program_id,
        is_activated: student.is_activated,
      },
      new_data: {
        program_id: student.program_id,
        activation_code_generated_at: nowIso,
      },
    });

    return jsonWithCors(request, {
      ok: true,
      activationCode: plainCode,
      academicId,
      studentName: student.full_name,
      message:
        "تم توليد رمز التفعيل المؤقت بنجاح. انسخه وسلّمه للطالب — لن يُعرض مرة أخرى.",
    });
  }

  if (body.action === "reset_device") {
    const reason = (body.reason ?? "").trim();
    if (reason.length < 5) {
      return jsonWithCors(
        request,
        { error: "يجب إدخال سبب واضح لفك ارتباط الجهاز (5 أحرف على الأقل)." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await adminClient
      .from("students_roster")
      .update({
        bound_device_id: null,
        last_device_reset_at: nowIso,
        last_device_reset_reason: reason,
      })
      .eq("academic_id", academicId);

    if (updateErr) {
      return jsonWithCors(
        request,
        { error: "تعذر فك ارتباط جهاز الطالب." },
        { status: 500 }
      );
    }

    // إنهاء الجلسات النشطة للطالب عالمياً لمنع استمرار الجلسة على الجهاز القديم
    let globalSignOutOk: boolean | null = null;
    if (student.user_id) {
      try {
        const { error: signOutErr } = await adminClient.auth.admin.signOut(
          student.user_id as string,
          "global"
        );
        globalSignOutOk = !signOutErr;
      } catch {
        globalSignOutOk = false;
      }
    }

    await writeAuditLog(adminClient, {
      actor_user_id: user.id,
      actor_role: role,
      action: "student_device_reset",
      target_table: "students_roster",
      target_id: academicId,
      old_data: {
        program_id: student.program_id,
        had_bound_device: Boolean(student.bound_device_id),
      },
      new_data: {
        program_id: student.program_id,
        bound_device_id: null,
        reason,
        reset_at: nowIso,
        global_signout_ok: globalSignOutOk,
      },
    });

    return jsonWithCors(request, {
      ok: true,
      message:
        "تم فك ارتباط الجهاز وإنهاء الجلسات السابقة وتوثيق السبب في سجل التدقيق بنجاح.",
    });
  }

  if (body.action === "reset_password") {
    const universityEmail = buildUniversityEmail(academicId);
    const studentGroup = student.practical_group === "B" ? "B" : "A";
    const baseUserMetadata: Record<string, unknown> = {
      full_name: student.full_name,
      academic_id: academicId,
      student_group: studentGroup,
      must_change_password: true,
    };

    let targetUserId: string | null = (student.user_id as string | null) ?? null;

    if (targetUserId) {
      const { data: existingLinked, error: linkedErr } =
        await adminClient.auth.admin.getUserById(targetUserId);
      if (linkedErr || !existingLinked?.user) {
        targetUserId = null;
      } else {
        const { error: updateErr } =
          await adminClient.auth.admin.updateUserById(targetUserId, {
            password: academicId,
            email_confirm: true,
            user_metadata: {
              ...((existingLinked.user.user_metadata as
                | Record<string, unknown>
                | undefined) ?? {}),
              ...baseUserMetadata,
            },
          });
        if (updateErr) {
          console.error(
            "[coordinator/roster] reset_password updateUserById failed:",
            updateErr.message
          );
          return jsonWithCors(
            request,
            { error: "تعذر إعادة تعيين كلمة مرور الطالب." },
            { status: 500 }
          );
        }
      }
    }

    if (!targetUserId) {
      const existingByEmail = await findAuthUserByEmail(
        adminClient,
        universityEmail
      );
      if (existingByEmail) {
        const { error: updateErr } =
          await adminClient.auth.admin.updateUserById(existingByEmail.id, {
            password: academicId,
            email_confirm: true,
            user_metadata: {
              ...((existingByEmail.user_metadata as
                | Record<string, unknown>
                | undefined) ?? {}),
              ...baseUserMetadata,
            },
          });
        if (updateErr) {
          return jsonWithCors(
            request,
            { error: "تعذر إعادة تعيين كلمة مرور الحساب القائم للطالب." },
            { status: 500 }
          );
        }
        targetUserId = existingByEmail.id;
      } else {
        const { data: created, error: createErr } =
          await adminClient.auth.admin.createUser({
            email: universityEmail,
            password: academicId,
            email_confirm: true,
            user_metadata: baseUserMetadata,
          });
        if (createErr || !created.user) {
          console.error(
            "[coordinator/roster] reset_password createUser failed:",
            createErr?.message
          );
          return jsonWithCors(
            request,
            { error: "تعذر إنشاء/إعادة تعيين حساب الطالب." },
            { status: 500 }
          );
        }
        targetUserId = created.user.id;
      }
    }

    await adminClient
      .from("students_roster")
      .update({
        user_id: targetUserId,
        is_activated: true,
        activation_code_hash: null,
      })
      .eq("academic_id", academicId);

    await adminClient.from("user_roles").upsert(
      {
        user_id: targetUserId,
        role: "student",
        program_id: student.program_id ?? null,
      },
      { onConflict: "user_id", ignoreDuplicates: true }
    );

    const nowIso = new Date().toISOString();
    await writeAuditLog(adminClient, {
      actor_user_id: user.id,
      actor_role: role,
      action: "student_password_reset_to_academic_id",
      target_table: "students_roster",
      target_id: academicId,
      old_data: {
        program_id: student.program_id,
        had_linked_account: Boolean(student.user_id),
        was_activated: Boolean(student.is_activated),
      },
      new_data: {
        program_id: student.program_id,
        user_id: targetUserId,
        must_change_password: true,
        reset_at: nowIso,
      },
    });

    return jsonWithCors(request, {
      ok: true,
      message:
        "تمت إعادة تعيين كلمة مرور الطالب إلى رقمه الأكاديمي، وسيُطلب منه تغييرها فور تسجيل الدخول القادم.",
    });
  }

  return jsonWithCors(
    request,
    { error: "إجراء غير مدعوم." },
    { status: 400 }
  );
}
