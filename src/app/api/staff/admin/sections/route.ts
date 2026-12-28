import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/admin/sections
 * Lists all course sections with course, term, and enrollment counts for lecturer assignment.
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

  let sectionsQuery = adminClient
    .from("course_sections")
    .select(
      "id, course_id, term_id, section_type, target_group, lecturer_user_id, lecturer_name, room, day_of_week, start_time, end_time"
    )
    .order("day_of_week", { ascending: true, nullsFirst: false })
    .order("start_time", { ascending: true, nullsFirst: false });

  if (termId) {
    sectionsQuery = sectionsQuery.eq("term_id", termId);
  }

  const [sectionsRes, coursesRes, termsRes, enrollmentsRes] = await Promise.all([
    sectionsQuery,
    adminClient.from("courses").select("id, code, name, program_id, level"),
    adminClient.from("academic_terms").select("id, name, is_active"),
    adminClient.from("student_enrollments").select("section_id"),
  ]);

  if (sectionsRes.error) {
    return jsonWithCors(
      request,
      {
        code: "SECTIONS_QUERY_ERROR",
        reason: "COURSE_SECTIONS_QUERY_FAILED",
        error: "تعذر تحميل الشعب الدراسية.",
        details: {
          dbCode: sectionsRes.error.code ?? null,
          dbMessage: sectionsRes.error.message,
        },
      },
      { status: 500 }
    );
  }

  const courseById = new Map<
    string,
    { code: string; name: string; program_id: string | null; level: string | null }
  >();
  for (const c of coursesRes.data ?? []) {
    courseById.set(c.id as string, {
      code: (c.code as string) ?? "",
      name: (c.name as string) ?? "",
      program_id: (c.program_id as string | null) ?? null,
      level: (c.level as string | null) ?? null,
    });
  }

  const termById = new Map<string, { name: string; is_active: boolean }>();
  for (const t of termsRes.data ?? []) {
    termById.set(t.id as string, {
      name: (t.name as string) ?? "",
      is_active: Boolean(t.is_active),
    });
  }

  const enrollmentsCountBySection = new Map<string, number>();
  for (const e of enrollmentsRes.data ?? []) {
    const sid = e.section_id as string;
    enrollmentsCountBySection.set(
      sid,
      (enrollmentsCountBySection.get(sid) ?? 0) + 1
    );
  }

  const sections = (sectionsRes.data ?? [])
    .map((row) => {
      const course = courseById.get(row.course_id as string);
      const term = termById.get(row.term_id as string);
      const sid = row.id as string;
      return {
        id: sid,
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
        course_code: course?.code ?? "",
        course_name: course?.name ?? "",
        program_id: course?.program_id ?? null,
        level: course?.level ?? null,
        term_name: term?.name ?? "",
        term_is_active: term?.is_active ?? false,
        enrollments_count: enrollmentsCountBySection.get(sid) ?? 0,
      };
    })
    .filter((s) => (!programId ? true : s.program_id === programId))
    .sort((a, b) => {
      if (a.term_is_active !== b.term_is_active) {
        return a.term_is_active ? -1 : 1;
      }
      const nameCmp = a.course_name.localeCompare(b.course_name, "ar");
      if (nameCmp !== 0) return nameCmp;
      return a.target_group.localeCompare(b.target_group, "ar");
    });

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
