import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";
import { syncScheduledAttendanceSessions } from "@/lib/attendance-auto-sync";
import {
  evaluateSectionWindow,
  getAdenNowParts,
} from "@/lib/attendance-schedule";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/lecturer/sections
 * - Runs Just-in-Time auto-open / auto-close session sync (Asia/Aden).
 * - lecturer: returns assigned course_sections for active term with schedule window & auto-open settings.
 * - super_admin: returns ALL active-term M1 course_sections for supervision & live testing.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;

  // Just-in-Time Auto-Open & Auto-Close sync (Asia/Aden)
  const syncSummary = await syncScheduledAttendanceSessions(adminClient);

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
      "id, course_id, term_id, section_type, target_group, lecturer_user_id, lecturer_name, instructor_name, room, room_name, day_of_week, start_time, end_time, auto_open_enabled, auto_close_minutes"
    );

  if (activeTerm?.id) {
    sectionsQuery = sectionsQuery.eq("term_id", activeTerm.id);
  }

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
        .select(
          "id, section_id, title, status, is_open, is_auto_opened, is_override_session, opened_at, expires_at, duration_minutes"
        )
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

  const nowMs = Date.now();
  const activeSessionBySection = new Map<
    string,
    {
      id: string;
      title: string;
      opened_at: string;
      expires_at: string | null;
      duration_minutes: number;
      is_auto_opened: boolean;
      is_override_session: boolean;
    }
  >();

  for (const sess of openSessionsRes.data ?? []) {
    const expMs = sess.expires_at
      ? new Date(sess.expires_at as string).getTime()
      : null;
    if (expMs !== null && expMs <= nowMs) continue;
    if (sess.status !== "closed") {
      activeSessionBySection.set(sess.section_id as string, {
        id: sess.id as string,
        title: (sess.title as string) ?? "",
        opened_at: sess.opened_at as string,
        expires_at: (sess.expires_at as string | null) ?? null,
        duration_minutes: Number(sess.duration_minutes ?? 60),
        is_auto_opened: Boolean(sess.is_auto_opened),
        is_override_session: Boolean(sess.is_override_session),
      });
    }
  }

  const adenNow = getAdenNowParts(nowMs);

  const sections = (sectionsRes.data ?? [])
    .map((sec) => {
      const sid = sec.id as string;
      const course = courseById.get(sec.course_id as string);
      const dayOfWeek = (sec.day_of_week as number | null) ?? null;
      const startTime = (sec.start_time as string | null) ?? null;
      const endTime = (sec.end_time as string | null) ?? null;
      const windowStatus = evaluateSectionWindow(
        {
          day_of_week: dayOfWeek,
          start_time: startTime,
          end_time: endTime,
        },
        nowMs
      );

      const resolvedInstructor =
        ((sec.instructor_name as string | null) ||
          (sec.lecturer_name as string | null) ||
          "").trim();
      const resolvedRoom =
        ((sec.room_name as string | null) || (sec.room as string | null) || "").trim();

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
        lecturer_name: resolvedInstructor,
        instructor_name: resolvedInstructor,
        room: resolvedRoom,
        room_name: resolvedRoom,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        auto_open_enabled: sec.auto_open_enabled !== false,
        auto_close_minutes: Number(sec.auto_close_minutes) === 90 ? 90 : 60,
        window_status: windowStatus,
        enrolled_count: enrollCountBySection.get(sid) ?? 0,
        active_session: activeSessionBySection.get(sid) ?? null,
      };
    })
    .sort((a, b) => {
      // Active open sessions first, then currently in lecture window, then by day/time
      const aActive = a.active_session ? 1 : 0;
      const bActive = b.active_session ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      const aWin = a.window_status.isWithinLectureWindow ? 1 : 0;
      const bWin = b.window_status.isWithinLectureWindow ? 1 : 0;
      if (aWin !== bWin) return bWin - aWin;

      // Sort Saturday (6) first, then Sun(0)..Wed(3)
      const order = (d: number | null) => (d === null ? 99 : d === 6 ? 0 : d + 1);
      const dayCmp = order(a.day_of_week) - order(b.day_of_week);
      if (dayCmp !== 0) return dayCmp;
      return (a.start_time ?? "99:99").localeCompare(b.start_time ?? "99:99");
    });

  return jsonWithCors(request, {
    term: activeTerm ?? null,
    isSuperAdminView: role === "super_admin",
    adenNow: {
      date: adenNow.dateStr,
      dayOfWeek: adenNow.dayOfWeek,
      time: `${String(adenNow.hour).padStart(2, "0")}:${String(adenNow.minute).padStart(2, "0")}`,
    },
    syncSummary,
    sections,
  });
}

/**
 * PATCH /api/staff/lecturer/sections
 * Updates auto_open_enabled and auto_close_minutes (60 or 90) for a section.
 */
export async function PATCH(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;

  let body: {
    sectionId?: string;
    autoOpenEnabled?: boolean;
    autoCloseMinutes?: number;
  };
  try {
    body = (await request.json()) as {
      sectionId?: string;
      autoOpenEnabled?: boolean;
      autoCloseMinutes?: number;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const sectionId = (body.sectionId ?? "").trim();
  if (!sectionId) {
    return jsonWithCors(
      request,
      { error: "معرّف الشعبة (sectionId) مطلوب." },
      { status: 400 }
    );
  }

  const { data: section, error: secErr } = await adminClient
    .from("course_sections")
    .select(
      "id, course_id, lecturer_user_id, auto_open_enabled, auto_close_minutes"
    )
    .eq("id", sectionId)
    .maybeSingle();

  if (secErr || !section) {
    return jsonWithCors(
      request,
      { error: "الشعبة الدراسية غير موجودة." },
      { status: 404 }
    );
  }

  if (role !== "super_admin" && section.lecturer_user_id !== user.id) {
    return jsonWithCors(
      request,
      { error: "ممنوع: لا تملك صلاحية تعديل إعدادات هذه الشعبة." },
      { status: 403 }
    );
  }

  const nextAutoOpen =
    typeof body.autoOpenEnabled === "boolean"
      ? body.autoOpenEnabled
      : Boolean(section.auto_open_enabled);
  const nextAutoClose =
    body.autoCloseMinutes === 90
      ? 90
      : body.autoCloseMinutes === 60
        ? 60
        : Number(section.auto_close_minutes) === 90
          ? 90
          : 60;

  const { error: updErr } = await adminClient
    .from("course_sections")
    .update({
      auto_open_enabled: nextAutoOpen,
      auto_close_minutes: nextAutoClose,
    })
    .eq("id", sectionId);

  if (updErr) {
    return jsonWithCors(
      request,
      {
        error: `تعذر حفظ إعدادات الفتح التلقائي: ${updErr.message}`,
      },
      { status: 500 }
    );
  }

  const { data: courseInfo } = await adminClient
    .from("courses")
    .select("name, program_id")
    .eq("id", section.course_id)
    .maybeSingle();

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: "section_auto_open_updated",
    target_table: "course_sections",
    target_id: sectionId,
    old_data: {
      auto_open_enabled: section.auto_open_enabled,
      auto_close_minutes: section.auto_close_minutes,
    },
    new_data: {
      program_id: courseInfo?.program_id ?? null,
      course_name: courseInfo?.name ?? null,
      auto_open_enabled: nextAutoOpen,
      auto_close_minutes: nextAutoClose,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    sectionId,
    auto_open_enabled: nextAutoOpen,
    auto_close_minutes: nextAutoClose,
    message: "تم تحديث إعدادات الفتح والإغلاق التلقائي للشعبة بنجاح.",
  });
}
