"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Clock,
  Layers,
  MapPin,
  QrCode,
  RefreshCw,
  User,
  Users,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { ExamCountdownCard } from "@/components/ExamCountdownCard";
import { PullToRefresh } from "@/components/PullToRefresh";
import { useOfficialTimetable } from "@/hooks/useOfficialTimetable";
import {
  GROUP_LABELS,
  SESSION_TYPE_STYLES,
  UNIVERSITY_WEEK_DAYS,
} from "@/lib/group-a-schedule";
import { getAdenNowParts } from "@/lib/attendance-schedule";
import { formatTime12Ar, getDayLabel, timeToMinutes } from "@/lib/utils";
import type { ScheduleGroup } from "@/types/uniflow";

export default function WeeklySchedulePage() {
  const { studentGroup, updateStudentGroup, refreshAll } = useUniFlow();
  const {
    sections,
    term,
    studentGroupFromRoster,
    loading,
    error,
    refresh: refreshTimetable,
  } = useOfficialTimetable();

  const todayDay = useMemo(() => getAdenNowParts().dayOfWeek, []);
  const [selectedMobileDay, setSelectedMobileDay] = useState<number>(todayDay);
  const [showAllMobileDays, setShowAllMobileDays] = useState(false);
  const [selectedViewGroup, setSelectedViewGroup] =
    useState<ScheduleGroup | null>(null);

  // Automatically default to the student's official practical group from students_roster
  const viewGroup: ScheduleGroup =
    selectedViewGroup ?? studentGroupFromRoster ?? studentGroup;

  const handleSelectViewGroup = (nextGroup: ScheduleGroup) => {
    setSelectedViewGroup(nextGroup);
    if (nextGroup === "A" || nextGroup === "B") {
      void updateStudentGroup(nextGroup);
    }
  };

  const handleFullRefresh = async () => {
    await Promise.all([refreshTimetable(), refreshAll()]);
  };

  const filteredSchedule = useMemo(() => {
    if (viewGroup === "all") {
      return sections;
    }
    return sections.filter(
      (item) => item.group_name === "all" || item.group_name === viewGroup
    );
  }, [sections, viewGroup]);

  const scheduleByDay = useMemo(() => {
    return UNIVERSITY_WEEK_DAYS.map((day) => ({
      ...day,
      isToday: day.value === todayDay,
      items: filteredSchedule
        .filter((item) => item.day_of_week === day.value)
        .sort(
          (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)
        ),
    }));
  }, [filteredSchedule, todayDay]);

  const todayItems = useMemo(
    () => scheduleByDay.find((d) => d.value === todayDay)?.items ?? [],
    [scheduleByDay, todayDay]
  );

  const visibleDesktopDays = useMemo(
    () =>
      scheduleByDay.filter(
        (d) => d.value !== 5 || d.items.length > 0 || d.isToday
      ),
    [scheduleByDay]
  );

  const visibleMobileDays = useMemo(() => {
    if (showAllMobileDays) {
      return scheduleByDay.filter(
        (d) => d.value !== 5 || d.items.length > 0 || d.isToday
      );
    }
    return scheduleByDay.filter((d) => d.value === selectedMobileDay);
  }, [scheduleByDay, selectedMobileDay, showAllMobileDays]);

  return (
    <PullToRefresh onRefresh={handleFullRefresh}>
      <div className="space-y-6">
        {/* الترويسة ومحول المجموعة */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              الجدول الأسبوعي الرسمي
            </h1>
            <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
              {term?.name ? `${term.name} — ` : ""}
              يعرض الشعب الرسمية لـ م1 ومجموعتك مباشرة من قاعدة البيانات.
            </p>
          </div>

          <div className="relative z-20 flex items-center gap-2 flex-wrap pointer-events-auto">
            <div
              role="group"
              aria-label="اختيار المجموعة الدراسية"
              className="relative z-20 flex items-center gap-1 p-1 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] pointer-events-auto"
            >
              <span className="px-2 text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] flex items-center gap-1 select-none">
                <Users className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">مجموعتك:</span>
              </span>
              <button
                type="button"
                aria-pressed={viewGroup === "A"}
                onClick={() => handleSelectViewGroup("A")}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors touch-manipulation cursor-pointer select-none ${
                  viewGroup === "A"
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                }`}
              >
                مجموعة A
              </button>
              <button
                type="button"
                aria-pressed={viewGroup === "B"}
                onClick={() => handleSelectViewGroup("B")}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors touch-manipulation cursor-pointer select-none ${
                  viewGroup === "B"
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                }`}
              >
                مجموعة B
              </button>
              <button
                type="button"
                aria-pressed={viewGroup === "all"}
                onClick={() => handleSelectViewGroup("all")}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 touch-manipulation cursor-pointer select-none ${
                  viewGroup === "all"
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>A + B</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void refreshTimetable()}
              disabled={loading}
              className="p-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF]"
              title="تحديث الجدول"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* بطاقة الاختبار القادم (مرتبطة مباشرة بـ staff_announcements) */}
        <ExamCountdownCard />

        {/* شريط ملخص محاضرات اليوم */}
        <div className="rounded-2xl border border-[#1E40AF]/25 dark:border-[#3B82F6]/25 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                محاضرات اليوم ({getDayLabel(todayDay)}) •{" "}
                {viewGroup === "all"
                  ? "جميع المجموعات (A + B)"
                  : `مجموعة ${viewGroup}`}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                {todayItems.length > 0
                  ? `لديك ${todayItems.length} ${
                      todayItems.length === 1 ? "محاضرة" : "محاضرات"
                    } مجدولة اليوم.`
                  : "لا توجد محاضرات مجدولة لهذا اليوم."}
              </p>
            </div>
          </div>

          <span className="text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]">
            الشعب المعروضة: {filteredSchedule.length}
          </span>
        </div>

        {loading && sections.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-10 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
            جارٍ تحميل الجدول الأسبوعي الرسمي من قاعدة البيانات...
          </div>
        ) : (
          <>
            {/* عرض الجوال */}
            <div className="md:hidden space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 flex-1">
                  {UNIVERSITY_WEEK_DAYS.filter((d) => d.value !== 5).map(
                    (day) => {
                      const isToday = day.value === todayDay;
                      const active =
                        !showAllMobileDays && selectedMobileDay === day.value;
                      const count =
                        scheduleByDay.find((d) => d.value === day.value)?.items
                          .length ?? 0;

                      return (
                        <button
                          key={day.value}
                          type="button"
                          onClick={() => {
                            setShowAllMobileDays(false);
                            setSelectedMobileDay(day.value);
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 border transition-colors flex items-center gap-1.5 ${
                            active
                              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white border-[#1E40AF] dark:border-[#3B82F6]"
                              : isToday
                                ? "border-[#1E40AF]/40 dark:border-[#3B82F6]/40 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                                : "border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8]"
                          }`}
                        >
                          <span>{day.label}</span>
                          {isToday && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-white/20">
                              اليوم
                            </span>
                          )}
                          {count > 0 && (
                            <span className="text-[10px] opacity-80">
                              ({count})
                            </span>
                          )}
                        </button>
                      );
                    }
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllMobileDays((v) => !v)}
                  className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold shrink-0 ${
                    showAllMobileDays
                      ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white border-[#1E40AF] dark:border-[#3B82F6]"
                      : "border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8]"
                  }`}
                >
                  {showAllMobileDays ? "اليوم" : "الكل"}
                </button>
              </div>

              <div className="space-y-3">
                {visibleMobileDays.map((day) => (
                  <div
                    key={day.value}
                    className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                        {day.label}
                      </h3>
                      {day.isToday && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                          محاضرات اليوم
                        </span>
                      )}
                    </div>

                    {day.items.length === 0 ? (
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8] py-3 text-center">
                        لا توجد حصص مجدولة في هذا اليوم.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {day.items.map((item) => {
                          const style = SESSION_TYPE_STYLES[item.session_type];
                          return (
                            <div
                              key={item.id}
                              className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3.5 space-y-2"
                              style={{
                                borderInlineStartWidth: "4px",
                                borderInlineStartColor: style.accent,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${style.badge}`}
                                  >
                                    {item.session_type}
                                  </span>
                                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                                    {item.group_name === "all"
                                      ? "الكل (م1)"
                                      : GROUP_LABELS[item.group_name]}
                                  </span>
                                </div>
                                {item.has_open_session && item.is_enrolled && (
                                  <Link
                                    href="/attendance?scan=1"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold animate-pulse"
                                  >
                                    <QrCode className="w-3 h-3" />
                                    <span>تحضير مفتوح</span>
                                  </Link>
                                )}
                              </div>

                              <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                                {item.course_name}
                              </h4>

                              <div className="space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                                <p className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                  <Clock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6] shrink-0" />
                                  <span>
                                    {formatTime12Ar(item.start_time)} -{" "}
                                    {formatTime12Ar(item.end_time)}
                                  </span>
                                </p>
                                {item.room_name && (
                                  <p className="flex items-center gap-1.5">
                                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                                    <span>{item.room_name}</span>
                                  </p>
                                )}
                                {item.instructor_name && (
                                  <p className="flex items-center gap-1.5">
                                    <User className="w-3.5 h-3.5 shrink-0" />
                                    <span>{item.instructor_name}</span>
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* عرض سطح المكتب */}
            <div className="hidden md:block rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] overflow-hidden">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs text-[#475569] dark:text-[#94A3B8]">
                    <th className="py-3.5 px-4 font-bold w-36">اليوم</th>
                    <th className="py-3.5 px-4 font-bold">
                      الشعب والمحاضرات المجدولة
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                  {visibleDesktopDays.map((day) => (
                    <tr
                      key={day.value}
                      className={
                        day.isToday
                          ? "bg-[#EFF6FF]/60 dark:bg-[rgba(59,130,246,0.08)]"
                          : "hover:bg-[#F5F7FA]/70 dark:hover:bg-[#0B1120]/50 transition-colors"
                      }
                    >
                      <td className="py-4 px-4 align-top">
                        <div className="space-y-1">
                          <span className="text-sm font-bold block text-[#0F172A] dark:text-[#F8FAFC]">
                            {day.label}
                          </span>
                          {day.isToday && (
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1E40AF] dark:bg-[#3B82F6] text-white">
                              اليوم
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {day.items.length === 0 ? (
                          <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                            لا توجد حصص مجدولة
                          </span>
                        ) : (
                          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
                            {day.items.map((item) => {
                              const style =
                                SESSION_TYPE_STYLES[item.session_type];
                              return (
                                <div
                                  key={item.id}
                                  className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3.5 space-y-2"
                                  style={{
                                    borderInlineStartWidth: "4px",
                                    borderInlineStartColor: style.accent,
                                  }}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span
                                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${style.badge}`}
                                      >
                                        {item.session_type}
                                      </span>
                                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                                        {item.group_name === "all"
                                          ? "الكل (م1)"
                                          : GROUP_LABELS[item.group_name]}
                                      </span>
                                    </div>
                                    {item.has_open_session &&
                                      item.is_enrolled && (
                                        <Link
                                          href="/attendance?scan=1"
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold animate-pulse"
                                        >
                                          <QrCode className="w-3 h-3" />
                                          <span>تحضير</span>
                                        </Link>
                                      )}
                                  </div>

                                  <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                                    {item.course_name}
                                  </h4>

                                  <div className="space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                                    <p className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                      <Clock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6] shrink-0" />
                                      <span>
                                        {formatTime12Ar(item.start_time)} -{" "}
                                        {formatTime12Ar(item.end_time)}
                                      </span>
                                    </p>
                                    {item.room_name && (
                                      <p className="flex items-center gap-1.5">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                                        <span>{item.room_name}</span>
                                      </p>
                                    )}
                                    {item.instructor_name && (
                                      <p className="flex items-center gap-1.5">
                                        <User className="w-3.5 h-3.5 shrink-0" />
                                        <span>{item.instructor_name}</span>
                                      </p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </PullToRefresh>
  );
}
