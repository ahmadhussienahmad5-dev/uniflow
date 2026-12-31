import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAuditLog } from "@/lib/supabase-admin";
import { generateSessionSecretSeed } from "@/lib/attendance-qr";
import {
  adenWallClockToUtcIso,
  getAdenNowParts,
  parseTimeToMinutes,
} from "@/lib/attendance-schedule";

if (typeof window !== "undefined") {
  throw new Error(
    "attendance-auto-sync.ts is strictly server-only and cannot be imported in client bundles."
  );
}

export interface AutoSyncSummary {
  closedExpiredCount: number;
  autoOpenedCount: number;
  adenDate: string;
  adenDayOfWeek: number;
}

/**
 * Just-in-Time Scheduled Attendance Session Synchronizer (Vercel Hobby compatible).
 * Called automatically on /api/staff/lecturer/* and /api/attendance/*:
 * 1. Closes any open session whose expires_at <= now.
 * 2. Auto-opens a session for any active-term section where:
 *    - auto_open_enabled = true
 *    - day_of_week matches today in Asia/Aden (UTC+3)
 *    - current Aden time is within [start_time, start_time + auto_close_minutes)
 *    - no session has been opened yet for that section on today's Aden date
 *    and sets expires_at = lecture_start + auto_close_minutes (60 or 90 mins).
 */
export async function syncScheduledAttendanceSessions(
  adminClient: SupabaseClient,
  options?: {
    sectionIds?: string[];
    nowMs?: number;
  }
): Promise<AutoSyncSummary> {
  const nowMs = options?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const aden = getAdenNowParts(nowMs);

  let closedExpiredCount = 0;
  let autoOpenedCount = 0;

  // 1) Auto-close any open sessions whose expires_at has passed
  const { data: expiredRows } = await adminClient
    .from("attendance_sessions")
    .select("id")
    .eq("is_open", true)
    .not("expires_at", "is", null)
    .lte("expires_at", nowIso);

  const expiredIds = (expiredRows ?? []).map((r) => r.id as string);
  if (expiredIds.length > 0) {
    const { error: closeErr } = await adminClient
      .from("attendance_sessions")
      .update({
        status: "closed",
        is_open: false,
        closed_at: nowIso,
      })
      .in("id", expiredIds);

    if (!closeErr) {
      closedExpiredCount = expiredIds.length;
    }
  }

  // 2) Resolve active academic term
  const { data: activeTerm } = await adminClient
    .from("academic_terms")
    .select("id")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  if (!activeTerm?.id) {
    return {
      closedExpiredCount,
      autoOpenedCount,
      adenDate: aden.dateStr,
      adenDayOfWeek: aden.dayOfWeek,
    };
  }

  // 3) Query candidate sections scheduled for TODAY in Asia/Aden with auto_open_enabled = true
  let secQuery = adminClient
    .from("course_sections")
    .select(
      "id, course_id, lecturer_user_id, day_of_week, start_time, end_time, auto_open_enabled, auto_close_minutes"
    )
    .eq("term_id", activeTerm.id)
    .eq("day_of_week", aden.dayOfWeek)
    .eq("auto_open_enabled", true);

  if (options?.sectionIds && options.sectionIds.length > 0) {
    secQuery = secQuery.in("id", options.sectionIds);
  }

  const { data: todaySections } = await secQuery;
  if (!todaySections || todaySections.length === 0) {
    return {
      closedExpiredCount,
      autoOpenedCount,
      adenDate: aden.dateStr,
      adenDayOfWeek: aden.dayOfWeek,
    };
  }

  // Filter sections whose lecture has started and is still within [start_time, start_time + auto_close_minutes)
  const dueSections = todaySections.filter((sec) => {
    const startMin = parseTimeToMinutes(sec.start_time as string | null);
    if (startMin === null) return false;
    const closeMins = Number(sec.auto_close_minutes) === 90 ? 90 : 60;
    return (
      aden.totalMinutes >= startMin &&
      aden.totalMinutes < startMin + closeMins
    );
  });

  if (dueSections.length === 0) {
    return {
      closedExpiredCount,
      autoOpenedCount,
      adenDate: aden.dateStr,
      adenDayOfWeek: aden.dayOfWeek,
    };
  }

  const dueSectionIds = dueSections.map((s) => s.id as string);

  // Check if a session already exists today for each due section (whether open or manually closed)
  const { data: existingTodaySessions } = await adminClient
    .from("attendance_sessions")
    .select("section_id")
    .in("section_id", dueSectionIds)
    .eq("session_date", aden.dateStr);

  const alreadyHasSessionToday = new Set(
    (existingTodaySessions ?? []).map((s) => s.section_id as string)
  );

  const toOpen = dueSections.filter(
    (sec) => !alreadyHasSessionToday.has(sec.id as string)
  );

  if (toOpen.length === 0) {
    return {
      closedExpiredCount,
      autoOpenedCount,
      adenDate: aden.dateStr,
      adenDayOfWeek: aden.dayOfWeek,
    };
  }

  const courseIds = Array.from(new Set(toOpen.map((s) => s.course_id as string)));
  const { data: coursesData } = await adminClient
    .from("courses")
    .select("id, name, program_id")
    .in("id", courseIds);

  const courseMap = new Map(
    (coursesData ?? []).map((c) => [
      c.id as string,
      {
        name: (c.name as string) ?? "",
        program_id: (c.program_id as string | null) ?? null,
      },
    ])
  );

  for (const sec of toOpen) {
    const sectionId = sec.id as string;
    const startTimeStr = sec.start_time as string;
    const closeMinutes = Number(sec.auto_close_minutes) === 90 ? 90 : 60;
    const startUtcIso = adenWallClockToUtcIso(aden.dateStr, startTimeStr);
    const startUtcMs = startUtcIso ? new Date(startUtcIso).getTime() : nowMs;
    const expiresAtIso = new Date(
      startUtcMs + closeMinutes * 60 * 1000
    ).toISOString();

    if (new Date(expiresAtIso).getTime() <= nowMs) {
      continue;
    }

    const course = courseMap.get(sec.course_id as string);
    const title = course?.name
      ? `محاضرة ${course.name} (${aden.dateStr})`
      : `محاضرة تلقائية (${aden.dateStr})`;

    const { data: insertedSession, error: insertErr } = await adminClient
      .from("attendance_sessions")
      .insert({
        section_id: sectionId,
        lecturer_user_id: (sec.lecturer_user_id as string | null) ?? null,
        title,
        session_date: aden.dateStr,
        duration_minutes: closeMinutes,
        status: "open",
        is_open: true,
        is_auto_opened: true,
        opened_at: nowIso,
        expires_at: expiresAtIso,
      })
      .select("id")
      .single();

    if (insertErr || !insertedSession) {
      continue;
    }

    const sessionId = insertedSession.id as string;
    const secretSeed = generateSessionSecretSeed();

    const { error: secretErr } = await adminClient
      .from("attendance_session_secrets")
      .insert({
        session_id: sessionId,
        secret_seed: secretSeed,
      });

    if (secretErr) {
      await adminClient.from("attendance_sessions").delete().eq("id", sessionId);
      continue;
    }

    await writeAuditLog(adminClient, {
      actor_user_id: (sec.lecturer_user_id as string | null) ?? null,
      actor_role: "system",
      action: "attendance_session_auto_opened",
      target_table: "attendance_sessions",
      target_id: sessionId,
      new_data: {
        program_id: course?.program_id ?? null,
        section_id: sectionId,
        course_name: course?.name ?? null,
        title,
        auto_close_minutes: closeMinutes,
        expires_at: expiresAtIso,
        aden_date: aden.dateStr,
      },
    });

    autoOpenedCount++;
  }

  return {
    closedExpiredCount,
    autoOpenedCount,
    adenDate: aden.dateStr,
    adenDayOfWeek: aden.dayOfWeek,
  };
}
