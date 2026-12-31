import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";
import {
  buildCurrentQrBundle,
  generateSessionSecretSeed,
} from "@/lib/attendance-qr";
import { syncScheduledAttendanceSessions } from "@/lib/attendance-auto-sync";
import {
  evaluateSectionWindow,
  getAdenNowParts,
} from "@/lib/attendance-schedule";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/lecturer/sessions?sectionId=<uuid>
 * Lists attendance sessions for a section with attendance summary counts.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;
  const sectionId = request.nextUrl.searchParams.get("sectionId")?.trim();
  if (!sectionId) {
    return jsonWithCors(
      request,
      { error: "معرّف الشعبة (sectionId) مطلوب." },
      { status: 400 }
    );
  }

  await syncScheduledAttendanceSessions(adminClient, {
    sectionIds: [sectionId],
  });

  const { data: section, error: secErr } = await adminClient
    .from("course_sections")
    .select("id, lecturer_user_id")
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
      { error: "ممنوع: هذه الشعبة غير مسندة إلى حسابك." },
      { status: 403 }
    );
  }

  const { data: sessions, error: sessErr } = await adminClient
    .from("attendance_sessions")
    .select(
      "id, section_id, title, session_date, status, is_open, is_auto_opened, is_override_session, duration_minutes, opened_at, expires_at, closed_at"
    )
    .eq("section_id", sectionId)
    .order("opened_at", { ascending: false })
    .limit(40);

  if (sessErr) {
    return jsonWithCors(
      request,
      {
        code: "SESSIONS_SELECT_FAILED",
        error: "تعذر تحميل جلسات التحضير.",
        details: { dbCode: sessErr.code ?? null, dbMessage: sessErr.message },
      },
      { status: 500 }
    );
  }

  const sessionIds = (sessions ?? []).map((s) => s.id as string);
  const countsBySession = new Map<
    string,
    { present: number; late: number; excused: number; absent: number }
  >();

  if (sessionIds.length > 0) {
    const { data: records } = await adminClient
      .from("attendance_records")
      .select("session_id, status")
      .in("session_id", sessionIds);

    for (const r of records ?? []) {
      const sid = r.session_id as string;
      const bucket = countsBySession.get(sid) ?? {
        present: 0,
        late: 0,
        excused: 0,
        absent: 0,
      };
      if (r.status === "present") bucket.present++;
      else if (r.status === "late") bucket.late++;
      else if (r.status === "excused") bucket.excused++;
      else if (r.status === "absent") bucket.absent++;
      countsBySession.set(sid, bucket);
    }
  }

  const nowMs = Date.now();
  const formatted = (sessions ?? []).map((s) => {
    const expMs = s.expires_at
      ? new Date(s.expires_at as string).getTime()
      : null;
    const effectivelyOpen =
      Boolean(s.is_open) &&
      s.status !== "closed" &&
      (expMs === null || expMs > nowMs);
    const counts = countsBySession.get(s.id as string) ?? {
      present: 0,
      late: 0,
      excused: 0,
      absent: 0,
    };
    return {
      id: s.id as string,
      section_id: s.section_id as string,
      title: (s.title as string) || "محاضرة بدون عنوان",
      session_date: s.session_date as string,
      status: effectivelyOpen ? "open" : "closed",
      is_open: effectivelyOpen,
      is_auto_opened: Boolean(s.is_auto_opened),
      is_override_session: Boolean(s.is_override_session),
      duration_minutes: Number(s.duration_minutes ?? 60),
      opened_at: s.opened_at as string,
      expires_at: (s.expires_at as string | null) ?? null,
      closed_at: (s.closed_at as string | null) ?? null,
      counts,
    };
  });

  return jsonWithCors(request, { sessions: formatted });
}

/**
 * POST /api/staff/lecturer/sessions
 * Opens a new live attendance session ONLY within the section's Asia/Aden lecture window
 * ([start_time - 5 min, end_time] on day_of_week), unless super_admin explicitly invokes
 * documented overrideMode ("وضع الاختبار / محاضرة تعويضية").
 */
export async function POST(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;

  let body: {
    sectionId?: string;
    title?: string;
    durationMinutes?: number;
    overrideMode?: boolean;
    overrideReason?: string;
  };
  try {
    body = (await request.json()) as {
      sectionId?: string;
      title?: string;
      durationMinutes?: number;
      overrideMode?: boolean;
      overrideReason?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const sectionId = (body.sectionId ?? "").trim();
  const overrideMode = Boolean(body.overrideMode);
  const overrideReason = (body.overrideReason ?? "").trim();

  if (!sectionId) {
    return jsonWithCors(
      request,
      { error: "يجب اختيار الشعبة الدراسية قبل فتح الجلسة." },
      { status: 400 }
    );
  }

  const { data: section, error: secErr } = await adminClient
    .from("course_sections")
    .select(
      "id, course_id, lecturer_user_id, section_type, target_group, day_of_week, start_time, end_time, auto_close_minutes"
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
      { error: "ممنوع: لا يمكنك فتح جلسة تحضير لشعبة غير مسندة إليك." },
      { status: 403 }
    );
  }

  const nowMs = Date.now();
  const aden = getAdenNowParts(nowMs);
  const windowStatus = evaluateSectionWindow(
    {
      day_of_week: (section.day_of_week as number | null) ?? null,
      start_time: (section.start_time as string | null) ?? null,
      end_time: (section.end_time as string | null) ?? null,
    },
    nowMs
  );

  // Enforce strict lecture-time window (only super_admin can override for testing / makeup lecture)
  if (!windowStatus.isWithinLectureWindow) {
    if (role !== "super_admin" || !overrideMode) {
      return jsonWithCors(
        request,
        {
          code: "OUTSIDE_LECTURE_WINDOW",
          error: `خيار التحضير يظهر تلقائياً عند بداية المحاضرة فقط. الموعد القادم: ${windowStatus.nextLectureLabelAr}.`,
          window_status: windowStatus,
        },
        { status: 403 }
      );
    }
    if (overrideReason.length < 3) {
      return jsonWithCors(
        request,
        {
          code: "OVERRIDE_REASON_REQUIRED",
          error:
            "يرجى كتابة سبب فتح وضع الاختبار أو المحاضرة التعويضية (3 أحرف على الأقل) لتوثيقه في سجل التدقيق.",
        },
        { status: 400 }
      );
    }
  }

  const defaultClose = Number(section.auto_close_minutes) === 90 ? 90 : 60;
  const rawDuration = Number(body.durationMinutes ?? defaultClose);
  const durationMinutes =
    Number.isFinite(rawDuration) && rawDuration >= 1 && rawDuration <= 240
      ? Math.round(rawDuration)
      : defaultClose;

  const title = (body.title ?? "").trim() || `محاضرة ${aden.dateStr}`;

  const { data: courseInfo } = await adminClient
    .from("courses")
    .select("id, name, program_id")
    .eq("id", section.course_id)
    .maybeSingle();

  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(
    nowMs + durationMinutes * 60 * 1000
  ).toISOString();

  // Close any previously open session for this section
  await adminClient
    .from("attendance_sessions")
    .update({ status: "closed", is_open: false, closed_at: nowIso })
    .eq("section_id", sectionId)
    .eq("is_open", true);

  const isOverride = !windowStatus.isWithinLectureWindow && role === "super_admin" && overrideMode;

  const { data: createdSession, error: insertErr } = await adminClient
    .from("attendance_sessions")
    .insert({
      section_id: sectionId,
      lecturer_user_id: user.id,
      title,
      session_date: aden.dateStr,
      duration_minutes: durationMinutes,
      status: "open",
      is_open: true,
      is_auto_opened: false,
      is_override_session: isOverride,
      override_reason: isOverride ? overrideReason : null,
      opened_at: nowIso,
      expires_at: expiresAtIso,
    })
    .select(
      "id, section_id, title, session_date, status, is_open, is_auto_opened, is_override_session, duration_minutes, opened_at, expires_at"
    )
    .single();

  if (insertErr || !createdSession) {
    return jsonWithCors(
      request,
      {
        code: "SESSION_CREATE_FAILED",
        error: `تعذر إنشاء جلسة التحضير: ${insertErr?.message ?? "خطأ غير معروف"}`,
        details: {
          dbCode: insertErr?.code ?? null,
          dbMessage: insertErr?.message ?? null,
        },
      },
      { status: 500 }
    );
  }

  const sessionId = createdSession.id as string;
  const secretSeed = generateSessionSecretSeed();

  const { error: secretErr } = await adminClient
    .from("attendance_session_secrets")
    .insert({
      session_id: sessionId,
      secret_seed: secretSeed,
    });

  if (secretErr) {
    await adminClient.from("attendance_sessions").delete().eq("id", sessionId);
    return jsonWithCors(
      request,
      {
        code: "SESSION_SECRET_FAILED",
        error: `تعذر تهيئة مفتاح التوقيع الآمن للجلسة: ${secretErr.message}`,
        details: { dbCode: secretErr.code ?? null, dbMessage: secretErr.message },
      },
      { status: 500 }
    );
  }

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: isOverride
      ? "attendance_session_override_opened"
      : "attendance_session_opened",
    target_table: "attendance_sessions",
    target_id: sessionId,
    new_data: {
      program_id: courseInfo?.program_id ?? null,
      section_id: sectionId,
      course_name: courseInfo?.name ?? null,
      title,
      duration_minutes: durationMinutes,
      expires_at: expiresAtIso,
      is_override_session: isOverride,
      reason: isOverride ? overrideReason : undefined,
    },
  });

  const qr = buildCurrentQrBundle(sessionId, secretSeed, nowMs);

  return jsonWithCors(request, {
    ok: true,
    session: createdSession,
    qr,
    message: isOverride
      ? "تم فتح جلسة الاختبار / المحاضرة التعويضية وتوثيقها في سجل التدقيق!"
      : "تم فتح جلسة التحضير وتوليد رمز QR الديناميكي بنجاح!",
  });
}
