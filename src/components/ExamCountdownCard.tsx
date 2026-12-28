"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarCheck2,
  Clock,
  ListFilter,
  Timer,
  UserCheck,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { staffFetch } from "@/lib/staff-api-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { ExamType } from "@/types/uniflow";

export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  midterm: "اختبار نصفي",
  practical: "اختبار عملي",
  quiz: "كويز",
  final: "اختبار نهائي",
};

interface StaffExamAnnouncement {
  id: string;
  title: string;
  body: string;
  category: "exam" | "announcement" | "schedule_change" | "urgent";
  target_scope: "all_m1" | "group_A" | "group_B" | "section";
  section_label: string | null;
  exam_date: string | null;
  is_pinned: boolean;
  author_name: string;
  author_role: "super_admin" | "coordinator" | "lecturer";
  created_at: string;
}

const ROLE_LABELS_AR: Record<StaffExamAnnouncement["author_role"], string> = {
  super_admin: "إدارة النظام",
  coordinator: "منسق التخصص",
  lecturer: "أستاذ المادة",
};

const SCOPE_LABELS_AR: Record<StaffExamAnnouncement["target_scope"], string> = {
  all_m1: "كل دفعة م1",
  group_A: "مجموعة A",
  group_B: "مجموعة B",
  section: "شعبة محددة",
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

/**
 * ExamCountdownCard — Single Source of Truth:
 * Reads upcoming exams directly from public.staff_announcements (category = 'exam' AND exam_date >= now())
 * automatically scoped to the student's practical group (A/B) and enrolled sections.
 */
export function ExamCountdownCard({
  showListToggle = true,
}: {
  showListToggle?: boolean;
}) {
  const { studentGroup } = useUniFlow();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [listExpanded, setListExpanded] = useState(false);
  const [staffExams, setStaffExams] = useState<StaffExamAnnouncement[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      return;
    }
    let active = true;
    void staffFetch<{ announcements?: StaffExamAnnouncement[] }>(
      "/api/announcements"
    ).then((res) => {
      if (!active) return;
      if (res.ok && res.data && Array.isArray(res.data.announcements)) {
        setStaffExams(
          res.data.announcements.filter(
            (a) => a.category === "exam" && Boolean(a.exam_date)
          )
        );
      }
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const upcomingExams = useMemo(() => {
    return staffExams
      .filter(
        (ex) =>
          Boolean(ex.exam_date) && new Date(ex.exam_date!).getTime() > nowMs
      )
      .sort(
        (a, b) =>
          new Date(a.exam_date!).getTime() - new Date(b.exam_date!).getTime()
      );
  }, [staffExams, nowMs]);

  const nextExam = upcomingExams[0] ?? null;
  const nextTiming =
    nextExam && nextExam.exam_date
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
              مرتبط مباشرة بإعلانات الاختبارات الرسمية لمجموعة {studentGroup} • يتحدث كل ثانية
            </p>
          </div>
        </div>

        {showListToggle && upcomingExams.length > 1 && (
          <button
            type="button"
            onClick={() => setListExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] px-3 py-1.5 text-xs font-semibold text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
          >
            <ListFilter className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>
              {listExpanded
                ? "إخفاء بقية الاختبارات"
                : `جميع الاختبارات القادمة (${upcomingExams.length})`}
            </span>
          </button>
        )}
      </div>

      {nextExam && nextExam.exam_date && nextTiming && urgency ? (
        <div className={`rounded-xl border p-4 space-y-3 ${urgency.box}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]">
                خبر اختبار رسمي
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                {nextExam.section_label ?? SCOPE_LABELS_AR[nextExam.target_scope]}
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
                  {new Date(nextExam.exam_date).toLocaleString("ar-YE", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#1E40AF] dark:text-[#60A5FA]">
                  <UserCheck className="w-3.5 h-3.5" />
                  {nextExam.author_name} ({ROLE_LABELS_AR[nextExam.author_role]})
                </span>
              </div>
              {nextExam.body && (
                <p className="text-xs text-[#475569] dark:text-[#CBD5E1] line-clamp-2">
                  {nextExam.body}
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
                  <div
                    className={`text-lg font-black tabular-nums ${urgency.digit}`}
                  >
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
          {loaded || !isSupabaseConfigured()
            ? `لا توجد اختبارات قادمة معلنة لمجموعة ${studentGroup} حالياً. ستظهر تلقائياً فور نشرها من المنسق أو أستاذ المادة.`
            : "جارٍ التحقق من مواعيد الاختبارات القادمة..."}
        </div>
      )}

      {listExpanded && upcomingExams.length > 1 && (
        <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2 max-h-64 overflow-y-auto">
          {upcomingExams.slice(1).map((ex) => {
            if (!ex.exam_date) return null;
            const t = getRemainingParts(ex.exam_date, nowMs);
            const u = getUrgencyStyle(t.totalDaysFloat);
            return (
              <div
                key={ex.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] px-3 py-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold">{ex.title}</span>
                    <span className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                      • {ex.section_label ?? SCOPE_LABELS_AR[ex.target_scope]}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[#64748B]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(ex.exam_date).toLocaleString("ar-YE", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                    <span>
                      {ex.author_name} ({ROLE_LABELS_AR[ex.author_role]})
                    </span>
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
    </section>
  );
}
