import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/admin/sections
 * Lists course sections with course & term metadata for lecturer assignment.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient } = auth;
  const termId = request.nextUrl.searchParams.get("termId")?.trim() || null;
  const programId =
    request.nextUrl.searchParams.get("programId")?.trim() || null;

  let query = adminClient
    .from("course_sections")
    .select(
      "id, course_id, term_id, section_type, target_group, lecturer_user_id, lecturer_name, room, day_of_week, start_time, end_time, courses(id, code, name, program_id, level), academic_terms(id, name, is_active)"
    )
    .order("day_of_week", { ascending: true, nullsFirst: false })
    .order("start_time", { ascending: true, nullsFirst: false });

  if (termId) {
    query = query.eq("term_id", termId);
  }

  const { data, error } = await query;
  if (error) {
    return jsonWithCors(
      request,
      {
        code: "SECTIONS_QUERY_ERROR",
        reason: "COURSE_SECTIONS_QUERY_FAILED",
        error: "تعذر تحميل الشعب الدراسية.",
        details: { dbCode: error.code ?? null, dbMessage: error.message },
      },
      { status: 500 }
    );
  }

  const sections = (data ?? [])
    .map((row) => {
      const course = Array.isArray(row.courses) ? row.courses[0] : row.courses;
      const term = Array.isArray(row.academic_terms)
        ? row.academic_terms[0]
        : row.academic_terms;
      return {
        id: row.id as string,
        course_id: row.course_id as string,
        term_id: row.term_id as string,
        section_type: row.section_type as string,
        target_group: (row.target_group as string) ?? "",
        lecturer_user_id: (row.lecturer_user_id as string | null) ?? null,
        lecturer_name: (row.lecturer_name as string) ?? "",
        room: (row.room as string) ?? "",
        day_of_week: (row.day_of_week as number | null) ?? null,
        start_time: (row.start_time as string | null) ?? null,
        end_time: (row.end_time as string | null) ?? null,
        course_code: (course?.code as string) ?? "",
        course_name: (course?.name as string) ?? "",
        program_id: (course?.program_id as string | null) ?? null,
        level: (course?.level as string | null) ?? null,
        term_name: (term?.name as string) ?? "",
      };
    })
    .filter((s) => (!programId ? true : s.program_id === programId));

  return jsonWithCors(request, { sections });
}

/**
 * PATCH /api/staff/admin/sections
 * Assigns or unassigns a lecturer (course_sections.lecturer_user_id) with audit logging.
 */
export async function PATCH(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  let body: {
    sectionId?: string;
    lecturerUserId?: string | null;
    lecturerName?: string;
  };
  try {
    body = (await request.json()) as {
      sectionId?: string;
      lecturerUserId?: string | null;
      lecturerName?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const sectionId = (body.sectionId ?? "").trim();
  const lecturerUserId = body.lecturerUserId?.trim() || null;

  if (!sectionId) {
    return jsonWithCors(
      request,
      { error: "معرّف الشعبة مطلوب." },
      { status: 400 }
    );
  }

  const { data: existing } = await auth.adminClient
    .from("course_sections")
    .select(
      "id, course_id, section_type, target_group, lecturer_user_id, lecturer_name, courses(program_id, name)"
    )
    .eq("id", sectionId)
    .maybeSingle();

  if (!existing) {
    return jsonWithCors(
      request,
      { error: "الشعبة الدراسية غير موجودة." },
      { status: 404 }
    );
  }

  let resolvedLecturerName = (body.lecturerName ?? "").trim();

  if (lecturerUserId) {
    const { data: targetRole } = await auth.adminClient
      .from("user_roles")
      .select("user_id, role, display_name")
      .eq("user_id", lecturerUserId)
      .maybeSingle();

    if (
      !targetRole ||
      !["lecturer", "coordinator", "super_admin"].includes(
        targetRole.role as string
      )
    ) {
      return jsonWithCors(
        request,
        { error: "المستخدم المختار ليس عضواً معتمداً في الكادر الأكاديمي." },
        { status: 400 }
      );
    }

    if (!resolvedLecturerName && targetRole.display_name) {
      resolvedLecturerName = targetRole.display_name as string;
    }
  }

  const { error: updateErr } = await auth.adminClient
    .from("course_sections")
    .update({
      lecturer_user_id: lecturerUserId,
      ...(resolvedLecturerName ? { lecturer_name: resolvedLecturerName } : {}),
    })
    .eq("id", sectionId);

  if (updateErr) {
    return jsonWithCors(
      request,
      { error: "تعذر إسناد عضو هيئة التدريس للشعبة." },
      { status: 500 }
    );
  }

  const courseMeta = Array.isArray(existing.courses)
    ? existing.courses[0]
    : existing.courses;

  await writeAuditLog(auth.adminClient, {
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: "section_lecturer_assigned",
    target_table: "course_sections",
    target_id: sectionId,
    old_data: {
      program_id: courseMeta?.program_id ?? null,
      lecturer_user_id: existing.lecturer_user_id,
      lecturer_name: existing.lecturer_name,
    },
    new_data: {
      program_id: courseMeta?.program_id ?? null,
      course_name: courseMeta?.name ?? null,
      section_type: existing.section_type,
      target_group: existing.target_group,
      lecturer_user_id: lecturerUserId,
      lecturer_name: resolvedLecturerName || existing.lecturer_name,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    message: lecturerUserId
      ? "تم إسناد الشعبة لعضو هيئة التدريس بنجاح."
      : "تم إلغاء إسناد عضو هيئة التدريس من الشعبة.",
  });
}
