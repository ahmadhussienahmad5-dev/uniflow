"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  ChevronDown,
  ChevronUp,
  Megaphone,
  Pin,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import type { AnnouncementPriority } from "@/types/uniflow";

const PRIORITY_META: Record<
  AnnouncementPriority,
  { label: string; badge: string; border: string }
> = {
  urgent: {
    label: "عاجل",
    badge:
      "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35",
    border: "border-rose-500/35 bg-rose-500/[0.04]",
  },
  important: {
    label: "مهم",
    badge:
      "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] dark:border-[#F59E0B]/30",
    border: "border-[#FDE68A] dark:border-[#F59E0B]/30 bg-[#FEF3C7]/40 dark:bg-[rgba(245,158,11,0.06)]",
  },
  normal: {
    label: "عادي",
    badge:
      "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6] dark:border-[#3B82F6]/30",
    border: "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120]",
  },
};

const PRIORITY_WEIGHT: Record<AnnouncementPriority, number> = {
  urgent: 3,
  important: 2,
  normal: 1,
};

export function AnnouncementsStrip() {
  const { announcements, courses, studentGroup } = useUniFlow();
  const [showAll, setShowAll] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const courseMap = useMemo(() => {
    const map = new Map<string, (typeof courses)[number]>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const activeAnnouncements = useMemo(() => {
    return announcements
      .filter((a) => {
        const matchesGroup =
          a.target_group === "all" || a.target_group === studentGroup;
        const notExpired =
          !a.expires_at || new Date(a.expires_at).getTime() > nowMs;
        return matchesGroup && notExpired;
      })
      .sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        const pDiff =
          PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
        if (pDiff !== 0) return pDiff;
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });
  }, [announcements, nowMs, studentGroup]);

  if (activeAnnouncements.length === 0) return null;

  const visibleList = showAll
    ? activeAnnouncements
    : activeAnnouncements.slice(0, 2);

  return (
    <section
      aria-label="آخر الإعلانات الرسمية"
      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
            <Megaphone className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold">آخر الإعلانات</h2>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              إعلانات الدفعة ومجموعة {studentGroup} المثبّتة والنشطة
            </p>
          </div>
        </div>

        {activeAnnouncements.length > 2 && (
          <button
            type="button"
            onClick={() => setShowAll((s) => !s)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] px-2.5 py-1 text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
          >
            {showAll ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>عرض أقل</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>عرض الكل ({activeAnnouncements.length})</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visibleList.map((item) => {
          const meta = PRIORITY_META[item.priority];
          const course = item.course_id ? courseMap.get(item.course_id) : null;
          return (
            <article
              key={item.id}
              className={`rounded-xl border p-3.5 space-y-1.5 ${meta.border}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}
                  >
                    {item.priority === "urgent" ? (
                      <AlertCircle className="w-3 h-3" />
                    ) : (
                      <Bell className="w-3 h-3" />
                    )}
                    {meta.label}
                  </span>

                  {item.is_pinned && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] dark:border-[#3B82F6]/30 dark:bg-[rgba(59,130,246,0.14)] px-2 py-0.5 text-[10px] font-semibold text-[#1E40AF] dark:text-[#3B82F6]">
                      <Pin className="w-3 h-3" />
                      مثبّت
                    </span>
                  )}

                  <span className="rounded-full bg-[#E2E8F0]/70 dark:bg-[#1E293B] px-2 py-0.5 text-[10px] font-semibold text-[#475569] dark:text-[#94A3B8]">
                    {item.target_group === "all"
                      ? "الكل"
                      : `مجموعة ${item.target_group}`}
                  </span>

                  {course && (
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: `${course.color}20`,
                        color: course.color,
                      }}
                    >
                      {course.code}
                    </span>
                  )}
                </div>

                <span className="text-[10px] text-zinc-500">
                  {new Date(item.created_at).toLocaleDateString("ar-SA")}
                </span>
              </div>

              <h3 className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {item.title}
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {item.content}
              </p>

              {item.expires_at && (
                <p className="text-[10px] text-zinc-500 pt-0.5">
                  صالح حتى:{" "}
                  {new Date(item.expires_at).toLocaleDateString("ar-SA", {
                    dateStyle: "medium",
                  })}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
