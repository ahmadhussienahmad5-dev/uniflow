import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { buildCurrentQrBundle } from "@/lib/attendance-qr";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/lecturer/sessions/[sessionId]/live
 * Returns:
 * - session state (auto-closing if expires_at has elapsed)
 * - fresh 15-second HMAC-SHA256 QR payload + 6-digit rotating code (when open)
 * - full live roster (present, late, excused, absent) for real-time polling
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;
  const { sessionId } = await context.params;

  const { data: session, error: sessErr } = await adminClient
    .from("attendance_sessions")
    .select(
      "id, section_id, lecturer_user_id, title, session_date, status, is_open, duration_minutes, opened_at, expires_at, closed_at"
    )
    .eq("id", sessionId)
    .maybeSingle();

  if (sessErr || !session) {
    return jsonWithCors(
      request,
      { error: "جلسة التحضير غير موجودة." },
      { status: 404 }
    );
  }

  const { data: section } = await adminClient
    .from("course_sections")
    .select("id, course_id, lecturer_user_id, section_type, target_group, room")
    .eq("id", session.section_id)
    .maybeSingle();

  if (!section) {
    return jsonWithCors(
      request,
      { error: "الشعبة المرتبطة بالجلسة غير موجودة." },
      { status: 404 }
    );
  }

  if (
    role !== "super_admin" &&
    section.lecturer_user_id !== user.id &&
    session.lecturer_user_id !== user.id
  ) {
    return jsonWithCors(
      request,
      { error: "ممنوع: لا تملك صلاحية عرض هذه الجلسة." },
      { status: 403 }
    );
  }

  const nowMs = Date.now();
  const expMs = session.expires_at
    ? new Date(session.expires_at as string).getTime()
    : null;
  let isOpen = Boolean(session.is_open) && session.status !== "closed";
  let closedAt = (session.closed_at as string | null) ?? null;

  // Auto-close session if duration expired
  if (isOpen && expMs !== null && expMs <= nowMs) {
    isOpen = false;
    closedAt = new Date(nowMs).toISOString();
    await adminClient
      .from("attendance_sessions")
      .update({ status: "closed", is_open: false, closed_at: closedAt })
      .eq("id", sessionId);
  }

  const [courseRes, secretRes, enrollRes, recordsRes] = await Promise.all([
    adminClient
      .from("courses")
      .select("id, code, name")
      .eq("id", section.course_id)
      .maybeSingle(),
    isOpen
      ? adminClient
          .from("attendance_session_secrets")
          .select("secret_seed")
          .eq("session_id", sessionId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    adminClient
      .from("student_enrollments")
      .select("student_academic_id")
      .eq("section_id", section.id),
    adminClient
      .from("attendance_records")
      .select(
        "id, student_academic_id, status, method, receipt_code, manual_reason, created_at, updated_at"
      )
      .eq("session_id", sessionId),
  ]);

  const enrolledIds = (enrollRes.data ?? []).map(
    (e) => e.student_academic_id as string
  );

  const rosterStudents: Array<{
    academic_id: string;
    full_name: string;
    theory_group: string;
    practical_group: string;
  }> = [];

  if (enrolledIds.length > 0) {
    const CHUNK = 200;
    for (let i = 0; i < enrolledIds.length; i += CHUNK) {
      const { data: studentsChunk } = await adminClient
        .from("students_roster")
        .select("academic_id, full_name, theory_group, practical_group")
        .in("academic_id", enrolledIds.slice(i, i + CHUNK));

      for (const st of studentsChunk ?? []) {
        rosterStudents.push({
          academic_id: st.academic_id as string,
          full_name: st.full_name as string,
          theory_group: (st.theory_group as string) ?? "",
          practical_group: (st.practical_group as string) ?? "",
        });
      }
    }
  }

  const recordByStudent = new Map<
    string,
    {
      id: string;
      status: "present" | "late" | "excused" | "absent";
      method: string;
      receipt_code: string | null;
      manual_reason: string | null;
      created_at: string;
    }
  >();

  for (const r of recordsRes.data ?? []) {
    recordByStudent.set(r.student_academic_id as string, {
      id: r.id as string,
      status: r.status as "present" | "late" | "excused" | "absent",
      method: r.method as string,
      receipt_code: (r.receipt_code as string | null) ?? null,
      manual_reason: (r.manual_reason as string | null) ?? null,
      created_at: r.created_at as string,
    });
  }

  const roster = rosterStudents
    .map((st) => {
      const rec = recordByStudent.get(st.academic_id);
      return {
        academic_id: st.academic_id,
        full_name: st.full_name,
        theory_group: st.theory_group,
        practical_group: st.practical_group,
        status: rec?.status ?? ("absent" as const),
        method: rec?.method ?? null,
        receipt_code: rec?.receipt_code ?? null,
        manual_reason: rec?.manual_reason ?? null,
        checked_in_at: rec?.created_at ?? null,
      };
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "ar"));

  let presentCount = 0;
  let lateCount = 0;
  let excusedCount = 0;
  let absentCount = 0;

  for (const row of roster) {
    if (row.status === "present") presentCount++;
    else if (row.status === "late") lateCount++;
    else if (row.status === "excused") excusedCount++;
    else absentCount++;
  }

  const secretSeed = (secretRes.data?.secret_seed as string | null) ?? null;
  const qr =
    isOpen && secretSeed
      ? buildCurrentQrBundle(sessionId, secretSeed, nowMs)
      : null;

  return jsonWithCors(request, {
    session: {
      id: session.id as string,
      section_id: session.section_id as string,
      title: (session.title as string) || "محاضرة بدون عنوان",
      session_date: session.session_date as string,
      status: isOpen ? "open" : "closed",
      is_open: isOpen,
      duration_minutes: Number(session.duration_minutes ?? 15),
      opened_at: session.opened_at as string,
      expires_at: (session.expires_at as string | null) ?? null,
      closed_at: closedAt,
      course_code: (courseRes.data?.code as string) ?? "",
      course_name: (courseRes.data?.name as string) ?? "",
      section_type: section.section_type as string,
      target_group: (section.target_group as string) ?? "",
      room: (section.room as string) ?? "",
    },
    qr,
    stats: {
      totalEnrolled: roster.length,
      presentCount,
      lateCount,
      excusedCount,
      absentCount,
    },
    roster,
  });
}
