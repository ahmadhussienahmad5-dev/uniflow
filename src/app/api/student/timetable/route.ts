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

const SECTION_TYPE_TO_AR: Record<string, "نظري" | "عملي" | "تمارين" | "نشاط"> = {
  theory: "نظري",
  practical: "عملي",
  tutorial: "تمارين",
  remedial: "نظري",
  activity: "نشاط",
};

function mapTargetGroupToScheduleGroup(
  rawGroup: string | null | undefined
): "all" | "A" | "B" {
  const g = (rawGroup ?? "").trim().toUpperCase();
  if (g === "A") return "A";
  if (g === "B") return "B";
  return "all";
}

/**
 * GET /api/student/timetable
 * Single Source of Truth for Student Schedule, Smart Notes, and Live Home Attendance Card:
 * Reads directly from public.course_sections + public.courses for the active academic term
 * and resolves the student's practical group (A / B) from public.students_roster.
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
      { error: "يرجى تسجيل الدخول لعرض الجدول الدراسي." },
      { status: 401 }
    );
  }

  await syncScheduledAttendanceSessions(adminClient);

  const [termRes, studentRes] = await Promise.all([
    adminClient
      .from("academic_terms")
      .select("id, name, is_active")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle(),
    adminClient
      .from("students_roster")
      .select("academic_id, full_name, theory_group, practical_group, program_id")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const activeTerm = termRes.data ?? null;
  const student = studentRes.data ?? null;
  const studentPracticalGroup: "A" | "B" =
    ((student?.practical_group as string | null) ?? "").trim().toUpperCase() ===
    "B"
      ? "B"
      : "A";

  let sectionsQuery = adminClient
    .from("course_sections")
    .select(
      "id, course_id, term_id, section_type, target_group, lecturer_name, instructor_name, room, room_name, day_of_week, start_time, end_time"
    );

  if (activeTerm?.id) {
    sectionsQuery = sectionsQuery.eq("term_id", activeTerm.id);
  }

  const [sectionsRes, coursesRes, enrollRes, openSessionsRes] =
    await Promise.all([
      sectionsQuery,
      adminClient
        .from("courses")
        .select(
          "id, code, name, color, credit_hours, instructor, program_id, drive_folder_url"
        )
        .not("program_id", "is", null),
      student?.academic_id
        ? adminClient
            .from("student_enrollments")
            .select("section_id")
            .eq("student_academic_id", student.academic_id)
        : Promise.resolve({ data: [] }),
      adminClient
        .from("attendance_sessions")
        .select(
          "id, section_id, title, status, is_open, is_override_session, expires_at"
        )
        .eq("is_open", true),
    ]);

  if (sectionsRes.error) {
    return jsonWithCors(
      request,
      { error: `تعذر تحميل الجدول الدراسي: ${sectionsRes.error.message}` },
      { status: 500 }
    );
  }

  const courseById = new Map<
    string,
    {
      id: string;
      code: string;
      name: string;
      color: string;
      credit_hours: number;
      instructor: string;
      drive_folder_url: string;
    }
  >();

  for (const c of coursesRes.data ?? []) {
    courseById.set(c.id as string, {
      id: c.id as string,
      code: (c.code as string) ?? "",
      name: (c.name as string) ?? "",
      color: (c.color as string) || "#1E40AF",
      credit_hours: Number(c.credit_hours ?? 3),
      instructor: (c.instructor as string) ?? "",
      drive_folder_url: (c.drive_folder_url as string) ?? "",
    });
  }

  const enrolledSet = new Set(
    (enrollRes.data ?? []).map((e) => e.section_id as string)
  );

  const nowMs = Date.now();
  const openSessionBySection = new Map<
    string,
    { id: string; title: string; is_override_session: boolean }
  >();
  for (const s of openSessionsRes.data ?? []) {
    const expMs = s.expires_at
      ? new Date(s.expires_at as string).getTime()
      : null;
    if (s.status === "closed" || (expMs !== null && expMs <= nowMs)) continue;
    openSessionBySection.set(s.section_id as string, {
      id: s.id as string,
      title: (s.title as string) || "جلسة تحضير مفتوحة",
      is_override_session: Boolean(s.is_override_session),
    });
  }

  const sections = (sectionsRes.data ?? [])
    .filter((sec) => typeof sec.day_of_week === "number" && sec.start_time)
    .map((sec) => {
      const course = courseById.get(sec.course_id as string);
      const groupName = mapTargetGroupToScheduleGroup(
        sec.target_group as string | null
      );
      const sectionType = (sec.section_type as string) || "theory";
      const sessionTypeAr = SECTION_TYPE_TO_AR[sectionType] ?? "نظري";
      const roomName = (
        (sec.room_name as string | null) ||
        (sec.room as string | null) ||
        ""
      ).trim();
      const instructorName = (
        (sec.instructor_name as string | null) ||
        (sec.lecturer_name as string | null) ||
        ""
      ).trim();

      const startTime = String(sec.start_time ?? "08:00").slice(0, 5);
      const endTime = String(sec.end_time ?? "10:00").slice(0, 5);
      const dayOfWeek = Number(sec.day_of_week);
      const openSess = openSessionBySection.get(sec.id as string) ?? null;
      const isEnrolled =
        enrolledSet.size > 0
          ? enrolledSet.has(sec.id as string)
          : groupName === "all" || groupName === studentPracticalGroup;
      const windowStatus = evaluateSectionWindow(
        { day_of_week: dayOfWeek, start_time: startTime, end_time: endTime },
        nowMs
      );

      return {
        id: sec.id as string,
        course_id: sec.course_id as string,
        course_code: course?.code ?? "",
        course_name: course?.name ?? "مقرر دراسي",
        course_color: course?.color ?? "#1E40AF",
        section_type: sectionType,
        session_type: sessionTypeAr,
        target_group: (sec.target_group as string) || "م1",
        group_name: groupName,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        room_name: roomName,
        instructor_name: instructorName,
        is_enrolled: isEnrolled,
        has_open_session: Boolean(openSess),
        open_session_title: openSess?.title ?? null,
        is_override_session: Boolean(openSess?.is_override_session),
        window_status: windowStatus,
      };
    })
    .sort((a, b) => {
      const order = (d: number) => (d === 6 ? 0 : d + 1);
      const dayCmp = order(a.day_of_week) - order(b.day_of_week);
      if (dayCmp !== 0) return dayCmp;
      return a.start_time.localeCompare(b.start_time);
    });

  const activeOpenForStudent = sections.filter(
    (s) =>
      s.is_enrolled &&
      s.has_open_session &&
      (s.window_status.isWithinLectureWindow || s.is_override_session)
  );

  const adenNow = getAdenNowParts(nowMs);

  return jsonWithCors(request, {
    term: activeTerm,
    adenNow: {
      date: adenNow.dateStr,
      dayOfWeek: adenNow.dayOfWeek,
      time: `${String(adenNow.hour).padStart(2, "0")}:${String(adenNow.minute).padStart(2, "0")}`,
    },
    student: student
      ? {
          academic_id: student.academic_id as string,
          full_name: student.full_name as string,
          theory_group: (student.theory_group as string) || "م1",
          practical_group: studentPracticalGroup,
        }
      : null,
    studentGroup: studentPracticalGroup,
    courses: Array.from(courseById.values()),
    sections,
    hasOpenAttendanceSession: activeOpenForStudent.length > 0,
    openAttendanceSections: activeOpenForStudent.map((s) => ({
      section_id: s.id,
      course_name: s.course_name,
      course_code: s.course_code,
      target_group: s.target_group,
      room_name: s.room_name,
      session_title: s.open_session_title,
    })),
  });
}
