import {
  FULL_BATCH_SCHEDULE,
  type NewWeeklyScheduleInput,
} from "@/lib/group-a-schedule";
import type { ScheduleGroup } from "@/types/uniflow";

export interface OfficialTimeColumn {
  id: string;
  label: string;
  startHour: number;
  endHour: number;
  startTime: string;
  endTime: string;
}

export const OFFICIAL_TIMETABLE_DAYS: { value: number; label: string }[] = [
  { value: 6, label: "السبت" },
  { value: 0, label: "الأحد" },
  { value: 1, label: "الإثنين" },
  { value: 2, label: "الثلاثاء" },
  { value: 3, label: "الأربعاء" },
  { value: 4, label: "الخميس" },
];

export const OFFICIAL_TIME_COLUMNS: OfficialTimeColumn[] = [
  { id: "08-10", label: "8:00 - 10:00", startHour: 8, endHour: 10, startTime: "08:00", endTime: "10:00" },
  { id: "10-12", label: "10:00 - 12:00", startHour: 10, endHour: 12, startTime: "10:00", endTime: "12:00" },
  { id: "12-14", label: "12:00 - 2:00", startHour: 12, endHour: 14, startTime: "12:00", endTime: "14:00" },
  { id: "14-16", label: "2:00 - 4:00", startHour: 14, endHour: 16, startTime: "14:00", endTime: "16:00" },
];

export interface OfficialTimetableSlot extends NewWeeklyScheduleInput {
  id: string;
  colStartIdx: number;
  colSpan: number;
  displayLabel: string;
}

function toHours(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) + (m || 0) / 60;
}

export function formatTimeArabic12(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(":").map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 0;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const normalized = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${normalized}:${String(m).padStart(2, "0")}`;
}

export function formatTimeRangeArabic(start: string, end: string): string {
  return `${formatTimeArabic12(start)} - ${formatTimeArabic12(end)}`;
}

export const OFFICIAL_TIMETABLE_SLOTS: OfficialTimetableSlot[] = FULL_BATCH_SCHEDULE.map(
  (item, idx) => {
    const start = toHours(item.start_time);
    const end = toHours(item.end_time);
    const colStartIdx = OFFICIAL_TIME_COLUMNS.findIndex(
      (col) => start >= col.startHour && start < col.endHour
    );
    const safeStart = colStartIdx >= 0 ? colStartIdx : 0;
    const span = Math.max(1, Math.ceil((end - OFFICIAL_TIME_COLUMNS[safeStart].startHour) / 2));

    let displayLabel = item.subject_name;
    if (item.subject_name === "برمجة الحاسوب (2)" && item.session_type === "عملي") {
      displayLabel = "برمجة الحاسوب (عملي) (2)";
    } else if (item.subject_name === "تصميم الويب" && item.session_type === "عملي") {
      displayLabel = "تصميم الويب (عملي)";
    } else if (item.subject_name === "التصميم المنطقي الرقمي" && item.session_type === "عملي") {
      displayLabel = "التصميم المنطقي الرقمي (عملي)";
    } else if (item.subject_name === "الإحصاء والاحتمالات" && item.session_type === "تمارين") {
      displayLabel = "الإحصاء والاحتمالات (تمارين)";
    } else if (item.subject_name === "الرياضيات (2)" && item.session_type === "تمارين") {
      displayLabel = "الرياضيات (2) (تمارين)";
    }

    return {
      ...item,
      id: `official-${item.day_of_week}-${item.start_time}-${item.group_name}-${idx}`,
      colStartIdx: safeStart,
      colSpan: Math.min(span, OFFICIAL_TIME_COLUMNS.length - safeStart),
      displayLabel,
    };
  }
);

export function filterOfficialSlotsByGroup(
  groupFilter: ScheduleGroup
): OfficialTimetableSlot[] {
  if (groupFilter === "all") return OFFICIAL_TIMETABLE_SLOTS;
  return OFFICIAL_TIMETABLE_SLOTS.filter(
    (slot) => slot.group_name === "all" || slot.group_name === groupFilter
  );
}
