"use client";

import React from "react";
import Link from "next/link";
import { Bot, Clock, QrCode, Radio } from "lucide-react";
import { useOfficialTimetable } from "@/hooks/useOfficialTimetable";

/**
 * Top-of-Home Quick Card:
 * - When an attendance session is open for one of the student's enrolled sections:
 *   shows a prominent live pulsing emerald/cobalt banner leading straight to QR scan (/attendance?scan=1).
 * - Outside active sessions:
 *   shows a compact quick strip with direct access to Attendance (/attendance) and AI Assistant (/assistant).
 */
export function HomeLiveAttendanceCard() {
  const { hasOpenAttendanceSession, openAttendanceSections, sections } =
    useOfficialTimetable();

  const firstOpen = openAttendanceSections[0] ?? null;

  // Find the soonest upcoming enrolled section if none is open right now
  const nextSection = React.useMemo(() => {
    const candidates = sections.filter(
      (s) =>
        s.is_enrolled &&
        s.window_status &&
        typeof s.window_status.minutesUntilOpen === "number"
    );
    if (candidates.length === 0) return null;
    return candidates.sort(
      (a, b) =>
        (a.window_status.minutesUntilOpen ?? 999999) -
        (b.window_status.minutesUntilOpen ?? 999999)
    )[0];
  }, [sections]);

  if (hasOpenAttendanceSession && firstOpen) {
    return (
      <section
        aria-label="جلسة تحضير مفتوحة الآن"
        className="rounded-2xl border border-emerald-500/45 bg-gradient-to-l from-emerald-500/15 via-[#EFF6FF] to-white dark:from-emerald-500/15 dark:via-[rgba(59,130,246,0.12)] dark:to-[#131C31] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
      >
        <div className="flex items-start gap-3">
          <div className="relative w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5" />
            <span className="absolute -top-1 -end-1 flex h-3.5 w-3.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-300 border-2 border-white dark:border-[#131C31]" />
            </span>
          </div>
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              <span>جلسة تحضير مفتوحة الآن في القاعة!</span>
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-[#F8FAFC]">
              {firstOpen.course_name}
              {firstOpen.room_name ? ` — ${firstOpen.room_name}` : ""}
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              {firstOpen.session_title || "امسح رمز QR الديناميكي لتسجيل حضورك فوراً"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/attendance?scan=1"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors"
          >
            <QrCode className="w-4 h-4" />
            <span>مسح كود الحضور الآن</span>
          </Link>
          <Link
            href="/assistant"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#1E40AF]/25 dark:border-[#3B82F6]/30 bg-white dark:bg-[#0B1120] text-[#1E40AF] dark:text-[#60A5FA] text-xs font-bold"
          >
            <Bot className="w-4 h-4" />
            <span>المساعد الذكي</span>
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="وصول سريع للتحضير والمساعد الذكي"
      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center shrink-0">
          <QrCode className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            التحضير الإلكتروني السريع
          </p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate flex items-center gap-1">
            <Clock className="w-3 h-3 shrink-0" />
            <span>
              {nextSection
                ? `المحاضرة القادمة: ${nextSection.course_name} — ${nextSection.window_status.nextLectureLabelAr}`
                : "يظهر زر مسح QR تلقائياً عند بداية المحاضرة"}
            </span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Link
          href="/attendance"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-xs font-bold transition-colors"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>سجل الحضور</span>
        </Link>
        <Link
          href="/assistant"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7]/70 dark:bg-[rgba(245,158,11,0.14)] text-[#92400E] dark:text-[#F59E0B] text-xs font-bold transition-opacity hover:opacity-90"
        >
          <Bot className="w-3.5 h-3.5" />
          <span>المساعد الذكي</span>
        </Link>
      </div>
    </section>
  );
}
