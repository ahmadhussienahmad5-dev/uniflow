"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  ArrowUpLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  MapPin,
  Radio,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import {
  findSmartWeeklyScheduleStatus,
  formatTime12Ar,
} from "@/lib/utils";

function formatDurationAr(totalMinutes: number): string {
  const safe = Math.max(1, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins > 0) {
    return `${hours} ساعة و ${mins} دقيقة`;
  }
  if (hours > 0) {
    return `${hours} ساعة`;
  }
  return `${mins} دقيقة`;
}

export function SmartCurrentLectureCard({ now }: { now: Date }) {
  const { weeklySchedule, studentGroup } = useUniFlow();

  const smartStatus = useMemo(
    () => findSmartWeeklyScheduleStatus(weeklySchedule, studentGroup, now),
    [now, studentGroup, weeklySchedule]
  );

  if (smartStatus.status === "empty") {
    return (
      <div className="rounded-2xl border border-indigo-500/25 glass-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold">بطاقة المحاضرة الذكية</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              حمّل جدول مجموعتك من صفحة الجدول الأسبوعي لتظهر حالتك المباشرة هنا.
            </p>
          </div>
        </div>
        <Link
          href="/schedule"
          className="px-3.5 py-2 rounded-xl gradient-accent-bg text-white text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span>فتح الجدول</span>
          <ArrowUpLeft className="w-3.5 h-3.5" />
        </Link>
      </div>
    );
  }

  if (smartStatus.status === "ongoing") {
    const { item, minutesRemaining, progressPct } = smartStatus;
    const roomText = item.room?.trim() || "غير محددة";
    return (
      <div className="rounded-2xl border border-emerald-500/40 bg-gradient-to-l from-emerald-500/12 via-indigo-500/8 to-transparent glass-card p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                  جارية الآن • مجموعة {studentGroup}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatTime12Ar(item.start_time)} - {formatTime12Ar(item.end_time)}
                </span>
              </div>
              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                أنت الآن في محاضرة: {item.subject_name} — {roomText} (يتبقى{" "}
                {minutesRemaining} دقيقة)
              </p>
            </div>
          </div>

          <Link
            href="/schedule"
            className="text-xs font-bold text-emerald-600 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span>الجدول</span>
            <ArrowUpLeft className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* شريط التقدّم الحي */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>تقدّم المحاضرة</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
              {progressPct}%
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-teal-400 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (smartStatus.status === "upcoming_today") {
    const { item, minutesUntilStart } = smartStatus;
    const roomText = item.room?.trim() || "غير محددة";
    return (
      <div className="rounded-2xl border border-indigo-500/35 bg-gradient-to-l from-indigo-500/12 via-violet-500/8 to-transparent glass-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl gradient-accent-bg text-white flex items-center justify-center shrink-0 shadow-sm">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                اليوم • مجموعة {studentGroup}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {roomText}
              </span>
            </div>
            <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              المحاضرة القادمة: {item.subject_name} — تبدأ بعد{" "}
              {formatDurationAr(minutesUntilStart)} — {roomText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-bold px-2.5 py-1 rounded-xl bg-white/70 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            {formatTime12Ar(item.start_time)}
          </span>
          <Link
            href="/schedule"
            className="text-xs font-bold text-indigo-500 hover:text-indigo-400 inline-flex items-center gap-1"
          >
            <span>الجدول</span>
            <ArrowUpLeft className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  // حالة انتهاء محاضرات اليوم
  const nextItem = smartStatus.item;
  const isTomorrow = smartStatus.status === "ended_tomorrow";

  return (
    <div className="rounded-2xl border border-violet-500/30 bg-gradient-to-l from-violet-500/10 via-blue-500/8 to-transparent glass-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-500 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <div className="min-w-0 space-y-1">
          <span className="inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300">
            مجموعة {studentGroup} • تحديث تلقائي
          </span>
          <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            {isTomorrow
              ? `انتهت محاضرات اليوم — أول محاضرة غداً: ${nextItem.subject_name} الساعة ${formatTime12Ar(nextItem.start_time)}`
              : `انتهت محاضرات اليوم — أقرب محاضرة يوم ${smartStatus.dayLabel}: ${nextItem.subject_name} الساعة ${formatTime12Ar(nextItem.start_time)}`}
          </p>
        </div>
      </div>

      <Link
        href="/schedule"
        className="text-xs font-bold text-violet-500 hover:text-violet-400 inline-flex items-center gap-1 shrink-0"
      >
        <span>عرض الجدول</span>
        <ArrowUpLeft className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}
