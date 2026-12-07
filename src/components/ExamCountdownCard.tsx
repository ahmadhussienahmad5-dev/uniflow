"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarCheck2,
  Clock,
  Filter,
  ListFilter,
  MapPin,
  Timer,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import type { ExamType, ScheduleGroup } from "@/types/uniflow";

export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  midterm: "اختبار نصفي",
  practical: "اختبار عملي",
  quiz: "كويز",
  final: "اختبار نهائي",
};

function getRemainingParts(targetDateIso: string, nowMs: number) {
  const diffMs = Math.max(0, new Date(targetDateIso).getTime() - nowMs);
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const totalDaysFloat = diffMs / (1000 * 60 * 60 * 24);
  return { diffMs, days, hours, minutes, seconds, totalDaysFloat };
}

function getUrgencyStyle(totalDaysFloat: number) {
  if (totalDaysFloat < 3) {
    return {
      label: "أقل من 3 أيام",
      badge: "border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300",
      box: "border-rose-500/35 bg-rose-500/[0.06]",
      digit: "text-rose-600 dark:text-rose-400",
      dot: "bg-rose-500",
    };
  }
  if (totalDaysFloat <= 7) {
    return {
      label: "بين 3 و7 أيام",
      badge:
        "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300",
      box: "border-amber-500/35 bg-amber-500/[0.06]",
      digit: "text-amber-600 dark:text-amber-400",
      dot: "bg-amber-500",
    };
  }
  return {
    label: "أكثر من 7 أيام",
    badge:
      "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
    box: "border-emerald-500/30 bg-emerald-500/[0.05]",
    digit: "text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
  };
}

export function ExamCountdownCard({ showListToggle = true }: { showListToggle?: boolean }) {
  const { exams, courses, studentGroup } = useUniFlow();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [listExpanded, setListExpanded] = useState(false);
  const [filterGroup, setFilterGroup] = useState<ScheduleGroup>(studentGroup);
  const [filterCourseId, setFilterCourseId] = useState<string>("all");

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const courseMap = useMemo(() => {
    const map = new Map<string, (typeof courses)[number]>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const studentUpcomingExams = useMemo(() => {
    return exams
      .filter((ex) => {
        const isFuture = new Date(ex.exam_date).getTime() > nowMs;
        const matchesGroup =
          ex.target_group === "all" || ex.target_group === studentGroup;
        return isFuture && matchesGroup;
      })
      .sort(
        (a, b) =>
          new Date(a.exam_date).getTime() - new Date(b.exam_date).getTime()
      );
  }, [exams, nowMs, studentGroup]);

  const filteredUpcomingExams = useMemo(() => {
    return exams
      .filter((ex) => {
        const isFuture = new Date(ex.exam_date).getTime() > nowMs;
        const matchesGroup =
          filterGroup === "all" ||
          ex.target_group === "all" ||
          ex.target_group === filterGroup;
        const matchesCourse =
          filterCourseId === "all" || ex.course_id === filterCourseId;
        return isFuture && matchesGroup && matchesCourse;
      })
      .sort(
        (a, b) =>
          new Date(a.exam_date).getTime() - new Date(b.exam_date).getTime()
      );
  }, [exams, filterCourseId, filterGroup, nowMs]);

  const nextExam = studentUpcomingExams[0] ?? null;
  const nextCourse = nextExam ? courseMap.get(nextExam.course_id) : null;
  const nextTiming = nextExam
    ? getRemainingParts(nextExam.exam_date, nowMs)
    : null;
  const urgency = nextTiming
    ? getUrgencyStyle(nextTiming.totalDaysFloat)
    : null;

  return (
    <section className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
            <Timer className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold">الاختبار القادم (عدّاد تنازلي حي)</h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              أقرب اختبار لمجموعة {studentGroup} • يتحدث كل ثانية
            </p>
          </div>
        </div>

        {showListToggle && exams.length > 0 && (
          <button
            type="button"
            onClick={() => setListExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] px-3 py-1.5 text-xs font-semibold text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
          >
            <ListFilter className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>
              {listExpanded
                ? "إخفاء جميع الاختبارات"
                : `جميع الاختبارات القادمة (${studentUpcomingExams.length})`}
            </span>
          </button>
        )}
      </div>

      {nextExam && nextTiming && urgency ? (
        <div className={`rounded-xl border p-4 space-y-3 ${urgency.box}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {nextCourse && (
                <span
                  className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                  style={{
                    backgroundColor: `${nextCourse.color}20`,
                    color: nextCourse.color,
                  }}
                >
                  {nextCourse.code} — {nextCourse.name}
                </span>
              )}
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                {EXAM_TYPE_LABELS[nextExam.exam_type]}
              </span>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${urgency.badge}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${urgency.dot}`} />
              {urgency.label}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-base font-extrabold text-[#0F172A] dark:text-[#F8FAFC]">
                {nextExam.title}
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#475569] dark:text-[#94A3B8]">
                <span className="inline-flex items-center gap-1">
                  <CalendarCheck2 className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                  {new Date(nextExam.exam_date).toLocaleString("ar-SA", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
                {nextExam.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                    {nextExam.location}
                  </span>
                )}
              </div>
              {nextExam.notes && (
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  {nextExam.notes}
                </p>
              )}
            </div>

            {/* العدّاد الحي: الأيام : الساعات : الدقائق : الثواني */}
            <div
              dir="ltr"
              className="grid grid-cols-4 gap-2 shrink-0 text-center"
            >
              {[
                { val: nextTiming.days, label: "يوم" },
                { val: nextTiming.hours, label: "ساعة" },
                { val: nextTiming.minutes, label: "دقيقة" },
                { val: nextTiming.seconds, label: "ثانية" },
              ].map((cell) => (
                <div
                  key={cell.label}
                  className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0B1120] px-2.5 py-2 min-w-[54px]"
                >
                  <div className={`text-lg font-black tabular-nums ${urgency.digit}`}>
                    {String(cell.val).padStart(2, "0")}
                  </div>
                  <div className="text-[10px] font-semibold text-[#475569] dark:text-[#94A3B8]">
                    {cell.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#E2E8F0] dark:border-[#1E293B] p-5 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
          لا توجد اختبارات قادمة مسجلة لمجموعة {studentGroup} حالياً.
        </div>
      )}

      {/* قائمة جميع الاختبارات القادمة مع التصفية */}
      {listExpanded && (
        <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Filter className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
              <span>قائمة الاختبارات القادمة</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterGroup}
                onChange={(e) => setFilterGroup(e.target.value as ScheduleGroup)}
                aria-label="تصفية الاختبارات حسب المجموعة"
                className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] px-2.5 py-1.5 text-xs outline-none"
              >
                <option value="all">جميع المجموعات</option>
                <option value="A">مجموعة A</option>
                <option value="B">مجموعة B</option>
              </select>

              <select
                value={filterCourseId}
                onChange={(e) => setFilterCourseId(e.target.value)}
                aria-label="تصفية الاختبارات حسب المادة"
                className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] px-2.5 py-1.5 text-xs outline-none"
              >
                <option value="all">جميع المواد</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredUpcomingExams.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] text-center py-4">
              لا توجد اختبارات مطابقة للتصفية الحالية.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {filteredUpcomingExams.map((ex) => {
                const course = courseMap.get(ex.course_id);
                const t = getRemainingParts(ex.exam_date, nowMs);
                const u = getUrgencyStyle(t.totalDaysFloat);
                return (
                  <div
                    key={ex.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] px-3 py-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        {course && (
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: `${course.color}20`,
                              color: course.color,
                            }}
                          >
                            {course.code}
                          </span>
                        )}
                        <span className="text-xs font-bold">{ex.title}</span>
                        <span className="text-[10px] text-zinc-500">
                          •{" "}
                          {ex.target_group === "all"
                            ? "الكل"
                            : `مجموعة ${ex.target_group}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(ex.exam_date).toLocaleString("ar-SA", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>
                        {ex.location && <span>📍 {ex.location}</span>}
                      </div>
                    </div>

                    <span
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${u.badge}`}
                    >
                      متبقي {t.days}ي {t.hours}س {t.minutes}د
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
