import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * PATCH /api/staff/lecturer/sessions/[sessionId]/close
 * Manually closes an active attendance session and records the event in audit_logs.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;
  const { sessionId } = await context.params;

  const { data: session } = await adminClient
    .from("attendance_sessions")
    .select("id, section_id, lecturer_user_id, title, status, is_open")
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
    role !== "super_admin" &&
    section?.lecturer_user_id !== user.id &&
    session.lecturer_user_id !== user.id
  ) {
    return jsonWithCors(
      request,
      { error: "ممنوع: لا تملك صلاحية إغلاق هذه الجلسة." },
      { status: 403 }
    );
  }

  const closedAt = new Date().toISOString();
  const { error: updateErr } = await adminClient
    .from("attendance_sessions")
    .update({ status: "closed", is_open: false, closed_at: closedAt })
    .eq("id", sessionId);

  if (updateErr) {
    return jsonWithCors(
      request,
      {
        code: "SESSION_CLOSE_FAILED",
        error: `تعذر إغلاق الجلسة: ${updateErr.message}`,
      },
      { status: 500 }
    );
  }

  const { data: courseInfo } = section?.course_id
    ? await adminClient
        .from("courses")
        .select("program_id, name")
        .eq("id", section.course_id)
        .maybeSingle()
    : { data: null };

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: "attendance_session_closed",
    target_table: "attendance_sessions",
    target_id: sessionId,
    old_data: { status: session.status, is_open: session.is_open },
    new_data: {
      program_id: courseInfo?.program_id ?? null,
      course_name: courseInfo?.name ?? null,
      title: session.title,
      status: "closed",
      closed_at: closedAt,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    closedAt,
    message: "تم إغلاق جلسة التحضير بنجاح.",
  });
}
