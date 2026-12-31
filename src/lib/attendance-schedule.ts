import { normalizeDigits } from "@/lib/attendance-auth";

export const ADEN_TIMEZONE = "Asia/Aden";

export const DAY_NAMES_AR = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
] as const;

const WEEKDAY_SHORT_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export interface AdenNowParts {
  year: number;
  month: number;
  day: number;
  dateStr: string;
  dayOfWeek: number; // 0=Sunday .. 6=Saturday
  hour: number;
  minute: number;
  second: number;
  totalMinutes: number;
  timestampMs: number;
}

/**
 * Resolves exact wall-clock date/time components in Asia/Aden (UTC+3, no DST).
 */
export function getAdenNowParts(nowMs: number = Date.now()): AdenNowParts {
  const date = new Date(nowMs);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: ADEN_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map = new Map<string, string>();
  for (const p of parts) {
    map.set(p.type, p.value);
  }

  const year = Number(map.get("year") ?? "2026");
  const month = Number(map.get("month") ?? "1");
  const day = Number(map.get("day") ?? "1");
  const weekdayShort = map.get("weekday") ?? "Sun";
  const rawHour = Number(map.get("hour") ?? "0");
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.get("minute") ?? "0");
  const second = Number(map.get("second") ?? "0");

  const dateStr = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const dayOfWeek = WEEKDAY_SHORT_TO_INDEX[weekdayShort] ?? 0;

  return {
    year,
    month,
    day,
    dateStr,
    dayOfWeek,
    hour,
    minute,
    second,
    totalMinutes: hour * 60 + minute,
    timestampMs: nowMs,
  };
}

/**
 * Parses "HH:MM" or "HH:MM:SS" into total minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(
  timeStr: string | null | undefined
): number | null {
  if (!timeStr) return null;
  const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

/**
 * Converts a local Asia/Aden date + HH:MM(:SS) string to an exact UTC ISO string.
 */
export function adenWallClockToUtcIso(
  dateStr: string,
  timeStr: string
): string | null {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return null;
  const hh = String(Math.floor(mins / 60)).padStart(2, "0");
  const mm = String(mins % 60).padStart(2, "0");
  const dt = new Date(`${dateStr}T${hh}:${mm}:00+03:00`);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

export function formatTime12ArShort(
  timeStr: string | null | undefined
): string {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null) return "—";
  const hh24 = Math.floor(mins / 60);
  const mm = String(mins % 60).padStart(2, "0");
  const period = hh24 >= 12 ? "م" : "ص";
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  return `${hh12}:${mm} ${period}`;
}

export interface SectionWindowStatus {
  hasSchedule: boolean;
  isWithinLectureWindow: boolean; // start_time - 5 min <= now <= end_time on day_of_week
  isBeforeStartToday: boolean;
  isAfterEndToday: boolean;
  dayNameAr: string | null;
  timeRangeAr: string | null;
  nextLectureLabelAr: string;
  minutesUntilOpen: number | null;
}

/**
 * Evaluates whether attendance actions (open session / scan QR) are currently
 * unlocked for a section based strictly on Asia/Aden time:
 * Unlocked window: [start_time - 5 minutes, end_time] on the section's day_of_week.
 */
export function evaluateSectionWindow(
  section: {
    day_of_week: number | null;
    start_time: string | null;
    end_time: string | null;
  },
  nowMs: number = Date.now()
): SectionWindowStatus {
  const dayOfWeek =
    typeof section.day_of_week === "number" &&
    section.day_of_week >= 0 &&
    section.day_of_week <= 6
      ? section.day_of_week
      : null;
  const startMin = parseTimeToMinutes(section.start_time);
  const endMin = parseTimeToMinutes(section.end_time);

  if (dayOfWeek === null || startMin === null || endMin === null) {
    return {
      hasSchedule: false,
      isWithinLectureWindow: false,
      isBeforeStartToday: false,
      isAfterEndToday: false,
      dayNameAr: null,
      timeRangeAr: null,
      nextLectureLabelAr: "لم يُحدد موعد المحاضرة في الجدول بعد",
      minutesUntilOpen: null,
    };
  }

  const aden = getAdenNowParts(nowMs);
  const dayNameAr = DAY_NAMES_AR[dayOfWeek] ?? "";
  const startLabel = formatTime12ArShort(section.start_time);
  const endLabel = formatTime12ArShort(section.end_time);
  const timeRangeAr = `${startLabel} – ${endLabel}`;

  const windowStart = Math.max(0, startMin - 5);
  const isToday = aden.dayOfWeek === dayOfWeek;
  const isWithinLectureWindow =
    isToday && aden.totalMinutes >= windowStart && aden.totalMinutes <= endMin;
  const isBeforeStartToday = isToday && aden.totalMinutes < windowStart;
  const isAfterEndToday = isToday && aden.totalMinutes > endMin;

  let daysAhead = (dayOfWeek - aden.dayOfWeek + 7) % 7;
  if (daysAhead === 0 && isAfterEndToday) {
    daysAhead = 7;
  }

  const minutesUntilOpen = isWithinLectureWindow
    ? 0
    : daysAhead * 24 * 60 + (windowStart - aden.totalMinutes);

  let nextLectureLabelAr: string;
  if (isWithinLectureWindow) {
    nextLectureLabelAr = `المحاضرة جارية الآن (${timeRangeAr})`;
  } else if (daysAhead === 0) {
    nextLectureLabelAr = `اليوم ${dayNameAr} الساعة ${startLabel}`;
  } else if (daysAhead === 1) {
    nextLectureLabelAr = `غداً ${dayNameAr} الساعة ${startLabel}`;
  } else {
    nextLectureLabelAr = `يوم ${dayNameAr} الساعة ${startLabel}`;
  }

  return {
    hasSchedule: true,
    isWithinLectureWindow,
    isBeforeStartToday,
    isAfterEndToday,
    dayNameAr,
    timeRangeAr,
    nextLectureLabelAr,
    minutesUntilOpen,
  };
}

/**
 * Arabic-aware search normalizer: unifies hamzas (أ/إ/آ -> ا), ة -> ه, ى -> ي,
 * strips diacritics & converts Arabic-Indic digits.
 */
export function normalizeArabicSearch(raw: string): string {
  return normalizeDigits(raw ?? "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
