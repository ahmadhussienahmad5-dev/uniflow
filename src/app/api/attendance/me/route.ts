import { NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { syncScheduledAttendanceSessions } from "@/lib/attendance-auto-sync";
import {
  evaluateSectionWindow,
  getAdenNowParts,
} from "@/lib/attendance-schedule";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/attendance/me
 * - Runs Just-in-Time auto-open / auto-close sync (Asia/Aden).
 * - Returns enrolled M1 sections, exact schedule windows, whether check-in is unlocked right now,
 *   attendance stats (excused is NEVER counted as unexcused absence), and deprivation warnings (25%).
 */
export async function GET(request: NextRequest) {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return jsonWithCors(
      request,
      { error: "إعدادات الخادم غير مكتملة." },
      { status: 503 }
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  let user: User | null = null;
  if (bearerToken) {
    const { data, error } = await adminClient.auth.getUser(bearerToken);
    if (!error && data.user) user = data.user;
  }
  if (!user) {
    const serverSupabase = await createServerSupabaseClient();
    if (serverSupabase) {
      const { data, error } = await serverSupabase.auth.getUser();
      if (!error && data.user) user = data.user;
    }
  }

  if (!user) {
    return jsonWithCors(
      request,
      { error: "يرجى تسجيل الدخول لعرض سجل الحضور والغياب." },
      { status: 401 }
    );
  }

  const { data: student } = await adminClient
    .from("students_roster")
    .select(
      "academic_id, full_name, level, theory_group, practical_group, bound_device_id, is_activated"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  const adenNow = getAdenNowParts();

  if (!student) {
    return jsonWithCors(request, {
      linked: false,
      student: null,
      term: null,
      adenNow: {
        date: adenNow.dateStr,
        dayOfWeek: adenNow.dayOfWeek,
        time: `${String(adenNow.hour).padStart(2, "0")}:${String(adenNow.minute).padStart(2, "0")}`,
      },
      canCheckInNow: false,
      nextCheckInLabelAr: "لم يُحدد موعد المحاضرة القادمة بعد",
      overall: {
        totalSessions: 0,
        presentCount: 0,
        lateCount: 0,
        excusedCount: 0,
        absentCount: 0,
        absenceRate: 0,
      },
      sections: [],
    });
  }

  const academicId = student.academic_id as string;

  const [termRes, enrollRes] = await Promise.all([
    adminClient
      .from("academic_terms")
      .select("id, name, is_active")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle(),
    adminClient
      .from("student_enrollments")
      .select("section_id")
      .eq("student_academic_id", academicId),
  ]);

  const activeTerm = termRes.data ?? null;
  const enrolledSectionIds = (enrollRes.data ?? []).map(
    (e) => e.section_id as string
  );

  if (enrolledSectionIds.length === 0) {
    return jsonWithCors(request, {
      linked: true,
      student: {
        academic_id: academicId,
        full_name: student.full_name as string,
        level: (student.level as string) ?? "",
        theory_group: (student.theory_group as string) ?? "",
        practical_group: (student.practical_group as string) ?? "",
        has_bound_device: Boolean(student.bound_device_id),
        bound_device_preview: student.bound_device_id
          ? `••••${String(student.bound_device_id).slice(-6)}`
          : null,
      },
      term: activeTerm,
      adenNow: {
        date: adenNow.dateStr,
        dayOfWeek: adenNow.dayOfWeek,
        time: `${String(adenNow.hour).padStart(2, "0")}:${String(adenNow.minute).padStart(2, "0")}`,
      },
      canCheckInNow: false,
      nextCheckInLabelAr: "لا توجد شعب مسجلة لك حالياً",
      overall: {
        totalSessions: 0,
        presentCount: 0,
        lateCount: 0,
        excusedCount: 0,
        absentCount: 0,
        absenceRate: 0,
      },
      sections: [],
    });
  }

  // Just-in-Time Auto-Open / Auto-Close sync for student's enrolled sections
  await syncScheduledAttendanceSessions(adminClient, {
    sectionIds: enrolledSectionIds,
  });

  let sectionsQuery = adminClient
    .from("course_sections")
    .select(
      "id, course_id, term_id, section_type, target_group, lecturer_name, instructor_name, room, room_name, day_of_week, start_time, end_time"
    )
    .in("id", enrolledSectionIds);

  if (activeTerm?.id) {
    sectionsQuery = sectionsQuery.eq("term_id", activeTerm.id);
  }

  const [sectionsRes, coursesRes, sessionsRes, recordsRes] = await Promise.all([
    sectionsQuery,
    adminClient
      .from("courses")
      .select("id, code, name, absence_limit_percent"),
    adminClient
      .from("attendance_sessions")
      .select(
        "id, section_id, title, session_date, status, is_open, is_override_session, opened_at, expires_at"
      )
      .in("section_id", enrolledSectionIds)
      .order("opened_at", { ascending: false }),
    adminClient
      .from("attendance_records")
      .select(
        "id, session_id, status, method, receipt_code, manual_reason, created_at"
      )
      .eq("student_academic_id", academicId),
  ]);

  const courseById = new Map<
    string,
    { code: string; name: string; absence_limit_percent: number }
  >();
  for (const c of coursesRes.data ?? []) {
    courseById.set(c.id as string, {
      code: (c.code as string) ?? "",
      name: (c.name as string) ?? "",
      absence_limit_percent: Number(c.absence_limit_percent ?? 25),
    });
  }

  const recordBySession = new Map(
    (recordsRes.data ?? []).map((r) => [r.session_id as string, r])
  );

  const sessionsBySection = new Map<
    string,
    Array<{
      id: string;
      title: string;
      session_date: string;
      is_open: boolean;
      is_override_session: boolean;
      opened_at: string;
      expires_at: string | null;
    }>
  >();

  const nowMs = Date.now();
  for (const s of sessionsRes.data ?? []) {
    const sid = s.section_id as string;
    const expMs = s.expires_at
      ? new Date(s.expires_at as string).getTime()
      : null;
    const effectivelyOpen =
      Boolean(s.is_open) &&
      s.status !== "closed" &&
      (expMs === null || expMs > nowMs);

    const list = sessionsBySection.get(sid) ?? [];
    list.push({
      id: s.id as string,
      title: (s.title as string) || "محاضرة",
      session_date: s.session_date as string,
      is_open: effectivelyOpen,
      is_override_session: Boolean(s.is_override_session),
      opened_at: s.opened_at as string,
      expires_at: (s.expires_at as string | null) ?? null,
    });
    sessionsBySection.set(sid, list);
  }

  let overallSessions = 0;
  let overallPresent = 0;
  let overallLate = 0;
  let overallExcused = 0;
  let overallAbsent = 0;

  let canCheckInNow = false;
  let soonestMinutes = Number.POSITIVE_INFINITY;
  let nextCheckInLabelAr = "لم يُحدد موعد المحاضرة القادمة بعد";

  const sections = (sectionsRes.data ?? [])
    .map((sec) => {
      const sid = sec.id as string;
      const course = courseById.get(sec.course_id as string);
      const limitPercent = course?.absence_limit_percent ?? 25;
      const sessList = sessionsBySection.get(sid) ?? [];

      const windowStatus = evaluateSectionWindow(
        {
          day_of_week: (sec.day_of_week as number | null) ?? null,
          start_time: (sec.start_time as string | null) ?? null,
          end_time: (sec.end_time as string | null) ?? null,
        },
        nowMs
      );

      const hasOpenSession = sessList.some((s) => s.is_open);
      const hasOpenOverrideSession = sessList.some(
        (s) => s.is_open && s.is_override_session
      );

      // Attendance scanning is unlocked ONLY when inside the lecture window OR an authorized override session is open
      const sectionCheckInUnlocked =
        windowStatus.isWithinLectureWindow || hasOpenOverrideSession;

      if (sectionCheckInUnlocked) {
        canCheckInNow = true;
      } else if (
        windowStatus.minutesUntilOpen !== null &&
        windowStatus.minutesUntilOpen < soonestMinutes
      ) {
        soonestMinutes = windowStatus.minutesUntilOpen;
        nextCheckInLabelAr = `${course?.name ?? "المحاضرة القادمة"} — ${windowStatus.nextLectureLabelAr}`;
      }

      let presentCount = 0;
      let lateCount = 0;
      let excusedCount = 0;
      let absentCount = 0;

      const history = sessList.map((sess) => {
        const rec = recordBySession.get(sess.id);
        const st =
          (rec?.status as string) ?? (sess.is_open ? "pending" : "absent");

        if (st === "present") presentCount++;
        else if (st === "late") lateCount++;
        else if (st === "excused") excusedCount++;
        else if (st === "absent") absentCount++;

        return {
          session_id: sess.id,
          title: sess.title,
          session_date: sess.session_date,
          is_open: sess.is_open,
          status: st,
          method: (rec?.method as string | null) ?? null,
          receipt_code: (rec?.receipt_code as string | null) ?? null,
          manual_reason: (rec?.manual_reason as string | null) ?? null,
          checked_in_at: (rec?.created_at as string | null) ?? null,
        };
      });

      // Excused ("مستأذن") is NEVER counted as unexcused absence!
      const countableSessions =
        presentCount + lateCount + excusedCount + absentCount;
      const absencePercent =
        countableSessions > 0
          ? Math.round((absentCount / countableSessions) * 100)
          : 0;

      const warningLevel =
        absencePercent >= limitPercent
          ? "danger"
          : absencePercent >= Math.max(10, limitPercent - 10)
            ? "warning"
            : "safe";

      overallSessions += countableSessions;
      overallPresent += presentCount;
      overallLate += lateCount;
      overallExcused += excusedCount;
      overallAbsent += absentCount;

      const resolvedInstructor =
        ((sec.instructor_name as string | null) ||
          (sec.lecturer_name as string | null) ||
          "").trim();
      const resolvedRoom =
        ((sec.room_name as string | null) || (sec.room as string | null) || "").trim();

      return {
        section_id: sid,
        course_code: course?.code ?? "",
        course_name: course?.name ?? "",
        section_type: sec.section_type as string,
        target_group: (sec.target_group as string) ?? "",
        lecturer_name: resolvedInstructor,
        room: resolvedRoom,
        day_of_week: (sec.day_of_week as number | null) ?? null,
        start_time: (sec.start_time as string | null) ?? null,
        end_time: (sec.end_time as string | null) ?? null,
        window_status: windowStatus,
        check_in_unlocked: sectionCheckInUnlocked,
        absence_limit_percent: limitPercent,
        total_sessions: countableSessions,
        present_count: presentCount,
        late_count: lateCount,
        excused_count: excusedCount,
        absent_count: absentCount,
        absence_percent: absencePercent,
        warning_level: warningLevel,
        has_open_session: hasOpenSession,
        recent_sessions: history.slice(0, 10),
      };
    })
    .sort((a, b) => {
      if (a.check_in_unlocked !== b.check_in_unlocked) {
        return a.check_in_unlocked ? -1 : 1;
      }
      if (a.has_open_session !== b.has_open_session) {
        return a.has_open_session ? -1 : 1;
      }
      const order = (d: number | null) => (d === null ? 99 : d === 6 ? 0 : d + 1);
      const dayCmp = order(a.day_of_week) - order(b.day_of_week);
      if (dayCmp !== 0) return dayCmp;
      return (a.start_time ?? "99:99").localeCompare(b.start_time ?? "99:99");
    });

  const overallAbsenceRate =
    overallSessions > 0
      ? Math.round((overallAbsent / overallSessions) * 100)
      : 0;

  return jsonWithCors(request, {
    linked: true,
    student: {
      academic_id: academicId,
      full_name: student.full_name as string,
      level: (student.level as string) ?? "",
      theory_group: (student.theory_group as string) ?? "",
      practical_group: (student.practical_group as string) ?? "",
      has_bound_device: Boolean(student.bound_device_id),
      bound_device_preview: student.bound_device_id
        ? `••••${String(student.bound_device_id).slice(-6)}`
        : null,
    },
    term: activeTerm,
    adenNow: {
      date: adenNow.dateStr,
      dayOfWeek: adenNow.dayOfWeek,
      time: `${String(adenNow.hour).padStart(2, "0")}:${String(adenNow.minute).padStart(2, "0")}`,
    },
    canCheckInNow,
    nextCheckInLabelAr,
    overall: {
      totalSessions: overallSessions,
      presentCount: overallPresent,
      lateCount: overallLate,
      excusedCount: overallExcused,
      absentCount: overallAbsent,
      absenceRate: overallAbsenceRate,
    },
    sections,
  });
}
