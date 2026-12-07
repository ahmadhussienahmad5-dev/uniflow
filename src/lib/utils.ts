import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type {
  Assignment,
  AssignmentPriority,
  AssignmentStatus,
  Lecture,
  LectureType,
  ResourceCategory,
  StudentGroup,
  WeeklyScheduleItem,
} from "@/types/uniflow";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const ARABIC_DAYS: { value: number; label: string; short: string }[] = [
  { value: 0, label: "الأحد", short: "أحد" },
  { value: 1, label: "الإثنين", short: "إثنين" },
  { value: 2, label: "الثلاثاء", short: "ثلاثاء" },
  { value: 3, label: "الأربعاء", short: "أربعاء" },
  { value: 4, label: "الخميس", short: "خميس" },
  { value: 5, label: "الجمعة", short: "جمعة" },
  { value: 6, label: "السبت", short: "سبت" },
];

export const COURSE_COLORS = [
  "#1E40AF", // Royal Blue
  "#3B82F6", // Cobalt Blue
  "#0284C7", // Ocean Blue
  "#0D9488", // Teal
  "#10B981", // Emerald
  "#D97706", // Amber
  "#DC2626", // Red
  "#475569", // Slate
];

export const STATUS_LABELS: Record<AssignmentStatus, string> = {
  pending: "قيد الانتظار",
  in_progress: "جاري العمل",
  completed: "تم التسليم",
  overdue: "متأخر",
};

export const PRIORITY_LABELS: Record<AssignmentPriority, string> = {
  urgent: "عاجل",
  medium: "متوسط",
  normal: "عادي",
};

export const RESOURCE_CATEGORY_LABELS: Record<ResourceCategory, string> = {
  summary: "ملخص",
  slides: "سلايدات",
  book: "كتاب",
  past_exam: "امتحان سابق",
  other: "أخرى",
};

export const LECTURE_TYPE_LABELS: Record<LectureType, string> = {
  lecture: "محاضرة",
  section: "سكشن",
  lab: "معمل",
  online: "أونلاين",
};

export function getDayLabel(day: number): string {
  return ARABIC_DAYS.find((d) => d.value === day)?.label ?? "غير محدد";
}

export function formatTime12Ar(timeStr: string): string {
  if (!timeStr) return "";
  const [hRaw, mRaw] = timeStr.split(":");
  const h = Number(hRaw);
  const m = Number(mRaw ?? 0);
  if (Number.isNaN(h)) return timeStr;
  const period = h >= 12 ? "م" : "ص";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function formatDateAr(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-SA", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * تحديد ما إذا كان التكليف متأخراً تلقائياً
 */
export function resolveEffectiveStatus(assignment: Assignment, now = new Date()): AssignmentStatus {
  if (assignment.status === "completed") return "completed";
  const due = new Date(assignment.due_date);
  if (due.getTime() < now.getTime()) return "overdue";
  return assignment.status;
}

/**
 * حساب الوقت المتبقي للتكليف
 */
export function getRemainingTimeText(dueDateIso: string, now = new Date()): {
  isOverdue: boolean;
  isWithin48Hours: boolean;
  text: string;
  diffMs: number;
} {
  const due = new Date(dueDateIso).getTime();
  const diffMs = due - now.getTime();
  if (diffMs <= 0) {
    const passedHours = Math.floor(Math.abs(diffMs) / (1000 * 60 * 60));
    const passedDays = Math.floor(passedHours / 24);
    return {
      isOverdue: true,
      isWithin48Hours: false,
      diffMs,
      text: passedDays > 0 ? `متأخر منذ ${passedDays} يوم` : `متأخر منذ ${Math.max(1, passedHours)} ساعة`,
    };
  }
  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;

  const isWithin48Hours = diffMs <= 48 * 60 * 60 * 1000;

  let text = "";
  if (days > 0) {
    text = `متبقي ${days} يوم و${remHours} ساعة`;
  } else if (hours > 0) {
    text = `متبقي ${hours} ساعة و${minutes} دقيقة`;
  } else {
    text = `متبقي ${Math.max(1, minutes)} دقيقة`;
  }

  return {
    isOverdue: false,
    isWithin48Hours,
    diffMs,
    text,
  };
}

export interface NextLectureResult {
  lecture: Lecture;
  status: "ongoing" | "upcoming_today" | "upcoming_week";
  minutesUntilStart: number;
  minutesRemaining: number;
}

/**
 * حساب المحاضرة الحالية أو القادمة بناءً على اليوم والوقت الحالي
 */
export function findNextLecture(lectures: Lecture[], now = new Date()): NextLectureResult | null {
  if (!lectures.length) return null;

  const currentDay = now.getDay(); // 0 = Sunday ... 6 = Saturday
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // 1. هل توجد محاضرة جارية الآن؟
  const todayLectures = lectures
    .filter((l) => l.day_of_week === currentDay)
    .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));

  for (const lec of todayLectures) {
    const start = timeToMinutes(lec.start_time);
    const end = timeToMinutes(lec.end_time);
    if (currentMinutes >= start && currentMinutes < end) {
      return {
        lecture: lec,
        status: "ongoing",
        minutesUntilStart: 0,
        minutesRemaining: end - currentMinutes,
      };
    }
  }

  // 2. هل توجد محاضرة قادمة اليوم؟
  for (const lec of todayLectures) {
    const start = timeToMinutes(lec.start_time);
    if (start > currentMinutes) {
      return {
        lecture: lec,
        status: "upcoming_today",
        minutesUntilStart: start - currentMinutes,
        minutesRemaining: 0,
      };
    }
  }

  // 3. أقرب محاضرة خلال الأيام القادمة
  for (let offset = 1; offset <= 7; offset++) {
    const targetDay = (currentDay + offset) % 7;
    const dayLectures = lectures
      .filter((l) => l.day_of_week === targetDay)
      .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
    if (dayLectures.length > 0) {
      const lec = dayLectures[0];
      const start = timeToMinutes(lec.start_time);
      const minutesUntilStart = offset * 24 * 60 - currentMinutes + start;
      return {
        lecture: lec,
        status: "upcoming_week",
        minutesUntilStart,
        minutesRemaining: 0,
      };
    }
  }

  return null;
}

export type SmartScheduleStatus =
  | { status: "empty" }
  | {
      status: "ongoing";
      item: WeeklyScheduleItem;
      minutesRemaining: number;
      progressPct: number;
    }
  | {
      status: "upcoming_today";
      item: WeeklyScheduleItem;
      minutesUntilStart: number;
    }
  | {
      status: "ended_tomorrow";
      item: WeeklyScheduleItem;
    }
  | {
      status: "ended_later";
      item: WeeklyScheduleItem;
      dayLabel: string;
    };

/**
 * تحديد حالة المحاضرة الحالية / القادمة من الجدول الأسبوعي حسب مجموعة الطالب
 */
export function findSmartWeeklyScheduleStatus(
  weeklySchedule: WeeklyScheduleItem[],
  studentGroup: StudentGroup,
  now = new Date()
): SmartScheduleStatus {
  const groupItems = weeklySchedule.filter((item) => {
    const grp = item.group_name || "all";
    return grp === "all" || grp === studentGroup;
  });

  if (groupItems.length === 0) {
    return { status: "empty" };
  }

  const today = now.getDay();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todayItems = groupItems
    .filter((item) => item.day_of_week === today)
    .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));

  for (const item of todayItems) {
    const startM = timeToMinutes(item.start_time);
    const endM = timeToMinutes(item.end_time);
    if (nowMinutes >= startM && nowMinutes < endM) {
      const totalDuration = Math.max(1, endM - startM);
      const elapsed = Math.max(0, nowMinutes - startM);
      const progressPct = Math.min(
        100,
        Math.max(0, Math.round((elapsed / totalDuration) * 100))
      );
      return {
        status: "ongoing",
        item,
        minutesRemaining: Math.max(1, endM - nowMinutes),
        progressPct,
      };
    }
  }

  for (const item of todayItems) {
    const startM = timeToMinutes(item.start_time);
    if (startM > nowMinutes) {
      return {
        status: "upcoming_today",
        item,
        minutesUntilStart: startM - nowMinutes,
      };
    }
  }

  const tomorrowDay = (today + 1) % 7;
  const tomorrowItems = groupItems
    .filter((item) => item.day_of_week === tomorrowDay)
    .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));

  if (tomorrowItems.length > 0) {
    return {
      status: "ended_tomorrow",
      item: tomorrowItems[0],
    };
  }

  for (let offset = 2; offset <= 7; offset++) {
    const targetDay = (today + offset) % 7;
    const nextItems = groupItems
      .filter((item) => item.day_of_week === targetDay)
      .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
    if (nextItems.length > 0) {
      return {
        status: "ended_later",
        item: nextItems[0],
        dayLabel: getDayLabel(targetDay),
      };
    }
  }

  return { status: "empty" };
}

export function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
