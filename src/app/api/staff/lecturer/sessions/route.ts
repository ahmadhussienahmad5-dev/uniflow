import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";
import {
  buildCurrentQrBundle,
  generateSessionSecretSeed,
} from "@/lib/attendance-qr";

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
      "id, section_id, title, session_date, status, is_open, duration_minutes, opened_at, expires_at, closed_at"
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
    const expMs = s.expires_at ? new Date(s.expires_at as string).getTime() : null;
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
      duration_minutes: Number(s.duration_minutes ?? 15),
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
 * Opens a new live attendance session with a sealed per-session secret_seed in attendance_session_secrets.
 */
export async function POST(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;

  let body: { sectionId?: string; title?: string; durationMinutes?: number };
  try {
    body = (await request.json()) as {
      sectionId?: string;
      title?: string;
      durationMinutes?: number;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const sectionId = (body.sectionId ?? "").trim();
  const title = (body.title ?? "").trim() || `محاضرة ${new Date().toISOString().slice(0, 10)}`;
  const rawDuration = Number(body.durationMinutes ?? 15);
  const durationMinutes =
    Number.isFinite(rawDuration) && rawDuration >= 1 && rawDuration <= 240
      ? Math.round(rawDuration)
      : 15;

  if (!sectionId) {
    return jsonWithCors(
      request,
      { error: "يجب اختيار الشعبة الدراسية قبل فتح الجلسة." },
      { status: 400 }
    );
  }

  const { data: section, error: secErr } = await adminClient
    .from("course_sections")
    .select("id, course_id, lecturer_user_id, section_type, target_group")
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

  const { data: courseInfo } = await adminClient
    .from("courses")
    .select("id, name, program_id")
    .eq("id", section.course_id)
    .maybeSingle();

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAtIso = new Date(
    now.getTime() + durationMinutes * 60 * 1000
  ).toISOString();

  // Close any previously open session for this section to guarantee 1 active session at a time
  await adminClient
    .from("attendance_sessions")
    .update({ status: "closed", is_open: false, closed_at: nowIso })
    .eq("section_id", sectionId)
    .eq("is_open", true);

  const { data: createdSession, error: insertErr } = await adminClient
    .from("attendance_sessions")
    .insert({
      section_id: sectionId,
      lecturer_user_id: user.id,
      title,
      session_date: nowIso.slice(0, 10),
      duration_minutes: durationMinutes,
      status: "open",
      is_open: true,
      opened_at: nowIso,
      expires_at: expiresAtIso,
    })
    .select(
      "id, section_id, title, session_date, status, is_open, duration_minutes, opened_at, expires_at"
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
    // Roll back orphan session if secret creation fails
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
    action: "attendance_session_opened",
    target_table: "attendance_sessions",
    target_id: sessionId,
    new_data: {
      program_id: courseInfo?.program_id ?? null,
      section_id: sectionId,
      course_name: courseInfo?.name ?? null,
      title,
      duration_minutes: durationMinutes,
      expires_at: expiresAtIso,
    },
  });

  const qr = buildCurrentQrBundle(sessionId, secretSeed, now.getTime());

  return jsonWithCors(request, {
    ok: true,
    session: createdSession,
    qr,
    message: "تم فتح جلسة التحضير وتوليد رمز QR الديناميكي بنجاح!",
  });
}
