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
import { useOfficialTimetable } from "@/hooks/useOfficialTimetable";
import {
  findSmartWeeklyScheduleStatus,
  formatTime12Ar,
} from "@/lib/utils";
import type { WeeklyScheduleItem } from "@/types/uniflow";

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
  const { sections: officialSections, studentGroupFromRoster } =
    useOfficialTimetable();

  const effectiveGroup = studentGroupFromRoster ?? studentGroup;

  const effectiveSchedule = useMemo<WeeklyScheduleItem[]>(() => {
    if (officialSections.length > 0) {
      return officialSections.map((sec) => ({
        id: sec.id,
        day_of_week: sec.day_of_week,
        start_time: sec.start_time,
        end_time: sec.end_time,
        subject_name: sec.course_name,
        session_type: sec.session_type,
        group_name: sec.group_name,
        room: sec.room_name,
        lecturer: sec.instructor_name,
        notes: "",
        created_at: "",
      }));
    }
    return weeklySchedule;
  }, [officialSections, weeklySchedule]);

  const smartStatus = useMemo(
    () => findSmartWeeklyScheduleStatus(effectiveSchedule, effectiveGroup, now),
    [effectiveGroup, effectiveSchedule, now]
  );

  if (smartStatus.status === "empty") {
    return (
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold">بطاقة المحاضرة المباشرة</p>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              حمّل جدول مجموعتك من صفحة الجدول الأسبوعي لتظهر حالتك المباشرة هنا.
            </p>
          </div>
        </div>
        <Link
          href="/schedule"
          className="px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto transition-colors"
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
      <div className="rounded-2xl border border-emerald-500/40 bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                  جارية الآن • مجموعة {effectiveGroup}
                </span>
                <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  {formatTime12Ar(item.start_time)} - {formatTime12Ar(item.end_time)}
                </span>
              </div>
              <p className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                أنت الآن في محاضرة: {item.subject_name} — {roomText} (يتبقى{" "}
                {minutesRemaining} دقيقة)
              </p>
            </div>
          </div>

          <Link
            href="/schedule"
            className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span>الجدول</span>
            <ArrowUpLeft className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* شريط التقدّم الحي */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#475569] dark:text-[#94A3B8]">
            <span>تقدّم المحاضرة</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {progressPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-500"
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
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] dark:border-[#F59E0B]/30">
                تبدأ بعد {formatDurationAr(minutesUntilStart)}
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]">
                اليوم • مجموعة {studentGroup}
              </span>
              <span className="text-[11px] text-[#475569] dark:text-[#94A3B8] flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {roomText}
              </span>
            </div>
            <p className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              المحاضرة القادمة: {item.subject_name} — {roomText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-bold px-2.5 py-1 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
            {formatTime12Ar(item.start_time)}
          </span>
          <Link
            href="/schedule"
            className="text-xs font-bold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#60A5FA] inline-flex items-center gap-1"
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
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <div className="min-w-0 space-y-1">
          <span className="inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]">
            مجموعة {studentGroup} • تحديث تلقائي
          </span>
          <p className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            {isTomorrow
              ? `انتهت محاضرات اليوم — أول محاضرة غداً: ${nextItem.subject_name} الساعة ${formatTime12Ar(nextItem.start_time)}`
              : `انتهت محاضرات اليوم — أقرب محاضرة يوم ${smartStatus.dayLabel}: ${nextItem.subject_name} الساعة ${formatTime12Ar(nextItem.start_time)}`}
          </p>
        </div>
      </div>

      <Link
        href="/schedule"
        className="text-xs font-bold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#60A5FA] inline-flex items-center gap-1 shrink-0"
      >
        <span>عرض الجدول</span>
        <ArrowUpLeft className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}
