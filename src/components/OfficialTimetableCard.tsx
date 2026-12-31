"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  ListFilter,
  MapPin,
  Plus,
  Rows3,
  User,
  X,
} from "lucide-react";
import {
  GROUP_LABELS,
  SESSION_TYPE_STYLES,
} from "@/lib/group-a-schedule";
import {
  OFFICIAL_TIME_COLUMNS,
  OFFICIAL_TIMETABLE_DAYS,
  formatTimeRangeArabic,
  type OfficialTimetableSlot,
} from "@/lib/official-timetable";
import { useOfficialTimetable } from "@/hooks/useOfficialTimetable";
import { cn } from "@/lib/utils";
import type { Course, ScheduleGroup, StudentGroup } from "@/types/uniflow";

interface OfficialTimetableCardProps {
  defaultGroup: StudentGroup;
  courses: Course[];
  selectedSlotId?: string | null;
  onSelectSlot: (slot: OfficialTimetableSlot | null, matchedCourse?: Course) => void;
  onAddNoteForSlot: (slot: OfficialTimetableSlot, matchedCourse?: Course) => void;
}

function mapStartTimeToColumn(startTime: string): number {
  const hour = Number(startTime.slice(0, 2));
  if (hour < 10) return 0; // 08:00-10:00
  if (hour < 12) return 1; // 10:00-12:00
  if (hour < 14) return 2; // 12:00-14:00
  return 3; // 14:00-16:00
}

export function OfficialTimetableCard({
  defaultGroup,
  courses,
  selectedSlotId,
  onSelectSlot,
  onAddNoteForSlot,
}: OfficialTimetableCardProps) {
  const { sections: liveSections, studentGroupFromRoster, term, loading } =
    useOfficialTimetable();

  const [isExpanded, setIsExpanded] = useState(true);
  const [selectedGroupFilter, setSelectedGroupFilter] =
    useState<ScheduleGroup | null>(null);
  const groupFilter: ScheduleGroup =
    selectedGroupFilter ?? studentGroupFromRoster ?? defaultGroup;

  const [mobileView, setMobileView] = useState<"cards" | "grid">("cards");
  const [mobileDay, setMobileDay] = useState<number>(() => {
    const today = new Date().getDay();
    return OFFICIAL_TIMETABLE_DAYS.some((d) => d.value === today) ? today : 6;
  });

  // Convert live course_sections from DB into OfficialTimetableSlot format
  const dbSlots = useMemo<OfficialTimetableSlot[]>(() => {
    return liveSections.map((sec) => {
      const colStartIdx = mapStartTimeToColumn(sec.start_time);
      const startHour = Number(sec.start_time.slice(0, 2));
      const endHour = Number(sec.end_time.slice(0, 2));
      const colSpan = endHour - startHour >= 3 ? 2 : 1;

      const labelSuffix =
        sec.session_type === "عملي"
          ? ` (عملي ${sec.target_group})`
          : sec.session_type === "تمارين"
            ? ` (تمارين ${sec.target_group})`
            : "";

      return {
        id: sec.id,
        day_of_week: sec.day_of_week,
        start_time: sec.start_time,
        end_time: sec.end_time,
        colStartIdx,
        colSpan,
        subject_name: sec.course_name,
        displayLabel: `${sec.course_name}${labelSuffix}`,
        session_type: sec.session_type,
        group_name: sec.group_name,
        room: sec.room_name || "—",
        lecturer: sec.instructor_name || "—",
        notes: "",
      };
    });
  }, [liveSections]);

  const findMatchedCourse = (slot: OfficialTimetableSlot): Course | undefined => {
    const liveSec = liveSections.find((s) => s.id === slot.id);
    if (liveSec) {
      const byId = courses.find((c) => c.id === liveSec.course_id);
      if (byId) return byId;
    }
    const cleanSubject = slot.subject_name.trim().toLowerCase();
    return courses.find(
      (c) =>
        c.name.trim().toLowerCase() === cleanSubject ||
        c.name.trim().toLowerCase().includes(cleanSubject) ||
        cleanSubject.includes(c.name.trim().toLowerCase())
    );
  };

  const visibleSlots = useMemo(() => {
    if (groupFilter === "all") return dbSlots;
    return dbSlots.filter(
      (s) => s.group_name === "all" || s.group_name === groupFilter
    );
  }, [dbSlots, groupFilter]);

  const selectedSlot = useMemo(
    () => visibleSlots.find((s) => s.id === selectedSlotId) ?? null,
    [selectedSlotId, visibleSlots]
  );

  const dayMobileSlots = useMemo(
    () => visibleSlots.filter((s) => s.day_of_week === mobileDay),
    [mobileDay, visibleSlots]
  );

  const renderSlotButton = (slot: OfficialTimetableSlot) => {
    const style = SESSION_TYPE_STYLES[slot.session_type];
    const matchedCourse = findMatchedCourse(slot);
    const isSelected = selectedSlotId === slot.id;

    return (
      <button
        key={slot.id}
        type="button"
        onClick={() => onSelectSlot(isSelected ? null : slot, matchedCourse)}
        className={cn(
          "w-full text-right rounded-xl border p-2.5 transition-colors cursor-pointer",
          isSelected
            ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)]"
            : "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] hover:border-[#1E40AF]/50 dark:hover:border-[#3B82F6]/50"
        )}
      >
        <div className="flex items-start justify-between gap-1.5 mb-1">
          <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-snug">
            {slot.displayLabel}
          </span>
          <span
            className={cn(
              "shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
              slot.group_name === "A"
                ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                : slot.group_name === "B"
                  ? "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                  : style.badge
            )}
          >
            {slot.group_name === "all" ? "م1 (الكل)" : `مجموعة ${slot.group_name}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#475569] dark:text-[#94A3B8]">
          {slot.room && slot.room !== "—" && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3 h-3 text-[#1E40AF] dark:text-[#3B82F6] shrink-0" />
              <span>{slot.room}</span>
            </span>
          )}
          {slot.lecturer && slot.lecturer !== "—" && (
            <span className="inline-flex items-center gap-1">
              <User className="w-3 h-3 text-emerald-500 shrink-0" />
              <span>{slot.lecturer}</span>
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <section
      aria-label="الجدول الرسمي من قاعدة البيانات"
      className="mb-6 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120]">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex items-center gap-2.5 text-right group cursor-pointer"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] border border-[#BFDBFE] dark:border-[#3B82F6]/30">
            <CalendarRange className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] group-hover:text-[#1E40AF] dark:group-hover:text-[#3B82F6] transition-colors">
              جدول {term?.name || "الفصل الدراسي الثاني 2026-2027"} (تقنية معلومات م1)
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              مُحمَّل مباشرة من الشعب الرسمية ({visibleSlots.length} شعبة) — اضغط على أي محاضرة لتصفية أو إضافة ملاحظة
            </p>
          </div>
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] mr-1" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] mr-1" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-1">
            {(["all", "A", "B"] as ScheduleGroup[]).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => {
                  setSelectedGroupFilter(grp);
                  onSelectSlot(null);
                }}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                  groupFilter === grp
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                )}
              >
                {grp === "all" ? "الكل" : GROUP_LABELS[grp]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-3 py-1.5 text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
          >
            {isExpanded ? "طي الجدول" : "عرض الجدول"}
          </button>
        </div>
      </div>

      {selectedSlot && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border-b border-[#BFDBFE] dark:border-[#3B82F6]/30">
          <div className="flex items-center gap-2 text-xs text-[#1E40AF] dark:text-[#60A5FA]">
            <ListFilter className="w-4 h-4 shrink-0" />
            <span>
              تصفية حسب: <strong>{selectedSlot.displayLabel}</strong> (
              {formatTimeRangeArabic(selectedSlot.start_time, selectedSlot.end_time)})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onAddNoteForSlot(selectedSlot, findMatchedCourse(selectedSlot))
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة ملاحظة لهذه المحاضرة
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(null)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-2.5 py-1.5 text-xs text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
            >
              <X className="w-3.5 h-3.5" />
              إلغاء التصفية
            </button>
          </div>
        </div>
      )}

      {isExpanded && (
        <div className="p-4">
          {loading && visibleSlots.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
              جارٍ تحميل الجدول الرسمي من الشعب الدراسية...
            </div>
          ) : (
            <>
              <div className="flex md:hidden items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {OFFICIAL_TIMETABLE_DAYS.map((day) => (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => setMobileDay(day.value)}
                      className={cn(
                        "shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-semibold border transition-colors",
                        mobileDay === day.value
                          ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                      )}
                    >
                      {day.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setMobileView((v) => (v === "cards" ? "grid" : "cards"))
                  }
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300"
                >
                  {mobileView === "cards" ? (
                    <>
                      <LayoutGrid className="w-3.5 h-3.5" />
                      الشبكة
                    </>
                  ) : (
                    <>
                      <Rows3 className="w-3.5 h-3.5" />
                      بطاقات
                    </>
                  )}
                </button>
              </div>

              {mobileView === "cards" && (
                <div className="md:hidden space-y-2.5">
                  {dayMobileSlots.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500">
                      لا توجد محاضرات مجدولة في هذا اليوم للمجموعة المحددة.
                    </div>
                  ) : (
                    dayMobileSlots.map((slot) => (
                      <div key={slot.id} className="space-y-1">
                        <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                          {formatTimeRangeArabic(slot.start_time, slot.end_time)}
                        </div>
                        {renderSlotButton(slot)}
                      </div>
                    ))
                  )}
                </div>
              )}

              <div
                className={cn(
                  "overflow-x-auto pb-1",
                  mobileView === "cards" ? "hidden md:block" : "block"
                )}
              >
                <table className="w-full min-w-[760px] border-collapse text-right">
                  <thead>
                    <tr className="bg-zinc-100/80 dark:bg-zinc-950/80 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                      <th className="w-24 border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-center">
                        اليوم / الوقت
                      </th>
                      {OFFICIAL_TIME_COLUMNS.map((col) => (
                        <th
                          key={col.id}
                          className="w-1/4 border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-center"
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {OFFICIAL_TIMETABLE_DAYS.map((day) => {
                      const daySlots = visibleSlots.filter(
                        (s) => s.day_of_week === day.value
                      );
                      const coveredBySpan = new Set<number>();

                      return (
                        <tr
                          key={day.value}
                          className="align-top hover:bg-zinc-50/40 dark:hover:bg-zinc-950/30"
                        >
                          <th className="border border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-950/50 px-3 py-3 text-center text-xs font-bold text-zinc-800 dark:text-zinc-200 align-middle">
                            {day.label}
                          </th>
                          {OFFICIAL_TIME_COLUMNS.map((col, colIdx) => {
                            if (coveredBySpan.has(colIdx)) return null;

                            const cellSlots = daySlots.filter(
                              (s) => s.colStartIdx === colIdx
                            );
                            const maxSpan = cellSlots.reduce(
                              (acc, s) => Math.max(acc, s.colSpan),
                              1
                            );
                            for (let offset = 1; offset < maxSpan; offset++) {
                              coveredBySpan.add(colIdx + offset);
                            }

                            return (
                              <td
                                key={col.id}
                                colSpan={maxSpan}
                                className="border border-zinc-200 dark:border-zinc-800 p-2 align-top"
                              >
                                {cellSlots.length === 0 ? (
                                  <div className="min-h-[56px] flex items-center justify-center text-[11px] text-zinc-400 dark:text-zinc-600">
                                    —
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {cellSlots.map((slot) =>
                                      renderSlotButton(slot)
                                    )}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
