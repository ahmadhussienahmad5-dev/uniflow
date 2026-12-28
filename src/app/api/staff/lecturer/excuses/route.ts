import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/lecturer/excuses
 * - lecturer: lists excuses submitted for their assigned sections only.
 * - super_admin: lists excuses across all sections.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;
  const statusFilter = (request.nextUrl.searchParams.get("status") ?? "").trim();

  let allowedSectionIds: string[] | null = null;
  if (role !== "super_admin") {
    const { data: mySections } = await adminClient
      .from("course_sections")
      .select("id")
      .eq("lecturer_user_id", user.id);

    allowedSectionIds = (mySections ?? []).map((s) => s.id as string);
    if (allowedSectionIds.length === 0) {
      return jsonWithCors(request, { excuses: [], pendingCount: 0 });
    }
  }

  let query = adminClient
    .from("attendance_excuses")
    .select(
      "id, student_id, section_id, session_id, lecture_date, reason_text, attachment_url, status, reviewed_by, review_note, created_at, reviewed_at"
    )
    .order("created_at", { ascending: false })
    .limit(120);

  if (allowedSectionIds) {
    query = query.in("section_id", allowedSectionIds);
  }
  if (
    statusFilter === "pending" ||
    statusFilter === "approved" ||
    statusFilter === "rejected"
  ) {
    query = query.eq("status", statusFilter);
  }

  const { data: excuses, error } = await query;
  if (error) {
    return jsonWithCors(
      request,
      { error: `تعذر تحميل طلبات الأعذار: ${error.message}` },
      { status: 500 }
    );
  }

  const list = excuses ?? [];
  const studentIds = Array.from(new Set(list.map((e) => e.student_id as string)));
  const sectionIds = Array.from(new Set(list.map((e) => e.section_id as string)));
  const sessionIds = Array.from(
    new Set(
      list
        .map((e) => e.session_id as string | null)
        .filter((v): v is string => Boolean(v))
    )
  );

  const [studentsRes, sectionsRes, coursesRes, sessionsRes] = await Promise.all([
    studentIds.length > 0
      ? adminClient
          .from("students_roster")
          .select("academic_id, full_name, theory_group, practical_group")
          .in("academic_id", studentIds)
      : Promise.resolve({ data: [] }),
    sectionIds.length > 0
      ? adminClient
          .from("course_sections")
          .select("id, course_id, section_type, target_group")
          .in("id", sectionIds)
      : Promise.resolve({ data: [] }),
    adminClient.from("courses").select("id, code, name"),
    sessionIds.length > 0
      ? adminClient
          .from("attendance_sessions")
          .select("id, title, session_date")
          .in("id", sessionIds)
      : Promise.resolve({ data: [] }),
  ]);

  const studentMap = new Map(
    (studentsRes.data ?? []).map((s) => [
      s.academic_id as string,
      {
        full_name: (s.full_name as string) ?? "",
        theory_group: (s.theory_group as string) ?? "",
        practical_group: (s.practical_group as string) ?? "",
      },
    ])
  );
  const courseMap = new Map(
    (coursesRes.data ?? []).map((c) => [
      c.id as string,
      { code: (c.code as string) ?? "", name: (c.name as string) ?? "" },
    ])
  );
  const sectionMap = new Map(
    (sectionsRes.data ?? []).map((s) => {
      const course = courseMap.get(s.course_id as string);
      return [
        s.id as string,
        {
          course_code: course?.code ?? "",
          course_name: course?.name ?? "",
          section_type: s.section_type as string,
          target_group: (s.target_group as string) ?? "",
        },
      ];
    })
  );
  const sessionMap = new Map(
    (sessionsRes.data ?? []).map((s) => [
      s.id as string,
      { title: (s.title as string) ?? "", session_date: s.session_date as string },
    ])
  );

  const enriched = list.map((e) => {
    const st = studentMap.get(e.student_id as string);
    const sec = sectionMap.get(e.section_id as string);
    const sess = e.session_id ? sessionMap.get(e.session_id as string) : null;
    return {
      id: e.id as string,
      student_id: e.student_id as string,
      student_name: st?.full_name ?? "طالب",
      theory_group: st?.theory_group ?? "",
      practical_group: st?.practical_group ?? "",
      section_id: e.section_id as string,
      session_id: (e.session_id as string | null) ?? null,
      course_code: sec?.course_code ?? "",
      course_name: sec?.course_name ?? "",
      section_type: sec?.section_type ?? "",
      target_group: sec?.target_group ?? "",
      session_title: sess?.title ?? null,
      lecture_date: e.lecture_date as string,
      reason_text: e.reason_text as string,
      attachment_url: (e.attachment_url as string | null) ?? null,
      status: e.status as "pending" | "approved" | "rejected",
      review_note: (e.review_note as string | null) ?? null,
      created_at: e.created_at as string,
      reviewed_at: (e.reviewed_at as string | null) ?? null,
    };
  });

  const pendingCount = enriched.filter((e) => e.status === "pending").length;

  return jsonWithCors(request, { excuses: enriched, pendingCount });
}

/**
 * PATCH /api/staff/lecturer/excuses
 * Approves or rejects a student excuse.
 * On approval: automatically updates/inserts the student's attendance_records row
 * for that session to status = 'excused' ("مستأذن") and writes to audit_logs.
 */
export async function PATCH(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;

  let body: {
    excuseId?: string;
    decision?: "approved" | "rejected";
    reviewNote?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const excuseId = (body.excuseId ?? "").trim();
  const decision = body.decision;
  const reviewNote = (body.reviewNote ?? "").trim();

  if (!excuseId || (decision !== "approved" && decision !== "rejected")) {
    return jsonWithCors(
      request,
      { error: "معرّف العذر والقرار (approved أو rejected) مطلوبان." },
      { status: 400 }
    );
  }

  if (decision === "rejected" && reviewNote.length < 3) {
    return jsonWithCors(
      request,
      { error: "يرجى كتابة سبب رفض العذر (3 أحرف على الأقل)." },
      { status: 400 }
    );
  }

  const { data: excuse, error: exErr } = await adminClient
    .from("attendance_excuses")
    .select(
      "id, student_id, section_id, session_id, lecture_date, reason_text, status"
    )
    .eq("id", excuseId)
    .maybeSingle();

  if (exErr || !excuse) {
    return jsonWithCors(
      request,
      { error: "طلب العذر غير موجود." },
      { status: 404 }
    );
  }

  const { data: section } = await adminClient
    .from("course_sections")
    .select("id, course_id, lecturer_user_id")
    .eq("id", excuse.section_id)
    .maybeSingle();

  if (!section) {
    return jsonWithCors(
      request,
      { error: "الشعبة المرتبطة بالعذر غير موجودة." },
      { status: 404 }
    );
  }

  if (role !== "super_admin" && section.lecturer_user_id !== user.id) {
    return jsonWithCors(
      request,
      { error: "ممنوع: هذه الشعبة غير مسندة إليك." },
      { status: 403 }
    );
  }

  const nowIso = new Date().toISOString();
  const { error: updErr } = await adminClient
    .from("attendance_excuses")
    .update({
      status: decision,
      reviewed_by: user.id,
      review_note: reviewNote || null,
      reviewed_at: nowIso,
    })
    .eq("id", excuseId);

  if (updErr) {
    return jsonWithCors(
      request,
      { error: `تعذر تحديث حالة طلب العذر: ${updErr.message}` },
      { status: 500 }
    );
  }

  let updatedSessionId: string | null = (excuse.session_id as string | null) ?? null;
  let attendanceMarkedExcused = false;

  if (decision === "approved") {
    // Locate matching session (by session_id or by section_id + lecture_date)
    if (!updatedSessionId) {
      const { data: matchedSession } = await adminClient
        .from("attendance_sessions")
        .select("id")
        .eq("section_id", excuse.section_id)
        .eq("session_date", excuse.lecture_date)
        .order("opened_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      updatedSessionId = (matchedSession?.id as string | null) ?? null;
    }

    if (updatedSessionId) {
      const manualReasonText = reviewNote
        ? `عذر مقبول (مستأذن): ${reviewNote}`
        : `عذر مقبول (مستأذن): ${String(excuse.reason_text).slice(0, 120)}`;

      const { data: existingRec } = await adminClient
        .from("attendance_records")
        .select("id")
        .eq("session_id", updatedSessionId)
        .eq("student_academic_id", excuse.student_id)
        .maybeSingle();

      if (existingRec?.id) {
        const { error: recUpdErr } = await adminClient
          .from("attendance_records")
          .update({
            status: "excused",
            method: "manual",
            marked_by: user.id,
            manual_reason: manualReasonText,
          })
          .eq("id", existingRec.id);
        attendanceMarkedExcused = !recUpdErr;
      } else {
        const { error: recInsErr } = await adminClient
          .from("attendance_records")
          .insert({
            session_id: updatedSessionId,
            student_academic_id: excuse.student_id,
            status: "excused",
            method: "manual",
            marked_by: user.id,
            manual_reason: manualReasonText,
          });
        attendanceMarkedExcused = !recInsErr;
      }
    }
  }

  const { data: courseInfo } = await adminClient
    .from("courses")
    .select("name, program_id")
    .eq("id", section.course_id)
    .maybeSingle();

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action:
      decision === "approved"
        ? "attendance_excuse_approved"
        : "attendance_excuse_rejected",
    target_table: "attendance_excuses",
    target_id: excuseId,
    old_data: { status: excuse.status },
    new_data: {
      program_id: courseInfo?.program_id ?? null,
      course_name: courseInfo?.name ?? null,
      student_academic_id: excuse.student_id,
      section_id: excuse.section_id,
      session_id: updatedSessionId,
      decision,
      attendance_marked_excused: attendanceMarkedExcused,
      reason: reviewNote || String(excuse.reason_text).slice(0, 120),
    },
  });

  return jsonWithCors(request, {
    ok: true,
    decision,
    attendanceMarkedExcused,
    message:
      decision === "approved"
        ? attendanceMarkedExcused
          ? "تم قبول العذر وتحويل حالة الطالب تلقائياً إلى «مستأذن»."
          : "تم قبول العذر وحفظ القرار في السجل (لم تُفتح جلسة مسجّلة في هذا التاريخ بعد)."
        : "تم رفض العذر وتوثيق السبب في سجل التدقيق.",
  });
}
