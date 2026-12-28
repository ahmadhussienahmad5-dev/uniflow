import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/lecturer/sections
 * - lecturer: returns assigned course_sections for the active term with enrollment counts & open session state.
 * - super_admin: returns ALL course_sections for the active term for full supervision & live testing.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;

  const { data: activeTerm, error: termErr } = await adminClient
    .from("academic_terms")
    .select("id, name, is_active")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  if (termErr) {
    return jsonWithCors(
      request,
      {
        code: "TERM_QUERY_ERROR",
        reason: "ACTIVE_TERM_SELECT_FAILED",
        error: "تعذر تحميل الفصل الدراسي النشط.",
        details: { dbCode: termErr.code ?? null, dbMessage: termErr.message },
      },
      { status: 500 }
    );
  }

  let sectionsQuery = adminClient
    .from("course_sections")
    .select(
      "id, course_id, term_id, section_type, target_group, lecturer_user_id, lecturer_name, room, day_of_week, start_time, end_time"
    );

  if (activeTerm?.id) {
    sectionsQuery = sectionsQuery.eq("term_id", activeTerm.id);
  }

  // super_admin sees all sections; lecturer sees strictly assigned sections
  if (role !== "super_admin") {
    sectionsQuery = sectionsQuery.eq("lecturer_user_id", user.id);
  }

  const [sectionsRes, coursesRes, enrollmentsRes, openSessionsRes] =
    await Promise.all([
      sectionsQuery,
      adminClient
        .from("courses")
        .select("id, code, name, program_id, level, absence_limit_percent"),
      adminClient.from("student_enrollments").select("section_id"),
      adminClient
        .from("attendance_sessions")
        .select("id, section_id, title, status, is_open, opened_at, expires_at, duration_minutes")
        .eq("is_open", true),
    ]);

  if (sectionsRes.error) {
    return jsonWithCors(
      request,
      {
        code: "LECTURER_SECTIONS_ERROR",
        reason: "COURSE_SECTIONS_SELECT_FAILED",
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
    {
      code: string;
      name: string;
      program_id: string | null;
      level: string | null;
      absence_limit_percent: number;
    }
  >();
  for (const c of coursesRes.data ?? []) {
    courseById.set(c.id as string, {
      code: (c.code as string) ?? "",
      name: (c.name as string) ?? "",
      program_id: (c.program_id as string | null) ?? null,
      level: (c.level as string | null) ?? null,
      absence_limit_percent: Number(c.absence_limit_percent ?? 25),
    });
  }

  const enrollCountBySection = new Map<string, number>();
  for (const e of enrollmentsRes.data ?? []) {
    const sid = e.section_id as string;
    enrollCountBySection.set(sid, (enrollCountBySection.get(sid) ?? 0) + 1);
  }

  // Auto-close any open sessions whose expires_at has already passed
  const nowMs = Date.now();
  const expiredIds: string[] = [];
  const activeSessionBySection = new Map<
    string,
    {
      id: string;
      title: string;
      opened_at: string;
      expires_at: string | null;
      duration_minutes: number;
    }
  >();

  for (const sess of openSessionsRes.data ?? []) {
    const expMs = sess.expires_at ? new Date(sess.expires_at as string).getTime() : null;
    if (expMs !== null && expMs <= nowMs) {
      expiredIds.push(sess.id as string);
      continue;
    }
    if (sess.status !== "closed") {
      activeSessionBySection.set(sess.section_id as string, {
        id: sess.id as string,
        title: (sess.title as string) ?? "",
        opened_at: sess.opened_at as string,
        expires_at: (sess.expires_at as string | null) ?? null,
        duration_minutes: Number(sess.duration_minutes ?? 15),
      });
    }
  }

  if (expiredIds.length > 0) {
    await adminClient
      .from("attendance_sessions")
      .update({
        status: "closed",
        is_open: false,
        closed_at: new Date(nowMs).toISOString(),
      })
      .in("id", expiredIds);
  }

  const sections = (sectionsRes.data ?? [])
    .map((sec) => {
      const sid = sec.id as string;
      const course = courseById.get(sec.course_id as string);
      return {
        id: sid,
        course_id: sec.course_id as string,
        term_id: sec.term_id as string,
        course_code: course?.code ?? "",
        course_name: course?.name ?? "",
        level: course?.level ?? "",
        absence_limit_percent: course?.absence_limit_percent ?? 25,
        section_type: sec.section_type as string,
        target_group: (sec.target_group as string) ?? "",
        lecturer_user_id: (sec.lecturer_user_id as string | null) ?? null,
        lecturer_name: (sec.lecturer_name as string) ?? "",
        room: (sec.room as string) ?? "",
        day_of_week: (sec.day_of_week as number | null) ?? null,
        start_time: (sec.start_time as string | null) ?? null,
        end_time: (sec.end_time as string | null) ?? null,
        enrolled_count: enrollCountBySection.get(sid) ?? 0,
        active_session: activeSessionBySection.get(sid) ?? null,
      };
    })
    .sort((a, b) => {
      const cmp = a.course_name.localeCompare(b.course_name, "ar");
      if (cmp !== 0) return cmp;
      return a.target_group.localeCompare(b.target_group, "ar");
    });

  return jsonWithCors(request, {
    term: activeTerm ?? null,
    isSuperAdminView: role === "super_admin",
    sections,
  });
}
