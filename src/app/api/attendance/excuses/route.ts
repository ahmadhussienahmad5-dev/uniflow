import { NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  createSupabaseAdminClient,
  writeAuditLog,
} from "@/lib/supabase-admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

async function resolveStudentAuth(request: NextRequest) {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return {
      ok: false as const,
      response: jsonWithCors(
        request,
        { error: "إعدادات الخادم غير مكتملة." },
        { status: 503 }
      ),
    };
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
    return {
      ok: false as const,
      response: jsonWithCors(
        request,
        { error: "يرجى تسجيل الدخول أولاً." },
        { status: 401 }
      ),
    };
  }

  const { data: student } = await adminClient
    .from("students_roster")
    .select("academic_id, full_name, program_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!student) {
    return {
      ok: false as const,
      response: jsonWithCors(
        request,
        { error: "حسابك غير مرتبط بسجل أكاديمي في كشوفات الطلبة." },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true as const,
    adminClient,
    user,
    academicId: student.academic_id as string,
    fullName: student.full_name as string,
    programId: (student.program_id as string | null) ?? null,
  };
}

/**
 * GET /api/attendance/excuses
 * Lists the authenticated student's submitted excuses with status & lecturer review note.
 */
export async function GET(request: NextRequest) {
  const auth = await resolveStudentAuth(request);
  if (!auth.ok) return auth.response;

  const { adminClient, academicId } = auth;

  const { data: excuses, error } = await adminClient
    .from("attendance_excuses")
    .select(
      "id, student_id, section_id, session_id, lecture_date, reason_text, attachment_url, status, review_note, created_at, reviewed_at"
    )
    .eq("student_id", academicId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return jsonWithCors(
      request,
      { error: `تعذر تحميل طلبات الأعذار: ${error.message}` },
      { status: 500 }
    );
  }

  const sectionIds = Array.from(
    new Set((excuses ?? []).map((e) => e.section_id as string))
  );
  const sessionIds = Array.from(
    new Set(
      (excuses ?? [])
        .map((e) => e.session_id as string | null)
        .filter((v): v is string => Boolean(v))
    )
  );

  const [secRes, coursesRes, sessRes] = await Promise.all([
    sectionIds.length > 0
      ? adminClient
          .from("course_sections")
          .select("id, course_id, section_type, target_group, instructor_name, lecturer_name")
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

  const courseMap = new Map(
    (coursesRes.data ?? []).map((c) => [
      c.id as string,
      { code: (c.code as string) ?? "", name: (c.name as string) ?? "" },
    ])
  );
  const sectionMap = new Map(
    (secRes.data ?? []).map((s) => {
      const course = courseMap.get(s.course_id as string);
      return [
        s.id as string,
        {
          course_code: course?.code ?? "",
          course_name: course?.name ?? "",
          section_type: s.section_type as string,
          target_group: (s.target_group as string) ?? "",
          instructor_name:
            ((s.instructor_name as string | null) ||
              (s.lecturer_name as string | null) ||
              "").trim(),
        },
      ];
    })
  );
  const sessionMap = new Map(
    (sessRes.data ?? []).map((s) => [
      s.id as string,
      { title: (s.title as string) ?? "", session_date: s.session_date as string },
    ])
  );

  const enriched = (excuses ?? []).map((e) => {
    const sec = sectionMap.get(e.section_id as string);
    const sess = e.session_id ? sessionMap.get(e.session_id as string) : null;
    return {
      id: e.id as string,
      section_id: e.section_id as string,
      session_id: (e.session_id as string | null) ?? null,
      lecture_date: e.lecture_date as string,
      reason_text: e.reason_text as string,
      attachment_url: (e.attachment_url as string | null) ?? null,
      status: e.status as "pending" | "approved" | "rejected",
      review_note: (e.review_note as string | null) ?? null,
      created_at: e.created_at as string,
      reviewed_at: (e.reviewed_at as string | null) ?? null,
      course_code: sec?.course_code ?? "",
      course_name: sec?.course_name ?? "",
      section_type: sec?.section_type ?? "",
      target_group: sec?.target_group ?? "",
      instructor_name: sec?.instructor_name ?? "",
      session_title: sess?.title ?? null,
    };
  });

  return jsonWithCors(request, { excuses: enriched });
}

/**
 * POST /api/attendance/excuses
 * Student submits an attendance excuse for an enrolled section / missed session.
 */
export async function POST(request: NextRequest) {
  const auth = await resolveStudentAuth(request);
  if (!auth.ok) return auth.response;

  const { adminClient, user, academicId, fullName, programId } = auth;

  let body: {
    sectionId?: string;
    sessionId?: string | null;
    lectureDate?: string;
    reasonText?: string;
    attachmentUrl?: string | null;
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

  const sectionId = (body.sectionId ?? "").trim();
  const sessionId = (body.sessionId ?? "").trim() || null;
  const reasonText = (body.reasonText ?? "").trim();
  const rawAttachment = (body.attachmentUrl ?? "").trim() || null;
  let lectureDate = (body.lectureDate ?? "").trim();

  if (!sectionId) {
    return jsonWithCors(
      request,
      { error: "يجب تحديد المقرر/الشعبة الدراسية." },
      { status: 400 }
    );
  }

  if (reasonText.length < 5 || reasonText.length > 2000) {
    return jsonWithCors(
      request,
      { error: "يرجى كتابة سبب العذر بوضوح (بين 5 و2000 حرف)." },
      { status: 400 }
    );
  }

  if (
    rawAttachment &&
    !/^https?:\/\/.{4,}/i.test(rawAttachment)
  ) {
    return jsonWithCors(
      request,
      { error: "رابط المرفق يجب أن يبدأ بـ https:// أو http://." },
      { status: 400 }
    );
  }

  // Verify enrollment in section
  const { data: enrollment } = await adminClient
    .from("student_enrollments")
    .select("id")
    .eq("student_academic_id", academicId)
    .eq("section_id", sectionId)
    .maybeSingle();

  if (!enrollment) {
    return jsonWithCors(
      request,
      { error: "ممنوع: أنت غير مسجّل في هذه الشعبة الدراسية." },
      { status: 403 }
    );
  }

  if (sessionId) {
    const { data: sess } = await adminClient
      .from("attendance_sessions")
      .select("id, section_id, session_date")
      .eq("id", sessionId)
      .maybeSingle();

    if (!sess || sess.section_id !== sectionId) {
      return jsonWithCors(
        request,
        { error: "الجلسة المختارة غير مطابقة للشعبة الدراسية." },
        { status: 400 }
      );
    }
    if (!lectureDate) {
      lectureDate = sess.session_date as string;
    }
  }

  if (!lectureDate || !/^\d{4}-\d{2}-\d{2}$/.test(lectureDate)) {
    return jsonWithCors(
      request,
      { error: "يرجى تحديد تاريخ المحاضرة بصيغة صحيحة (YYYY-MM-DD)." },
      { status: 400 }
    );
  }

  // Prevent duplicate pending excuse for the same session or same section + date
  let dupQuery = adminClient
    .from("attendance_excuses")
    .select("id")
    .eq("student_id", academicId)
    .eq("section_id", sectionId)
    .eq("status", "pending");

  if (sessionId) {
    dupQuery = dupQuery.eq("session_id", sessionId);
  } else {
    dupQuery = dupQuery.eq("lecture_date", lectureDate);
  }

  const { data: existingDup } = await dupQuery.maybeSingle();
  if (existingDup) {
    return jsonWithCors(
      request,
      { error: "لديك طلب عذر قيد المراجعة بالفعل لهذه المحاضرة." },
      { status: 409 }
    );
  }

  const { data: created, error: insErr } = await adminClient
    .from("attendance_excuses")
    .insert({
      student_id: academicId,
      section_id: sectionId,
      session_id: sessionId,
      lecture_date: lectureDate,
      reason_text: reasonText,
      attachment_url: rawAttachment,
      status: "pending",
    })
    .select("id, status, lecture_date, created_at")
    .single();

  if (insErr || !created) {
    return jsonWithCors(
      request,
      { error: `تعذر إرسال طلب العذر: ${insErr?.message ?? "خطأ غير معروف"}` },
      { status: 500 }
    );
  }

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: "student",
    action: "attendance_excuse_submitted",
    target_table: "attendance_excuses",
    target_id: created.id as string,
    new_data: {
      program_id: programId,
      student_academic_id: academicId,
      student_name: fullName,
      section_id: sectionId,
      session_id: sessionId,
      lecture_date: lectureDate,
      reason: reasonText.slice(0, 140),
    },
  });

  return jsonWithCors(request, {
    ok: true,
    excuse: created,
    message: "تم إرسال طلب العذر إلى أستاذ المادة بنجاح وسيتم إشعارك بالحالة فور المراجعة.",
  });
}
