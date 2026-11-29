import { LECTURE_TYPE_LABELS, PRIORITY_LABELS } from "@/lib/utils";
import type { Assignment, Course, Lecture } from "@/types/uniflow";

const ICS_BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function foldIcsLine(line: string): string {
  const maxBytes = 74;
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= maxBytes) return line;

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      chunks.push(current);
      current = " " + ch;
      currentBytes = 1 + chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.join("\r\n");
}

function formatUtcIcsDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function formatLocalIcsDate(date: Date, timeStr: string): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const [hhRaw = "09", mmRaw = "00"] = timeStr.split(":");
  const hh = String(Number(hhRaw) || 0).padStart(2, "0");
  const mm = String(Number(mmRaw) || 0).padStart(2, "0");
  return `${y}${m}${d}T${hh}${mm}00`;
}

function getNextOccurrenceForDay(dayOfWeek: number, now = new Date()): Date {
  const result = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = (dayOfWeek - result.getDay() + 7) % 7;
  result.setDate(result.getDate() + diff);
  return result;
}

function buildCalendarDocument(calName: string, eventBlocks: string[]): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UniFlow//University Life Manager//AR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    ...eventBlocks,
    "END:VCALENDAR",
  ];
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

function downloadIcsFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * توليد وتحميل ملف .ics لجدول المحاضرات الأسبوعي المتكرر مع تذكير قبل 15 دقيقة
 */
export function generateLecturesIcs(
  lectures: Lecture[],
  courses: Course[],
  now = new Date()
): string {
  const courseMap = new Map<string, Course>();
  courses.forEach((c) => courseMap.set(c.id, c));
  const dtStamp = formatUtcIcsDate(now);

  const eventLines: string[] = [];

  for (const lec of lectures) {
    const course = courseMap.get(lec.course_id);
    const startDay = getNextOccurrenceForDay(lec.day_of_week, now);
    const dtStart = formatLocalIcsDate(startDay, lec.start_time);
    const dtEnd = formatLocalIcsDate(startDay, lec.end_time);
    const byDay = ICS_BYDAY[lec.day_of_week] ?? "SU";

    const typeLabel = LECTURE_TYPE_LABELS[lec.lecture_type] ?? "محاضرة";
    const summary = course
      ? `${course.code} - ${lec.title} (${typeLabel})`
      : `${lec.title} (${typeLabel})`;

    const descParts = [
      course ? `المادة: ${course.name} (${course.code})` : "",
      course?.instructor ? `المحاضر: ${course.instructor}` : "",
      `النوع: ${typeLabel}`,
    ].filter(Boolean);

    eventLines.push(
      "BEGIN:VEVENT",
      `UID:uniflow-lecture-${lec.id}@uniflow.app`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      ...(lec.location ? [`LOCATION:${escapeIcsText(lec.location)}`] : []),
      `DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(`تذكير: تبدأ ${summary} خلال 15 دقيقة`)}`,
      "TRIGGER:-PT15M",
      "END:VALARM",
      "END:VEVENT"
    );
  }

  return buildCalendarDocument("جدول محاضرات UniFlow", eventLines);
}

export function exportLecturesToIcs(
  lectures: Lecture[],
  courses: Course[]
): boolean {
  if (lectures.length === 0) return false;
  const content = generateLecturesIcs(lectures, courses);
  downloadIcsFile("جدول-المحاضرات-UniFlow.ics", content);
  return true;
}

/**
 * توليد وتحميل ملف .ics لمواعيد تسليم التكاليف غير المكتملة مع تذكيرين (24 ساعة و3 ساعات)
 */
export function generateAssignmentsIcs(
  assignments: Assignment[],
  courses: Course[],
  now = new Date()
): string {
  const courseMap = new Map<string, Course>();
  courses.forEach((c) => courseMap.set(c.id, c));
  const dtStamp = formatUtcIcsDate(now);

  const pending = assignments.filter((a) => a.status !== "completed");
  const eventLines: string[] = [];

  for (const item of pending) {
    const course = courseMap.get(item.course_id);
    const due = new Date(item.due_date);
    if (Number.isNaN(due.getTime())) continue;
    const dueEnd = new Date(due.getTime() + 30 * 60 * 1000);

    const summary = course
      ? `تسليم [${course.code}]: ${item.title}`
      : `تسليم: ${item.title}`;

    const descParts = [
      course ? `المادة: ${course.name} (${course.code})` : "",
      `الأولوية: ${PRIORITY_LABELS[item.priority]}`,
      item.description ? `التفاصيل: ${item.description}` : "",
    ].filter(Boolean);

    eventLines.push(
      "BEGIN:VEVENT",
      `UID:uniflow-assignment-${item.id}@uniflow.app`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcIcsDate(due)}`,
      `DTEND:${formatUtcIcsDate(dueEnd)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(`تذكير (قبل 24 ساعة): ${summary}`)}`,
      "TRIGGER:-PT24H",
      "END:VALARM",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(`تنبيه عاجل (قبل 3 ساعات): ${summary}`)}`,
      "TRIGGER:-PT3H",
      "END:VALARM",
      "END:VEVENT"
    );
  }

  return buildCalendarDocument("مواعيد تكاليف UniFlow", eventLines);
}

export function exportAssignmentsToIcs(
  assignments: Assignment[],
  courses: Course[]
): boolean {
  const uncompleted = assignments.filter((a) => a.status !== "completed");
  if (uncompleted.length === 0) return false;
  const content = generateAssignmentsIcs(uncompleted, courses);
  downloadIcsFile("مواعيد-التكاليف-UniFlow.ics", content);
  return true;
}
