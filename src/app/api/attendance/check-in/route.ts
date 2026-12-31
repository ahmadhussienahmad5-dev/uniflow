import { NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { createSupabaseAdminClient, writeAuditLog } from "@/lib/supabase-admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { normalizeDigits } from "@/lib/attendance-auth";
import {
  generateReceiptCode,
  parseQrPayload,
  verifyQrPayload,
  verifyShortCode,
} from "@/lib/attendance-qr";
import { syncScheduledAttendanceSessions } from "@/lib/attendance-auto-sync";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

async function resolveAuthenticatedStudent(request: NextRequest) {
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
    if (!error && data.user) {
      user = data.user;
    }
  }

  if (!user) {
    const serverSupabase = await createServerSupabaseClient();
    if (serverSupabase) {
      const { data, error } = await serverSupabase.auth.getUser();
      if (!error && data.user) {
        user = data.user;
      }
    }
  }

  if (!user) {
    return {
      ok: false as const,
      response: jsonWithCors(
        request,
        {
          code: "UNAUTHORIZED",
          error: "يرجى تسجيل الدخول أولاً لتسجيل حضورك.",
        },
        { status: 401 }
      ),
    };
  }

  return { ok: true as const, adminClient, user };
}

/**
 * POST /api/attendance/check-in (Zero-Trust Student Check-In Engine)
 * Verifies:
 * 1. Authenticated Supabase student session + linked students_roster row
 * 2. Bound device_id (auto-binds if empty, rejects & audits on mismatch)
 * 3. HMAC-SHA256 QR payload or rotating 6-digit code within 15s window + max 10s grace
 * 4. Open & non-expired session + actual enrollment in student_enrollments
 * 5. Anti-Buddy-Punching (same device_id cannot check in 2 students in the same session)
 * 6. Duplicate check-in prevention
 */
export async function POST(request: NextRequest) {
  const auth = await resolveAuthenticatedStudent(request);
  if (!auth.ok) return auth.response;

  const { adminClient, user } = auth;
  const ip = getClientIp(request);

  // Rate limiting to prevent guessing 6-digit codes
  const rate = checkRateLimit(
    [`checkin:ip:${ip}`, `checkin:user:${user.id}`],
    15,
    5 * 60 * 1000
  );
  if (!rate.allowed) {
    return jsonWithCors(
      request,
      {
        code: "RATE_LIMITED",
        error:
          "تم تجاوز عدد محاولات التحضير المسموحة خلال 5 دقائق. يرجى الانتظار قليلاً ثم المحاولة.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  let body: {
    method?: "qr" | "code";
    qrPayload?: string;
    shortCode?: string;
    deviceId?: string;
  };
  try {
    body = (await request.json()) as {
      method?: "qr" | "code";
      qrPayload?: string;
      shortCode?: string;
      deviceId?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const deviceId = (body.deviceId ?? "").trim();
  if (deviceId.length < 8 || deviceId.length > 128) {
    return jsonWithCors(
      request,
      {
        code: "INVALID_DEVICE_ID",
        error: "تعذر التحقق من معرّف الجهاز. أعد فتح التطبيق وحاول مرة أخرى.",
      },
      { status: 400 }
    );
  }

  // Lookup student record in students_roster
  const { data: student, error: studentErr } = await adminClient
    .from("students_roster")
    .select(
      "academic_id, full_name, program_id, bound_device_id, is_activated"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (studentErr || !student) {
    return jsonWithCors(
      request,
      {
        code: "ROSTER_NOT_LINKED",
        error:
          "حسابك غير مرتبط بسجل أكاديمي في كشوفات الطلبة. يرجى مراجعة منسق التخصص.",
      },
      { status: 403 }
    );
  }

  const academicId = student.academic_id as string;
  const programId = (student.program_id as string | null) ?? null;
  const boundDeviceId = (student.bound_device_id as string | null) ?? null;

  // Strict Device Binding verification
  if (boundDeviceId && boundDeviceId !== deviceId) {
    await writeAuditLog(adminClient, {
      actor_user_id: user.id,
      actor_role: "student",
      action: "attendance_device_mismatch_blocked",
      target_table: "students_roster",
      target_id: academicId,
      new_data: {
        program_id: programId,
        expected_device_suffix: boundDeviceId.slice(-6),
        attempted_device_suffix: deviceId.slice(-6),
        reason: "محاولة تحضير من جهاز مختلف عن الجهاز المربوط بحساب الطالب",
      },
    });

    return jsonWithCors(
      request,
      {
        code: "DEVICE_MISMATCH",
        error:
          "تم رفض التحضير: هذا الجهاز لا يطابق الجهاز المربوط بحسابك. في حال تغيير هاتفك، راجع منسق التخصص لفك ارتباط الجهاز السابق.",
      },
      { status: 403 }
    );
  }

  const method = body.method === "code" ? "code" : "qr";
  // Ensure auto-scheduled sessions are opened/closed right on time before verifying QR/code
  await syncScheduledAttendanceSessions(adminClient);
  const nowMs = Date.now();

  let targetSession: {
    id: string;
    section_id: string;
    title: string;
    status: string;
    is_open: boolean;
    expires_at: string | null;
  } | null = null;

  if (method === "qr") {
    const parsedQr = parseQrPayload(body.qrPayload ?? "");
    if (!parsedQr) {
      return jsonWithCors(
        request,
        {
          code: "INVALID_QR_FORMAT",
          error: "رمز QR غير صالح أو لا يخص نظام الحضور الجامعي في UniFlow.",
        },
        { status: 400 }
      );
    }

    const [sessRes, secretRes] = await Promise.all([
      adminClient
        .from("attendance_sessions")
        .select("id, section_id, title, status, is_open, expires_at")
        .eq("id", parsedQr.sessionId)
        .maybeSingle(),
      adminClient
        .from("attendance_session_secrets")
        .select("secret_seed")
        .eq("session_id", parsedQr.sessionId)
        .maybeSingle(),
    ]);

    if (!sessRes.data || !secretRes.data?.secret_seed) {
      return jsonWithCors(
        request,
        {
          code: "SESSION_NOT_FOUND",
          error: "جلسة التحضير غير موجودة أو انتهت صلاحيتها.",
        },
        { status: 404 }
      );
    }

    const sess = sessRes.data;
    const expMs = sess.expires_at
      ? new Date(sess.expires_at as string).getTime()
      : null;

    if (!sess.is_open || sess.status === "closed") {
      return jsonWithCors(
        request,
        {
          code: "SESSION_CLOSED",
          error: "تم إغلاق جلسة التحضير ولا يمكن تسجيل الحضور بعد الإغلاق.",
        },
        { status: 410 }
      );
    }

    if (expMs !== null && expMs <= nowMs) {
      await adminClient
        .from("attendance_sessions")
        .update({
          status: "closed",
          is_open: false,
          closed_at: new Date(nowMs).toISOString(),
        })
        .eq("id", sess.id);

      return jsonWithCors(
        request,
        {
          code: "SESSION_EXPIRED",
          error: "انتهى الوقت المحدد لجلسة التحضير وأُغلقت تلقائياً.",
        },
        { status: 410 }
      );
    }

    // Verify HMAC-SHA256 within 15s slot + max 10s grace window
    const verifyResult = verifyQrPayload(
      parsedQr,
      secretRes.data.secret_seed as string,
      nowMs
    );

    if (!verifyResult.valid) {
      if (verifyResult.reason === "INVALID_SIGNATURE") {
        await writeAuditLog(adminClient, {
          actor_user_id: user.id,
          actor_role: "student",
          action: "attendance_invalid_qr_signature",
          target_table: "attendance_sessions",
          target_id: sess.id as string,
          new_data: {
            program_id: programId,
            student_academic_id: academicId,
            reason: "توقيع HMAC غير صالح لرمز QR",
          },
        });
        return jsonWithCors(
          request,
          {
            code: "INVALID_QR_SIGNATURE",
            error: "توقيع رمز QR غير صحيح. يرجى مسح الرمز المعروض مباشرة من شاشة القاعة.",
          },
          { status: 403 }
        );
      }

      return jsonWithCors(
        request,
        {
          code: "QR_WINDOW_EXPIRED",
          error:
            "انتهت صلاحية رمز QR (يتجدد كل 15 ثانية). امسح الرمز الجديد الظاهر على الشاشة الآن.",
        },
        { status: 410 }
      );
    }

    // Verify student is enrolled in this section
    const { data: enrollment } = await adminClient
      .from("student_enrollments")
      .select("id")
      .eq("student_academic_id", academicId)
      .eq("section_id", sess.section_id)
      .maybeSingle();

    if (!enrollment) {
      return jsonWithCors(
        request,
        {
          code: "NOT_ENROLLED",
          error:
            "عذراً، أنت غير مسجّل في هذه الشعبة الدراسية ولا يمكنك التحضير فيها.",
        },
        { status: 403 }
      );
    }

    targetSession = {
      id: sess.id as string,
      section_id: sess.section_id as string,
      title: (sess.title as string) || "محاضرة",
      status: sess.status as string,
      is_open: Boolean(sess.is_open),
      expires_at: (sess.expires_at as string | null) ?? null,
    };
  } else {
    // Method B: Rotating 6-digit numeric fallback code
    const cleanCode = normalizeDigits(body.shortCode ?? "").replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      return jsonWithCors(
        request,
        {
          code: "INVALID_CODE_FORMAT",
          error: "يجب إدخال رمز رقمي مكوّن من 6 أرقام بالضبط.",
        },
        { status: 400 }
      );
    }

    const { data: enrollments } = await adminClient
      .from("student_enrollments")
      .select("section_id")
      .eq("student_academic_id", academicId);

    const enrolledSectionIds = (enrollments ?? []).map(
      (e) => e.section_id as string
    );

    if (enrolledSectionIds.length === 0) {
      return jsonWithCors(
        request,
        {
          code: "NOT_ENROLLED",
          error: "لا توجد شعب مسجّلة باسمك في الفصل الدراسي الحالي.",
        },
        { status: 403 }
      );
    }

    const { data: openSessions } = await adminClient
      .from("attendance_sessions")
      .select("id, section_id, title, status, is_open, expires_at")
      .in("section_id", enrolledSectionIds)
      .eq("is_open", true);

    const validOpenSessions = (openSessions ?? []).filter((s) => {
      if (s.status === "closed") return false;
      const expMs = s.expires_at ? new Date(s.expires_at as string).getTime() : null;
      return expMs === null || expMs > nowMs;
    });

    if (validOpenSessions.length === 0) {
      return jsonWithCors(
        request,
        {
          code: "NO_OPEN_SESSION",
          error:
            "لا توجد حالياً جلسة تحضير مفتوحة لأيٍّ من شعبك المسجّلة.",
        },
        { status: 404 }
      );
    }

    const sessionIds = validOpenSessions.map((s) => s.id as string);
    const { data: secrets } = await adminClient
      .from("attendance_session_secrets")
      .select("session_id, secret_seed")
      .in("session_id", sessionIds);

    const seedBySession = new Map(
      (secrets ?? []).map((row) => [
        row.session_id as string,
        row.secret_seed as string,
      ])
    );

    for (const sess of validOpenSessions) {
      const seed = seedBySession.get(sess.id as string);
      if (!seed) continue;
      const check = verifyShortCode(cleanCode, sess.id as string, seed, nowMs);
      if (check.valid) {
        targetSession = {
          id: sess.id as string,
          section_id: sess.section_id as string,
          title: (sess.title as string) || "محاضرة",
          status: sess.status as string,
          is_open: Boolean(sess.is_open),
          expires_at: (sess.expires_at as string | null) ?? null,
        };
        break;
      }
    }

    if (!targetSession) {
      return jsonWithCors(
        request,
        {
          code: "INVALID_OR_EXPIRED_CODE",
          error:
            "الرمز الرقمي غير صحيح أو انتهت صلاحيته (يتجدد كل 15 ثانية). تحقق من الرمز الحالي وحاول مرة أخرى.",
        },
        { status: 400 }
      );
    }
  }

  // Check duplicate check-in for this student in this session
  const { data: existingOwnRecord } = await adminClient
    .from("attendance_records")
    .select("id, status, receipt_code, created_at")
    .eq("session_id", targetSession.id)
    .eq("student_academic_id", academicId)
    .maybeSingle();

  if (existingOwnRecord) {
    return jsonWithCors(
      request,
      {
        code: "ALREADY_CHECKED_IN",
        receiptCode: existingOwnRecord.receipt_code,
        error: `تم تسجيل حضورك مسبقاً في هذه الجلسة (إيصال: ${existingOwnRecord.receipt_code ?? "—"}).`,
      },
      { status: 409 }
    );
  }

  // Anti-Buddy-Punching Check: block if same device_id already checked in ANOTHER student in this session
  const { data: deviceCollision } = await adminClient
    .from("attendance_records")
    .select("id, student_academic_id")
    .eq("session_id", targetSession.id)
    .eq("device_id", deviceId)
    .neq("student_academic_id", academicId)
    .maybeSingle();

  if (deviceCollision) {
    await writeAuditLog(adminClient, {
      actor_user_id: user.id,
      actor_role: "student",
      action: "attendance_buddy_punching_blocked",
      target_table: "attendance_records",
      target_id: `${targetSession.id}:${academicId}`,
      new_data: {
        program_id: programId,
        session_id: targetSession.id,
        attempted_student_academic_id: academicId,
        previous_student_academic_id: deviceCollision.student_academic_id,
        device_suffix: deviceId.slice(-6),
        reason: "محاولة استخدام نفس الجهاز لتحضير طالبين مختلفين في نفس الجلسة (Anti-Buddy Punching)",
      },
    });

    return jsonWithCors(
      request,
      {
        code: "BUDDY_PUNCHING_BLOCKED",
        error:
          "تم رفض التحضير: استُخدم هذا الجهاز بالفعل لتحضير طالب آخر في نفس الجلسة، وتم توثيق المحاولة في سجل التدقيق.",
      },
      { status: 403 }
    );
  }

  // Auto-bind device_id on first successful check-in if empty in students_roster
  let deviceJustBound = false;
  if (!boundDeviceId) {
    const { error: bindErr } = await adminClient
      .from("students_roster")
      .update({ bound_device_id: deviceId })
      .eq("academic_id", academicId);

    if (!bindErr) {
      deviceJustBound = true;
      await writeAuditLog(adminClient, {
        actor_user_id: user.id,
        actor_role: "student",
        action: "student_device_bound_on_checkin",
        target_table: "students_roster",
        target_id: academicId,
        old_data: { bound_device_id: null, program_id: programId },
        new_data: {
          bound_device_id_suffix: deviceId.slice(-6),
          program_id: programId,
          session_id: targetSession.id,
          reason: "ربط تلقائي للجهاز عند أول عملية تحضير ناجحة",
        },
      });
    }
  }

  // Insert verified attendance record
  const receiptCode = generateReceiptCode();
  const { data: insertedRecord, error: insertErr } = await adminClient
    .from("attendance_records")
    .insert({
      session_id: targetSession.id,
      student_academic_id: academicId,
      status: "present",
      method,
      receipt_code: receiptCode,
      device_id: deviceId,
      marked_by: user.id,
    })
    .select("id, receipt_code, created_at")
    .single();

  if (insertErr) {
    if (insertErr.code === "23505") {
      const msgLower = (insertErr.message ?? "").toLowerCase();
      if (msgLower.includes("device")) {
        return jsonWithCors(
          request,
          {
            code: "BUDDY_PUNCHING_BLOCKED",
            error:
              "تم رفض التحضير: استُخدم هذا الجهاز بالفعل لتحضير طالب آخر في هذه الجلسة.",
          },
          { status: 403 }
        );
      }
      return jsonWithCors(
        request,
        {
          code: "ALREADY_CHECKED_IN",
          error: "تم تسجيل حضورك مسبقاً في هذه الجلسة.",
        },
        { status: 409 }
      );
    }

    return jsonWithCors(
      request,
      {
        code: "CHECKIN_INSERT_FAILED",
        error: `تعذر حفظ سجل الحضور: ${insertErr.message}`,
      },
      { status: 500 }
    );
  }

  const { data: sectionMeta } = await adminClient
    .from("course_sections")
    .select("course_id, section_type, target_group")
    .eq("id", targetSession.section_id)
    .maybeSingle();

  const { data: courseMeta } = sectionMeta?.course_id
    ? await adminClient
        .from("courses")
        .select("name, code")
        .eq("id", sectionMeta.course_id)
        .maybeSingle()
    : { data: null };

  return jsonWithCors(request, {
    ok: true,
    receiptCode: insertedRecord?.receipt_code ?? receiptCode,
    checkedInAt: insertedRecord?.created_at ?? new Date(nowMs).toISOString(),
    sessionTitle: targetSession.title,
    courseName: (courseMeta?.name as string) ?? "",
    courseCode: (courseMeta?.code as string) ?? "",
    deviceJustBound,
    message: deviceJustBound
      ? "تم تسجيل حضورك وربط جهازك بحسابك بنجاح!"
      : "تم تسجيل حضورك بنجاح!",
  });
}
