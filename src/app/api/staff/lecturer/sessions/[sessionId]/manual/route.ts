import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";
import { generateReceiptCode } from "@/lib/attendance-qr";
import { ACADEMIC_ID_REGEX, cleanAcademicId } from "@/lib/attendance-auth";

const ALLOWED_MANUAL_STATUSES = new Set([
  "present",
  "late",
  "excused",
  "absent",
]);

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * POST /api/staff/lecturer/sessions/[sessionId]/manual
 * Marks manual attendance (present / late / excused / absent) with a mandatory reason
 * logged immutably to public.audit_logs.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;
  const { sessionId } = await context.params;

  let body: { academicId?: string; status?: string; reason?: string };
  try {
    body = (await request.json()) as {
      academicId?: string;
      status?: string;
      reason?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const academicId = cleanAcademicId(body.academicId ?? "");
  const status = (body.status ?? "").trim().toLowerCase();
  const reason = (body.reason ?? "").trim();

  if (!ACADEMIC_ID_REGEX.test(academicId)) {
    return jsonWithCors(
      request,
      { error: "الرقم الأكاديمي غير صالح." },
      { status: 400 }
    );
  }

  if (!ALLOWED_MANUAL_STATUSES.has(status)) {
    return jsonWithCors(
      request,
      { error: "حالة التحضير غير صالحة (present / late / excused / absent)." },
      { status: 400 }
    );
  }

  if (reason.length < 3) {
    return jsonWithCors(
      request,
      { error: "يجب كتابة سبب واضح للتحضير اليدوي (3 أحرف على الأقل)." },
      { status: 400 }
    );
  }

  const { data: session } = await adminClient
    .from("attendance_sessions")
    .select("id, section_id, lecturer_user_id, title")
    .eq("id", sessionId)
    .maybeSingle();

  if (!session) {
    return jsonWithCors(
      request,
      { error: "جلسة التحضير غير موجودة." },
      { status: 404 }
    );
  }

  const { data: section } = await adminClient
    .from("course_sections")
    .select("id, course_id, lecturer_user_id")
    .eq("id", session.section_id)
    .maybeSingle();

  if (
    !section ||
    (role !== "super_admin" &&
      section.lecturer_user_id !== user.id &&
      session.lecturer_user_id !== user.id)
  ) {
    return jsonWithCors(
      request,
      { error: "ممنوع: لا تملك صلاحية تعديل حضور هذه الشعبة." },
      { status: 403 }
    );
  }

  // Verify student is enrolled in this section
  const { data: enrollment } = await adminClient
    .from("student_enrollments")
    .select("id")
    .eq("section_id", section.id)
    .eq("student_academic_id", academicId)
    .maybeSingle();

  if (!enrollment) {
    return jsonWithCors(
      request,
      { error: "هذا الطالب غير مسجّل في هذه الشعبة." },
      { status: 400 }
    );
  }

  const { data: existingRecord } = await adminClient
    .from("attendance_records")
    .select("id, status, method, receipt_code, manual_reason")
    .eq("session_id", sessionId)
    .eq("student_academic_id", academicId)
    .maybeSingle();

  let receiptCode =
    (existingRecord?.receipt_code as string | null) ?? generateReceiptCode();

  if (existingRecord) {
    const { error: updateErr } = await adminClient
      .from("attendance_records")
      .update({
        status,
        method: "manual",
        manual_reason: reason,
        marked_by: user.id,
        receipt_code: receiptCode,
      })
      .eq("id", existingRecord.id);

    if (updateErr) {
      return jsonWithCors(
        request,
        {
          code: "MANUAL_ATTENDANCE_UPDATE_FAILED",
          error: `تعذر تحديث سجل الحضور: ${updateErr.message}`,
          details: { dbCode: updateErr.code ?? null, dbMessage: updateErr.message },
        },
        { status: 500 }
      );
    }
  } else {
    receiptCode = generateReceiptCode();
    const { error: insertErr } = await adminClient
      .from("attendance_records")
      .insert({
        session_id: sessionId,
        student_academic_id: academicId,
        status,
        method: "manual",
        receipt_code: receiptCode,
        device_id: null,
        marked_by: user.id,
        manual_reason: reason,
      });

    if (insertErr) {
      return jsonWithCors(
        request,
        {
          code: "MANUAL_ATTENDANCE_INSERT_FAILED",
          error: `تعذر تسجيل الحضور اليدوي: ${insertErr.message}`,
          details: { dbCode: insertErr.code ?? null, dbMessage: insertErr.message },
        },
        { status: 500 }
      );
    }
  }

  const { data: courseInfo } = await adminClient
    .from("courses")
    .select("program_id, name")
    .eq("id", section.course_id)
    .maybeSingle();

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: "manual_attendance_marked",
    target_table: "attendance_records",
    target_id: `${sessionId}:${academicId}`,
    old_data: {
      program_id: courseInfo?.program_id ?? null,
      status: existingRecord?.status ?? "absent",
      method: existingRecord?.method ?? null,
    },
    new_data: {
      program_id: courseInfo?.program_id ?? null,
      course_name: courseInfo?.name ?? null,
      session_id: sessionId,
      session_title: session.title,
      student_academic_id: academicId,
      status,
      method: "manual",
      reason,
      receipt_code: receiptCode,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    receiptCode,
    message: "تم تسجيل التحضير اليدوي وتوثيق السبب في سجل التدقيق بنجاح.",
  });
}
