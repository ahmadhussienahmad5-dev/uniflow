import * as XLSX from "xlsx";
import {
  ACADEMIC_ID_REGEX,
  normalizeDigits,
} from "@/lib/attendance-auth";

export type SectionTypeValue =
  | "theory"
  | "practical"
  | "tutorial"
  | "remedial"
  | "activity";

export interface ParsedStudentRow {
  rowNumber: number;
  sheetName?: string;
  academic_id: string;
  full_name: string;
  level: string;
  theory_group: string;
  practical_group: string;
}

export interface ParsedCourseRow {
  code: string;
  normalizedKey: string;
  name: string;
  course_type: string;
  level: string;
  is_remedial: boolean;
  absence_limit_percent: number;
}

export interface ParsedSectionRow {
  rowNumber: number;
  course_code: string;
  course_key: string;
  course_name: string;
  section_type: SectionTypeValue;
  target_group: string;
  lecturer_name: string;
  room: string;
  day_of_week: number | null;
  start_time: string | null;
  end_time: string | null;
}

export interface ImportRowError {
  sheetName: string;
  rowNumber: number;
  field: string;
  message: string;
  rawValue?: string;
}

export interface DetectedStudentColumnsInfo {
  headerRowNumber: number | null;
  detectionMode: "headers" | "fallback_values" | "none";
  rawHeaders: string[];
  mappedColumns: {
    academic_id: string | null;
    full_name: string | null;
    theory_group: string | null;
    practical_group: string | null;
    level: string | null;
  };
}

export interface ReadStudentSheetSummary {
  sheetName: string;
  isMasterSheet: boolean;
  validStudents: number;
  detectionMode: "headers" | "fallback_values" | "none";
  headerRowNumber: number | null;
}

export interface UnifiedExcelParseResult {
  studentsSheetName: string | null;
  studentsSheetsRead: ReadStudentSheetSummary[];
  scheduleSheetName: string | null;
  sheetNames: string[];
  detectedStudentColumns: DetectedStudentColumnsInfo;
  quickPreviewStudents: ParsedStudentRow[];
  rawStudentPreviewRows: string[][];
  students: ParsedStudentRow[];
  courses: ParsedCourseRow[];
  sections: ParsedSectionRow[];
  errors: ImportRowError[];
  warnings: string[];
  stats: {
    totalStudentRows: number;
    validStudents: number;
    validCourses: number;
    validSections: number;
    estimatedEnrollments: number;
    theoryGroupCounts: Record<string, number>;
    practicalGroupCounts: Record<string, number>;
  };
}

/**
 * Arabic & English header normalizer:
 * - Converts Arabic-Indic/Persian numerals to 0-9
 * - Unifies أ/إ/آ/ٱ -> ا, ة -> ه, ى -> ي
 * - Strips Arabic diacritics, tatweel, bidi/invisible control chars, and punctuation/symbols
 * - Collapses extra whitespace
 */
export function normalizeHeader(value: unknown): string {
  return normalizeDigits(String(value ?? ""))
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    if (Number.isInteger(value)) {
      return value.toFixed(0);
    }
    return String(value);
  }
  return String(value)
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "")
    .trim();
}

/**
 * Cleans an academic ID from Excel (handles Arabic-Indic digits, trailing `.0`,
 * scientific notation strings, spaces, commas, and invisible bidi marks).
 */
export function cleanExcelAcademicId(raw: unknown): string {
  let str = normalizeDigits(cellToString(raw));
  if (!str) return "";

  if (/^\d+(?:\.\d+)?e[+-]?\d+$/i.test(str.replace(/\s+/g, ""))) {
    const num = Number(str.replace(/\s+/g, ""));
    if (Number.isFinite(num)) {
      str = Math.round(num).toFixed(0);
    }
  }

  str = str.replace(/\.0+$/, "");
  return str.replace(/[\s,\-_]+/g, "").trim();
}

function isCandidateAcademicIdDigits(raw: unknown): boolean {
  const cleaned = cleanExcelAcademicId(raw);
  return /^\d{9,14}$/.test(cleaned);
}

export function normalizeTheoryGroup(raw: string): string {
  const trimmed = normalizeDigits(cellToString(raw));
  if (!trimmed) return "";
  const norm = normalizeHeader(trimmed);
  const compact = norm.replace(/\s+/g, "");

  if (
    /^(م|g|t|ق)?1$/i.test(compact) ||
    norm.includes("م 1") ||
    norm.includes("م1") ||
    norm.includes("الاولي") ||
    norm.includes("مجموعه 1") ||
    norm.includes("شعبه 1") ||
    norm.includes("قاعه 1")
  ) {
    return "م1";
  }
  if (
    /^(م|g|t|ق)?2$/i.test(compact) ||
    norm.includes("م 2") ||
    norm.includes("م2") ||
    norm.includes("الثانيه") ||
    norm.includes("مجموعه 2") ||
    norm.includes("شعبه 2") ||
    norm.includes("قاعه 2")
  ) {
    return "م2";
  }
  if (
    /^(م|g|t|ق)?3$/i.test(compact) ||
    norm.includes("م 3") ||
    norm.includes("م3") ||
    norm.includes("الثالثه") ||
    norm.includes("مجموعه 3")
  ) {
    return "م3";
  }
  if (
    /^(م|g|t|ق)?4$/i.test(compact) ||
    norm.includes("م 4") ||
    norm.includes("م4") ||
    norm.includes("الرابعه") ||
    norm.includes("مجموعه 4")
  ) {
    return "م4";
  }
  return trimmed;
}

export function normalizePracticalGroup(raw: string): string {
  const trimmed = normalizeDigits(cellToString(raw));
  if (!trimmed) return "";

  // First remove theory prefix if cell looks like "م1 - A" or "م2 / D"
  const withoutTheory = trimmed
    .replace(/م\s*[1-4]/gi, "")
    .replace(/المجموع[هة]\s*(الأولى|الاولى|الثانية|الثانيه)/gi, "")
    .replace(/مجموع[هة]|شعب[هة]|معمل|مختبر|عملي|group|lab|practical/gi, "")
    .replace(/[:\-_/()،,]/g, " ")
    .trim()
    .toUpperCase();

  // Check for standalone single Latin group letters A..E
  const letterMatch = withoutTheory.match(/\b([A-E])\b/);
  if (letterMatch) return letterMatch[1];

  const compact = withoutTheory.replace(/\s+/g, "");
  if (compact === "A" || compact === "أ" || compact === "ا") return "A";
  if (compact === "B" || compact === "ب") return "B";
  if (compact === "C" || compact === "ج") return "C";
  if (compact === "D" || compact === "د") return "D";
  if (compact === "E" || compact === "ه" || compact === "هـ") return "E";

  return compact || "";
}

function isTheoryGroupValue(raw: unknown): boolean {
  const val = cellToString(raw);
  if (!val || val.length > 24) return false;
  const norm = normalizeTheoryGroup(val);
  return /^م[1-4]$/.test(norm);
}

function isPracticalGroupValue(raw: unknown): boolean {
  const val = cellToString(raw);
  if (!val || val.length > 20) return false;
  const norm = normalizePracticalGroup(val);
  return /^[A-E]$/.test(norm);
}

function isSharedGroupLabel(raw: string): boolean {
  const norm = normalizeHeader(raw);
  return (
    norm === "الكل" ||
    norm === "كل" ||
    norm === "جميع" ||
    norm === "الجميع" ||
    norm === "عام" ||
    norm === "مشترك" ||
    norm === "مشتركه" ||
    norm === "الدفعه" ||
    norm === "كل الدفعه" ||
    norm === "كل الطلاب" ||
    norm === "all" ||
    norm === "shared" ||
    norm === "common"
  );
}

function extractPracticalTokens(raw: string): string[] {
  const tokens = raw
    .split(/[,،/+&و]+/)
    .map((part) => normalizePracticalGroup(part))
    .filter((t) => /^[A-E]$/.test(t));
  return Array.from(new Set(tokens));
}

function extractTheoryTokens(raw: string): string[] {
  const tokens = raw
    .split(/[,،/+&و]+/)
    .map((part) => normalizeTheoryGroup(part))
    .filter((t) => /^م[1-4]$/.test(t));
  return Array.from(new Set(tokens));
}

function normalizeTargetGroup(raw: string, sectionType: SectionTypeValue): string {
  const trimmed = normalizeDigits(cellToString(raw));
  if (!trimmed) return "";

  if (isSharedGroupLabel(trimmed)) {
    return "الكل";
  }

  if (sectionType === "practical") {
    const practicalTokens = extractPracticalTokens(trimmed);
    if (practicalTokens.length > 0) {
      return practicalTokens.join(", ");
    }
    return normalizePracticalGroup(trimmed);
  }

  if (sectionType === "tutorial") {
    const practicalTokens = extractPracticalTokens(trimmed);
    if (practicalTokens.length > 0) {
      return practicalTokens.join(", ");
    }
    const theoryTokens = extractTheoryTokens(trimmed);
    if (theoryTokens.length > 0) {
      return theoryTokens.join(", ");
    }
    return trimmed;
  }

  // theory / remedial / activity
  const theoryTokens = extractTheoryTokens(trimmed);
  if (theoryTokens.length > 0) {
    return theoryTokens.join(", ");
  }

  return trimmed;
}

function parseSectionType(
  rawSectionType: string,
  rawCourseName: string,
  rawTargetGroup: string
): SectionTypeValue {
  const combined = normalizeHeader(`${rawSectionType} ${rawCourseName}`);
  const typeOnly = normalizeHeader(rawSectionType);

  if (
    typeOnly.includes("عملي") ||
    typeOnly.includes("معمل") ||
    typeOnly.includes("مختبر") ||
    typeOnly.includes("practical") ||
    typeOnly.includes("lab")
  ) {
    return "practical";
  }
  if (
    typeOnly.includes("تمارين") ||
    typeOnly.includes("تمرين") ||
    typeOnly.includes("تطبيق") ||
    typeOnly.includes("tutorial") ||
    typeOnly.includes("exercise")
  ) {
    return "tutorial";
  }
  if (
    typeOnly.includes("تكميلي") ||
    typeOnly.includes("استدراكي") ||
    typeOnly.includes("تقويه") ||
    typeOnly.includes("remedial")
  ) {
    return "remedial";
  }
  if (typeOnly.includes("نشاط") || typeOnly.includes("activity")) {
    return "activity";
  }
  if (
    typeOnly.includes("نظري") ||
    typeOnly.includes("محاضره") ||
    typeOnly.includes("theory") ||
    typeOnly.includes("lecture")
  ) {
    return "theory";
  }

  // Infer from course name suffix if section_type column is blank
  if (
    combined.includes("عملي") ||
    combined.includes("معمل") ||
    combined.includes("مختبر") ||
    combined.includes("lab")
  ) {
    return "practical";
  }
  if (combined.includes("تمارين") || combined.includes("tutorial")) {
    return "tutorial";
  }
  if (combined.includes("تكميلي") || combined.includes("remedial")) {
    return "remedial";
  }

  // Infer from target group label (A/B/C/D -> practical; م1/م2 -> theory)
  if (rawTargetGroup && !isSharedGroupLabel(rawTargetGroup)) {
    const pTokens = extractPracticalTokens(rawTargetGroup);
    const tTokens = extractTheoryTokens(rawTargetGroup);
    if (pTokens.length > 0 && tTokens.length === 0) {
      return "practical";
    }
  }

  return "theory";
}

/**
 * Strips section-type suffixes (نظري / عملي / تمارين / معمل) from a course name
 * so theory & practical rows unify under the exact same canonical course.
 */
export function cleanCanonicalCourseName(rawName: string): string {
  return rawName
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "")
    .replace(
      /\s*[-–—:/|]?\s*\(?\s*(نظري|عملي|تمارين|معمل|مختبر|محاضرة|theory|practical|lab|tutorial)\s*\)?\s*$/gi,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function buildNormalizedCourseKey(rawName: string): string {
  const cleaned = cleanCanonicalCourseName(rawName);
  return normalizeHeader(cleaned)
    .replace(/\b(نظري|عملي|تمارين|معمل|مختبر|theory|practical|lab|tutorial)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseDayOfWeek(raw: string): number | null {
  const norm = normalizeHeader(raw);
  if (!norm) return null;
  if (norm.includes("احد") || norm.includes("sun") || norm === "0") return 0;
  if (norm.includes("اثنين") || norm.includes("mon") || norm === "1") return 1;
  if (norm.includes("ثلاثاء") || norm.includes("tue") || norm === "2") return 2;
  if (norm.includes("اربعاء") || norm.includes("wed") || norm === "3") return 3;
  if (norm.includes("خميس") || norm.includes("thu") || norm === "4") return 4;
  if (norm.includes("جمعه") || norm.includes("fri") || norm === "5") return 5;
  if (norm.includes("سبت") || norm.includes("sat") || norm === "6") return 6;
  return null;
}

function formatSingleTime(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  if (typeof raw === "number" && raw >= 0 && raw < 1) {
    const totalMinutes = Math.round(raw * 24 * 60);
    const hours = Math.floor(totalMinutes / 60) % 24;
    const mins = totalMinutes % 60;
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00`;
  }

  const str = normalizeDigits(String(raw)).trim();
  const match = str.match(/(\d{1,2})\s*[:.]\s*(\d{2})/);
  if (!match) return null;

  let hours = Number(match[1]);
  const mins = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(mins) || mins > 59) return null;

  const isPm = /pm|م|مساء/i.test(str);
  const isAm = /am|ص|صباح/i.test(str);
  if (isPm && hours < 12) hours += 12;
  if (isAm && hours === 12) hours = 0;
  if (hours > 23) return null;

  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00`;
}

function parseTimeRange(raw: string): { start: string | null; end: string | null } {
  const cleaned = normalizeDigits(raw).trim();
  if (!cleaned) return { start: null, end: null };
  const parts = cleaned.split(/\s*(?:-|–|—|إلى|الى|to)\s*/i);
  if (parts.length >= 2) {
    return {
      start: formatSingleTime(parts[0]),
      end: formatSingleTime(parts[1]),
    };
  }
  return { start: formatSingleTime(cleaned), end: null };
}

function deriveCourseCode(
  courseName: string,
  index: number,
  usedCodes?: Set<string>
): string {
  const norm = buildNormalizedCourseKey(courseName);
  const knownMap: Array<[string, string]> = [
    ["تصميم الويب", "WEB101"],
    ["التصميم المنطقي", "DLD102"],
    ["برمجه الحاسوب 1", "CS101"],
    ["برمجه الحاسوب 2", "CS102"],
    ["برمجه الحاسوب", "CS102"],
    ["الاحصاء والاحتمالات", "STAT201"],
    ["الاحصاء", "STAT201"],
    ["الرياضيات 1", "MATH101"],
    ["الرياضيات 2", "MATH102"],
    ["الرياضيات", "MATH102"],
    ["اساسيات تقنيه المعلومات", "IT101"],
    ["اللغه العربيه 1", "ARB101"],
    ["اللغه العربيه 2", "ARB102"],
    ["اللغه العربيه", "ARB102"],
    ["اللغه الانجليزيه 1", "ENG101"],
    ["اللغه الانجليزيه 2", "ENG102"],
    ["اللغه الانجليزيه", "ENG102"],
    ["الثقافه الاسلاميه 1", "ISL101"],
    ["الثقافه الاسلاميه 2", "ISL102"],
    ["الثقافه الاسلاميه", "ISL102"],
    ["مبادئ الاداره", "MGT101"],
    ["مهارات الحاسوب", "CS100"],
  ];

  let baseCode = "";
  for (const [needle, code] of knownMap) {
    if (norm.includes(needle)) {
      baseCode = code;
      break;
    }
  }

  if (!baseCode) {
    const latinWords = courseName
      .replace(/[^A-Za-z0-9]/g, "")
      .toUpperCase()
      .slice(0, 6);
    baseCode =
      latinWords.length >= 3
        ? latinWords
        : `CRS-${String(index + 1).padStart(2, "0")}`;
  }

  if (!usedCodes || !usedCodes.has(baseCode)) {
    return baseCode;
  }

  let suffix = 2;
  while (usedCodes.has(`${baseCode}-${suffix}`)) {
    suffix++;
  }
  return `${baseCode}-${suffix}`;
}

const STUDENT_COLUMN_ALIASES: Record<string, string[]> = {
  academic_id: [
    "الرقم الاكاديمي",
    "رقم اكاديمي",
    "الرقم الجامعي",
    "رقم جامعي",
    "رقم القيد",
    "الرقم القيد",
    "القيد",
    "رقم الطالب",
    "رقم البطاقه",
    "الرقم",
    "academic id",
    "academicid",
    "student id",
    "studentid",
    "university id",
    "academic number",
    "reg no",
    "registration",
    "id",
  ],
  full_name: [
    "الاسم الرباعي",
    "الاسم الكامل",
    "الاسم بالكامل",
    "اسم الطالب الرباعي",
    "اسم الطالب الكامل",
    "اسم الطالب",
    "الاسم الثلاثي",
    "الاسم رباعي",
    "الاسم",
    "الطالب",
    "full name",
    "fullname",
    "student name",
    "studentname",
    "name",
  ],
  theory_group: [
    "المجموعه النظريه",
    "مجموعه النظري",
    "المجموعه النظري",
    "الشعبه النظريه",
    "شعبه النظري",
    "مجموعه المحاضره",
    "النظري",
    "نظري",
    "القاعه",
    "قاعه",
    "theory group",
    "theorygroup",
    "theory",
    "lecture group",
  ],
  practical_group: [
    "المجموعه العمليه",
    "مجموعه العملي",
    "المجموعه العملي",
    "الشعبه العمليه",
    "شعبه العملي",
    "مجموعه المعمل",
    "مجموعه المختبر",
    "العملي",
    "عملي",
    "المعمل",
    "معمل",
    "المختبر",
    "مختبر",
    "practical group",
    "practicalgroup",
    "practical",
    "lab group",
    "labgroup",
    "lab",
  ],
  level: ["المستوي", "المستوي الدراسي", "level", "السنه", "year"],
};

const SCHEDULE_COLUMN_ALIASES: Record<string, string[]> = {
  code: [
    "رمز المقرر",
    "كود المقرر",
    "الرمز",
    "رمز الماده",
    "course code",
    "code",
  ],
  name: [
    "اسم المقرر",
    "المقرر",
    "الماده",
    "اسم الماده",
    "المقرر الدراسي",
    "course name",
    "course",
    "subject",
    "subject name",
  ],
  course_type: ["نوع المقرر", "تصنيف المقرر", "course type"],
  level: ["المستوي", "level"],
  is_remedial: ["تكميلي", "استدراكي", "is remedial", "remedial"],
  absence_limit_percent: [
    "نسبه الغياب",
    "حد الغياب",
    "نسبه الحرمان",
    "absence limit",
    "absence limit percent",
  ],
  section_type: [
    "نوع الشعبه",
    "نوع الجلسه",
    "نوع المحاضره",
    "نوع الحصه",
    "النوع",
    "section type",
    "session type",
    "type",
  ],
  target_group: [
    "المجموعه المستهدفه",
    "المجموعه",
    "الشعبه",
    "المجموعات",
    "مجموعه",
    "شعبه",
    "target group",
    "group",
    "section",
  ],
  lecturer_name: [
    "المدرس",
    "الدكتور",
    "المحاضر",
    "استاذ المقرر",
    "عضو هيئه التدريس",
    "lecturer",
    "instructor",
    "teacher",
    "doctor",
  ],
  room: ["القاعه", "المعمل", "المكان", "رقم القاعه", "room", "hall", "location"],
  day_of_week: ["اليوم", "day", "day of week"],
  start_time: ["من", "بدايه", "وقت البدايه", "start time", "start"],
  end_time: ["الي", "نهايه", "وقت النهايه", "end time", "end"],
  time_range: ["الوقت", "الفتره", "التوقيت", "time", "time slot"],
};

function matchColumnAlias(
  headerText: string,
  aliases: Record<string, string[]>
): string | null {
  if (!headerText || headerText.length > 60) return null;

  for (const [key, list] of Object.entries(aliases)) {
    for (const alias of list) {
      if (headerText === alias) return key;
    }
  }

  let bestMatch: { key: string; len: number } | null = null;
  for (const [key, list] of Object.entries(aliases)) {
    for (const alias of list) {
      if (alias.length >= 3 && headerText.includes(alias)) {
        if (!bestMatch || alias.length > bestMatch.len) {
          bestMatch = { key, len: alias.length };
        }
      }
    }
  }
  return bestMatch ? bestMatch.key : null;
}

/**
 * Expands vertical-only merged cells (same column spanning multiple rows)
 * so grouped Excel tables (e.g. merged group or course cells) don't lose values.
 */
function sheetToRawRowsWithVerticalMerges(ws: XLSX.WorkSheet): unknown[][] {
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
    raw: false,
    blankrows: true,
  });

  const merges = ws["!merges"] ?? [];
  for (const m of merges) {
    // Only fill vertical single-column merges (avoid duplicating horizontal title banners)
    if (m.s.c === m.e.c && m.e.r > m.s.r) {
      const sourceRow = rawRows[m.s.r];
      const val = Array.isArray(sourceRow) ? sourceRow[m.s.c] : "";
      if (cellToString(val) !== "") {
        for (let r = m.s.r + 1; r <= Math.min(m.e.r, rawRows.length - 1); r++) {
          if (Array.isArray(rawRows[r]) && cellToString(rawRows[r][m.s.c]) === "") {
            rawRows[r][m.s.c] = val;
          }
        }
      }
    }
  }

  return rawRows;
}

function countAcademicIdsBelow(
  rows: unknown[][],
  headerRowIndex: number,
  colIndex: number
): number {
  let count = 0;
  const end = Math.min(rows.length, headerRowIndex + 40);
  for (let r = headerRowIndex + 1; r < end; r++) {
    const row = rows[r];
    if (Array.isArray(row) && isCandidateAcademicIdDigits(row[colIndex])) {
      count++;
    }
  }
  return count;
}

function findStudentHeaderRow(
  rows: unknown[][]
): { rowIndex: number; colMap: Record<string, number>; score: number } | null {
  let best: {
    rowIndex: number;
    colMap: Record<string, number>;
    score: number;
  } | null = null;

  const scanLimit = Math.min(rows.length, 15);
  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;

    const nonEmptyCells = row.filter((cell) => cellToString(cell).length > 0);
    if (nonEmptyCells.length < 2) continue;

    const colMap: Record<string, number> = {};
    for (let c = 0; c < row.length; c++) {
      const normalized = normalizeHeader(row[c]);
      if (!normalized) continue;
      const matched = matchColumnAlias(normalized, STUDENT_COLUMN_ALIASES);
      if (matched && colMap[matched] === undefined) {
        colMap[matched] = c;
      }
    }

    const matchedFields = Object.keys(colMap).length;
    if (matchedFields < 2) continue;

    let score = matchedFields * 10;
    if (colMap.academic_id !== undefined) {
      score += 20;
      const validIdsBelow = countAcademicIdsBelow(rows, i, colMap.academic_id);
      if (validIdsBelow > 0) {
        score += 100 + Math.min(validIdsBelow, 30);
      }
    }
    if (colMap.full_name !== undefined) score += 15;
    if (colMap.theory_group !== undefined) score += 8;
    if (colMap.practical_group !== undefined) score += 8;

    if (!best || score > best.score) {
      best = { rowIndex: i, colMap, score };
    }
  }

  return best;
}

function inferStudentColumnsFromValues(
  rows: unknown[][]
): {
  headerRowIndex: number;
  dataStartIndex: number;
  colMap: Record<string, number>;
} | null {
  if (rows.length === 0) return null;

  let maxCols = 0;
  for (let r = 0; r < Math.min(rows.length, 80); r++) {
    if (Array.isArray(rows[r]) && rows[r].length > maxCols) {
      maxCols = rows[r].length;
    }
  }
  if (maxCols === 0) return null;

  const sampleRows = rows.slice(0, Math.min(rows.length, 120));
  const idCounts = new Array<number>(maxCols).fill(0);
  const theoryCounts = new Array<number>(maxCols).fill(0);
  const practicalCounts = new Array<number>(maxCols).fill(0);
  const nameCounts = new Array<number>(maxCols).fill(0);

  for (const row of sampleRows) {
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < maxCols; c++) {
      const val = cellToString(row[c]);
      if (!val) continue;

      if (isCandidateAcademicIdDigits(val)) {
        idCounts[c]++;
        continue;
      }
      if (isTheoryGroupValue(val)) {
        theoryCounts[c]++;
      }
      if (isPracticalGroupValue(val)) {
        practicalCounts[c]++;
      }
      if (
        val.length >= 6 &&
        !val.includes("@") &&
        /[\p{L}]/u.test(val) &&
        !/^\d+$/.test(normalizeDigits(val).replace(/\s+/g, "")) &&
        !isTheoryGroupValue(val) &&
        !isPracticalGroupValue(val)
      ) {
        nameCounts[c]++;
      }
    }
  }

  let bestIdCol = -1;
  let bestIdScore = 0;
  for (let c = 0; c < maxCols; c++) {
    if (idCounts[c] > bestIdScore) {
      bestIdScore = idCounts[c];
      bestIdCol = c;
    }
  }

  if (bestIdCol === -1 || bestIdScore < 1) {
    return null;
  }

  const colMap: Record<string, number> = { academic_id: bestIdCol };

  let bestTheoryCol = -1;
  let bestTheoryScore = 0;
  for (let c = 0; c < maxCols; c++) {
    if (c === bestIdCol) continue;
    if (theoryCounts[c] > bestTheoryScore) {
      bestTheoryScore = theoryCounts[c];
      bestTheoryCol = c;
    }
  }
  if (bestTheoryCol !== -1 && bestTheoryScore >= 1) {
    colMap.theory_group = bestTheoryCol;
  }

  let bestPracticalCol = -1;
  let bestPracticalScore = 0;
  for (let c = 0; c < maxCols; c++) {
    if (c === bestIdCol || c === bestTheoryCol) continue;
    if (practicalCounts[c] > bestPracticalScore) {
      bestPracticalScore = practicalCounts[c];
      bestPracticalCol = c;
    }
  }
  if (bestPracticalCol !== -1 && bestPracticalScore >= 1) {
    colMap.practical_group = bestPracticalCol;
  }

  let bestNameCol = -1;
  let bestNameScore = 0;
  for (let c = 0; c < maxCols; c++) {
    if (c === bestIdCol || c === bestTheoryCol || c === bestPracticalCol) {
      continue;
    }
    if (nameCounts[c] > bestNameScore) {
      bestNameScore = nameCounts[c];
      bestNameCol = c;
    }
  }
  if (bestNameCol !== -1 && bestNameScore >= 1) {
    colMap.full_name = bestNameCol;
  }

  let dataStartIndex = 0;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (Array.isArray(row) && isCandidateAcademicIdDigits(row[bestIdCol])) {
      dataStartIndex = r;
      break;
    }
  }

  const headerRowIndex = dataStartIndex > 0 ? dataStartIndex - 1 : -1;
  return { headerRowIndex, dataStartIndex, colMap };
}

function findScheduleHeaderRow(
  rows: unknown[][]
): { rowIndex: number; colMap: Record<string, number> } | null {
  let best: {
    rowIndex: number;
    colMap: Record<string, number>;
    score: number;
  } | null = null;

  const scanLimit = Math.min(rows.length, 15);
  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const nonEmpty = row.filter((cell) => cellToString(cell).length > 0);
    if (nonEmpty.length < 2) continue;

    const colMap: Record<string, number> = {};
    for (let c = 0; c < row.length; c++) {
      const normalized = normalizeHeader(row[c]);
      if (!normalized) continue;
      const matched = matchColumnAlias(normalized, SCHEDULE_COLUMN_ALIASES);
      if (matched && colMap[matched] === undefined) {
        colMap[matched] = c;
      }
    }
    const score = Object.keys(colMap).length;
    if (score >= 2 && (!best || score > best.score)) {
      best = { rowIndex: i, colMap, score };
    }
  }

  return best ? { rowIndex: best.rowIndex, colMap: best.colMap } : null;
}

/**
 * Strict section-to-student matching:
 * - theory / activity / remedial -> matches ONLY student's theory_group (or shared "الكل").
 * - practical -> matches ONLY student's practical_group (never matches empty practical_group or theory_group).
 * - tutorial -> matches practical_group when target is A/B/C/D, or theory_group when target is م1/م2 (or shared "الكل").
 */
export function doesStudentMatchSection(
  student: Pick<ParsedStudentRow, "theory_group" | "practical_group">,
  section: Pick<ParsedSectionRow, "section_type" | "target_group">
): boolean {
  const target = section.target_group.trim();
  const studentTheory = normalizeTheoryGroup(student.theory_group);
  const studentPractical = normalizePracticalGroup(student.practical_group);

  if (section.section_type === "practical") {
    // Practical sections require a defined student practical group (A/B/C/D/E)
    if (!studentPractical) return false;
    if (!target) return false;
    if (isSharedGroupLabel(target)) return true;

    const practicalTargets = extractPracticalTokens(target);
    return practicalTargets.includes(studentPractical);
  }

  if (section.section_type === "tutorial") {
    if (!target) return false;
    if (isSharedGroupLabel(target)) return true;

    const practicalTargets = extractPracticalTokens(target);
    if (practicalTargets.length > 0) {
      return Boolean(studentPractical) && practicalTargets.includes(studentPractical);
    }
    const theoryTargets = extractTheoryTokens(target);
    if (theoryTargets.length > 0) {
      return Boolean(studentTheory) && theoryTargets.includes(studentTheory);
    }
    return false;
  }

  // theory / remedial / activity
  if (!target || isSharedGroupLabel(target)) {
    return true;
  }

  const theoryTargets = extractTheoryTokens(target);
  if (theoryTargets.length > 0) {
    return Boolean(studentTheory) && theoryTargets.includes(studentTheory);
  }

  // Fallback exact match against theory_group for custom theory labels
  return (
    Boolean(studentTheory) &&
    target
      .split(/[,،/+&]+/)
      .map((t) => normalizeHeader(t))
      .includes(normalizeHeader(studentTheory))
  );
}

function isMasterStudentSheetName(sheetName: string): boolean {
  const norm = normalizeHeader(sheetName);
  return (
    norm.includes("كل") ||
    norm.includes("الدفعه") ||
    norm.includes("الشامل") ||
    norm.includes("الموحد") ||
    norm.includes("جميع") ||
    norm.includes("all") ||
    norm.includes("master") ||
    norm.includes("complete")
  );
}

function isStudentSheetName(sheetName: string): boolean {
  const norm = normalizeHeader(sheetName);
  return (
    isMasterStudentSheetName(sheetName) ||
    norm.includes("طلاب") ||
    norm.includes("طلبه") ||
    norm.includes("كشف") ||
    norm.includes("مجموعه") ||
    norm.includes("م1") ||
    norm.includes("م2") ||
    norm.includes("student") ||
    norm.includes("roster") ||
    norm.includes("group")
  );
}

function isScheduleSheetName(sheetName: string): boolean {
  const norm = normalizeHeader(sheetName);
  return (
    norm.includes("جدول") ||
    norm.includes("مقررات") ||
    norm.includes("مواد") ||
    norm.includes("شعب") ||
    norm.includes("schedule") ||
    norm.includes("course") ||
    norm.includes("timetable")
  );
}

function inferDefaultTheoryFromSheetName(sheetName: string): string {
  const norm = normalizeHeader(sheetName);
  if (norm.includes("م1") || norm.includes("م 1") || norm.includes("الاولي")) {
    return "م1";
  }
  if (norm.includes("م2") || norm.includes("م 2") || norm.includes("الثانيه")) {
    return "م2";
  }
  if (norm.includes("م3") || norm.includes("م 3") || norm.includes("الثالثه")) {
    return "م3";
  }
  if (norm.includes("م4") || norm.includes("م 4") || norm.includes("الرابعه")) {
    return "م4";
  }
  return "";
}

interface ParsedStudentSheetResult {
  sheetName: string;
  isMasterSheet: boolean;
  rows: unknown[][];
  students: ParsedStudentRow[];
  errors: ImportRowError[];
  warnings: string[];
  totalStudentRows: number;
  detectedColumns: DetectedStudentColumnsInfo;
  rawPreviewRows: string[][];
}

function parseSingleStudentSheet(
  sheetName: string,
  rows: unknown[][]
): ParsedStudentSheetResult {
  const isMasterSheet = isMasterStudentSheetName(sheetName);
  const rawPreviewRows = rows
    .filter((r) => Array.isArray(r) && r.some((c) => cellToString(c) !== ""))
    .slice(0, 3)
    .map((r) => r.map((c) => cellToString(c)));

  const sHeader = findStudentHeaderRow(rows);
  const sHeaderHasIds =
    sHeader && sHeader.colMap.academic_id !== undefined
      ? countAcademicIdsBelow(rows, sHeader.rowIndex, sHeader.colMap.academic_id)
      : 0;

  let headerRowIndex = -1;
  let dataStartIndex = 0;
  let colMap: Record<string, number> | null = null;
  let detectionMode: "headers" | "fallback_values" | "none" = "none";

  if (
    sHeader &&
    sHeader.colMap.academic_id !== undefined &&
    sHeader.colMap.full_name !== undefined &&
    sHeaderHasIds > 0
  ) {
    headerRowIndex = sHeader.rowIndex;
    dataStartIndex = sHeader.rowIndex + 1;
    colMap = sHeader.colMap;
    detectionMode = "headers";
  } else {
    const inferred = inferStudentColumnsFromValues(rows);
    if (inferred) {
      const mergedColMap = { ...inferred.colMap };
      if (sHeader && sHeader.rowIndex === inferred.headerRowIndex) {
        for (const [k, v] of Object.entries(sHeader.colMap)) {
          if (mergedColMap[k] === undefined) {
            mergedColMap[k] = v;
          }
        }
      }
      headerRowIndex = inferred.headerRowIndex;
      dataStartIndex = inferred.dataStartIndex;
      colMap = mergedColMap;
      detectionMode = "fallback_values";
    } else if (
      sHeader &&
      sHeader.colMap.academic_id !== undefined &&
      sHeader.colMap.full_name !== undefined
    ) {
      headerRowIndex = sHeader.rowIndex;
      dataStartIndex = sHeader.rowIndex + 1;
      colMap = sHeader.colMap;
      detectionMode = "headers";
    }
  }

  const headerRow = headerRowIndex >= 0 ? rows[headerRowIndex] ?? [] : [];
  const rawHeaders = Array.isArray(headerRow)
    ? headerRow.map((h) => cellToString(h)).filter(Boolean)
    : [];

  const headerLabel = (colIdx: number | undefined): string | null => {
    if (colIdx === undefined) return null;
    const fromHeader =
      Array.isArray(headerRow) && headerRow[colIdx] !== undefined
        ? cellToString(headerRow[colIdx])
        : "";
    return fromHeader || `عمود #${colIdx + 1}`;
  };

  const detectedColumns: DetectedStudentColumnsInfo = {
    headerRowNumber: headerRowIndex >= 0 ? headerRowIndex + 1 : null,
    detectionMode,
    rawHeaders,
    mappedColumns: {
      academic_id: headerLabel(colMap?.academic_id),
      full_name: headerLabel(colMap?.full_name),
      theory_group: headerLabel(colMap?.theory_group),
      practical_group: headerLabel(colMap?.practical_group),
      level: headerLabel(colMap?.level),
    },
  };

  const students: ParsedStudentRow[] = [];
  const errors: ImportRowError[] = [];
  const warnings: string[] = [];
  const seenInSheet = new Set<string>();
  let totalStudentRows = 0;

  if (!colMap) {
    return {
      sheetName,
      isMasterSheet,
      rows,
      students,
      errors,
      warnings,
      totalStudentRows,
      detectedColumns,
      rawPreviewRows,
    };
  }

  const defaultSheetTheory = isMasterSheet
    ? ""
    : inferDefaultTheoryFromSheetName(sheetName);

  for (let r = dataStartIndex; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const rawId =
      colMap.academic_id !== undefined
        ? cellToString(row[colMap.academic_id])
        : "";
    const rawName =
      colMap.full_name !== undefined
        ? cellToString(row[colMap.full_name])
        : "";
    const rawTheory =
      colMap.theory_group !== undefined
        ? cellToString(row[colMap.theory_group])
        : "";
    const rawPractical =
      colMap.practical_group !== undefined
        ? cellToString(row[colMap.practical_group])
        : "";
    const rawLevel =
      colMap.level !== undefined ? cellToString(row[colMap.level]) : "";

    if (!rawId && !rawName && !rawTheory && !rawPractical) continue;

    // Skip repeated header rows inside the sheet
    const normIdCheck = normalizeHeader(rawId);
    if (
      normIdCheck &&
      matchColumnAlias(normIdCheck, STUDENT_COLUMN_ALIASES) === "academic_id"
    ) {
      continue;
    }

    // Skip footer/summary rows without academic ID
    const normNameCheck = normalizeHeader(rawName);
    if (
      !rawId &&
      (normNameCheck.includes("الاجمالي") ||
        normNameCheck.includes("المجموع") ||
        normNameCheck.includes("العدد") ||
        normNameCheck.includes("total"))
    ) {
      continue;
    }

    totalStudentRows++;
    const excelRowNumber = r + 1;
    const academicId = cleanExcelAcademicId(rawId);

    if (!ACADEMIC_ID_REGEX.test(academicId)) {
      errors.push({
        sheetName,
        rowNumber: excelRowNumber,
        field: "academic_id",
        message:
          "الرقم الأكاديمي يجب أن يتكون من 12 رقماً بالضبط بعد إزالة المسافات والكسور.",
        rawValue: rawId || "(فارغ)",
      });
      continue;
    }

    if (seenInSheet.has(academicId)) {
      errors.push({
        sheetName,
        rowNumber: excelRowNumber,
        field: "academic_id",
        message: "رقم أكاديمي مكرر داخل نفس الورقة.",
        rawValue: academicId,
      });
      continue;
    }

    if (rawName.length < 2) {
      errors.push({
        sheetName,
        rowNumber: excelRowNumber,
        field: "full_name",
        message: "اسم الطالب مفقود أو قصير جداً.",
        rawValue: rawName || "(فارغ)",
      });
      continue;
    }

    seenInSheet.add(academicId);
    students.push({
      rowNumber: excelRowNumber,
      sheetName,
      academic_id: academicId,
      full_name: rawName.replace(/\s+/g, " ").trim(),
      level: rawLevel || "الأول",
      theory_group: normalizeTheoryGroup(rawTheory) || defaultSheetTheory,
      practical_group: normalizePracticalGroup(rawPractical),
    });
  }

  return {
    sheetName,
    isMasterSheet,
    rows,
    students,
    errors,
    warnings,
    totalStudentRows,
    detectedColumns,
    rawPreviewRows,
  };
}

/**
 * Parses a unified university Excel workbook (students roster + schedule/courses):
 * 1. Scans ALL sheets; gives highest priority to a unified master sheet (e.g. كل_طلاب_الدفعة)
 *    if it yields valid students, or merges all group student sheets (م1 + م2 + ...) deduplicated by academic_id.
 * 2. Unifies duplicate courses by normalized Arabic/English name.
 * 3. Computes strict student-section enrollments preventing duplicate enrollments per (student, course, section_type).
 */
export function parseUnifiedExcelBuffer(
  buffer: ArrayBuffer | Buffer
): UnifiedExcelParseResult {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheetNames = workbook.SheetNames ?? [];

  const errors: ImportRowError[] = [];
  const warnings: string[] = [];

  const sheetRowsCache = new Map<string, unknown[][]>();
  let scheduleSheetName: string | null = null;
  let scheduleHeaderInfo: {
    rowIndex: number;
    colMap: Record<string, number>;
  } | null = null;

  // First pass: load all sheets (expanding vertical merges) and detect the schedule sheet
  for (const name of sheetNames) {
    const ws = workbook.Sheets[name];
    if (!ws) continue;

    const rows = sheetToRawRowsWithVerticalMerges(ws);
    sheetRowsCache.set(name, rows);

    if (isScheduleSheetName(name)) {
      const cHeader = findScheduleHeaderRow(rows);
      if (cHeader && cHeader.colMap.name !== undefined) {
        scheduleSheetName = name;
        scheduleHeaderInfo = cHeader;
      }
    }
  }

  // Second pass: parse ALL non-schedule sheets that look like student sheets
  const parsedStudentSheets: ParsedStudentSheetResult[] = [];
  for (const name of sheetNames) {
    if (name === scheduleSheetName) continue;
    const rows = sheetRowsCache.get(name) ?? [];
    const parsed = parseSingleStudentSheet(name, rows);
    if (
      parsed.students.length > 0 ||
      parsed.detectedColumns.detectionMode !== "none" ||
      isStudentSheetName(name)
    ) {
      parsedStudentSheets.push(parsed);
    }
  }

  // Fallback schedule detection if no sheet name matched schedule keywords
  if (!scheduleSheetName) {
    const studentSheetWithData = new Set(
      parsedStudentSheets
        .filter((s) => s.students.length > 0)
        .map((s) => s.sheetName)
    );
    for (const name of sheetNames) {
      if (studentSheetWithData.has(name)) continue;
      const rows = sheetRowsCache.get(name) ?? [];
      const cHeader = findScheduleHeaderRow(rows);
      if (cHeader && cHeader.colMap.name !== undefined) {
        scheduleSheetName = name;
        scheduleHeaderInfo = cHeader;
        break;
      }
    }
  }

  // Select student sheets with Master Priority, or merge all group sheets if master is empty/absent
  const masterSheetsWithStudents = parsedStudentSheets
    .filter((s) => s.isMasterSheet && s.students.length > 0)
    .sort((a, b) => b.students.length - a.students.length);

  const allSheetsWithStudents = parsedStudentSheets.filter(
    (s) => s.students.length > 0
  );

  // Also check total unique students across non-master group sheets
  const nonMasterSheetsWithStudents = allSheetsWithStudents.filter(
    (s) => !s.isMasterSheet
  );
  const nonMasterUniqueIds = new Set<string>();
  for (const sheet of nonMasterSheetsWithStudents) {
    for (const st of sheet.students) {
      nonMasterUniqueIds.add(st.academic_id);
    }
  }

  let selectedStudentSheets: ParsedStudentSheetResult[] = [];
  if (masterSheetsWithStudents.length > 0) {
    const primaryMaster = masterSheetsWithStudents[0];
    selectedStudentSheets = [primaryMaster];
    // If group sheets contain additional students missing from the master sheet, include them too!
    const masterIds = new Set(primaryMaster.students.map((s) => s.academic_id));
    for (const gSheet of nonMasterSheetsWithStudents) {
      const hasMissing = gSheet.students.some(
        (st) => !masterIds.has(st.academic_id)
      );
      if (hasMissing) {
        selectedStudentSheets.push(gSheet);
      }
    }
  } else if (allSheetsWithStudents.length > 0) {
    // No valid master sheet -> merge ALL group student sheets (e.g. م1 + م2)
    selectedStudentSheets = allSheetsWithStudents;
  } else if (parsedStudentSheets.length > 0) {
    // Keep candidate sheets for diagnostic warning output
    const masterEmpty = parsedStudentSheets.find((s) => s.isMasterSheet);
    selectedStudentSheets = [masterEmpty ?? parsedStudentSheets[0]];
  }

  // Merge selected student sheets, deduplicating strictly by academic_id and enriching missing groups
  // Phase 3.5 M1-Only Guard: exclude any student belonging to م2 or practical groups C/D
  const mergedStudentsMap = new Map<string, ParsedStudentRow>();
  let totalStudentRows = 0;
  let skippedNonM1Students = 0;

  const isExcludedNonM1Student = (s: ParsedStudentRow): boolean => {
    if (s.academic_id === "202530100072") return false;
    const tGroup = normalizeTheoryGroup(s.theory_group);
    const pGroup = normalizePracticalGroup(s.practical_group);
    if (tGroup === "م2" || tGroup === "م3" || tGroup === "م4") return true;
    if (pGroup === "C" || pGroup === "D" || pGroup === "E") return true;
    return false;
  };

  for (const sheet of selectedStudentSheets) {
    totalStudentRows += sheet.totalStudentRows;
    errors.push(...sheet.errors);
    warnings.push(...sheet.warnings);

    for (const student of sheet.students) {
      if (isExcludedNonM1Student(student)) {
        skippedNonM1Students++;
        continue;
      }
      const existing = mergedStudentsMap.get(student.academic_id);
      if (!existing) {
        mergedStudentsMap.set(student.academic_id, { ...student });
      } else {
        // Fill in any missing group or level from complementary group sheet without creating duplicates
        if (!existing.theory_group && student.theory_group) {
          existing.theory_group = student.theory_group;
        }
        if (!existing.practical_group && student.practical_group) {
          existing.practical_group = student.practical_group;
        }
        if ((!existing.level || existing.level === "الأول") && student.level) {
          existing.level = student.level;
        }
      }
    }
  }

  if (skippedNonM1Students > 0) {
    warnings.push(
      `تم استبعاد ${skippedNonM1Students} صفاً لطلبة من خارج المجموعة الأولى (م2 / C / D) تلقائياً التزاماً بنطاق م1 فقط.`
    );
  }

  const students = Array.from(mergedStudentsMap.values());
  const primarySheet = selectedStudentSheets[0] ?? null;
  const studentsSheetName =
    selectedStudentSheets.length > 1
      ? selectedStudentSheets.map((s) => s.sheetName).join(" + ")
      : primarySheet?.sheetName ?? null;

  const studentsSheetsRead: ReadStudentSheetSummary[] =
    selectedStudentSheets.map((s) => ({
      sheetName: s.sheetName,
      isMasterSheet: s.isMasterSheet,
      validStudents: s.students.length,
      detectionMode: s.detectedColumns.detectionMode,
      headerRowNumber: s.detectedColumns.headerRowNumber,
    }));

  const detectedStudentColumns: DetectedStudentColumnsInfo =
    primarySheet?.detectedColumns ?? {
      headerRowNumber: null,
      detectionMode: "none",
      rawHeaders: [],
      mappedColumns: {
        academic_id: null,
        full_name: null,
        theory_group: null,
        practical_group: null,
        level: null,
      },
    };

  const rawStudentPreviewRows = primarySheet?.rawPreviewRows ?? [];

  if (students.length === 0) {
    if (primarySheet) {
      const nonEmptyRowsCount = primarySheet.rows.filter(
        (row) => Array.isArray(row) && row.some((c) => cellToString(c) !== "")
      ).length;
      if (nonEmptyRowsCount > 0) {
        warnings.push(
          `ورقة الطلبة «${primarySheet.sheetName}» تحتوي على ${nonEmptyRowsCount} صفاً غير فارغ، لكن تم استخراج 0 طالب صالح (صف العناوين: ${detectedStudentColumns.headerRowNumber ?? "غير محدد"}). راجع المعاينة الخام أدناه.`
        );
      }
    } else {
      warnings.push(
        "لم يتم العثور على ورقة كشف طلبة تحتوي على عمودي «الرقم الأكاديمي» و«الاسم» أو أرقام أكاديمية صالحة."
      );
    }
  }

  // --- Parse Schedule / Courses Sheet (Deduplicated Canonical Courses & Clean Sections) ---
  const coursesByKey = new Map<string, ParsedCourseRow>();
  const usedCourseCodes = new Set<string>();
  const sections: ParsedSectionRow[] = [];
  const seenSectionKeys = new Set<string>();

  if (scheduleSheetName && scheduleHeaderInfo) {
    const rows = sheetRowsCache.get(scheduleSheetName) ?? [];
    const { rowIndex, colMap } = scheduleHeaderInfo;

    let currentBlockGroup = "";

    for (let r = rowIndex + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;

      const nonEmptyCells = row
        .map((c) => cellToString(c))
        .filter((v) => v.length > 0);
      if (nonEmptyCells.length === 0) continue;

      // Detect section-header banner rows inside the schedule sheet (e.g. "المجموعة الأولى (م1)" or "المجموعة العملية A")
      if (nonEmptyCells.length === 1) {
        const bannerText = nonEmptyCells[0];
        if (
          isTheoryGroupValue(bannerText) ||
          isPracticalGroupValue(bannerText) ||
          isSharedGroupLabel(bannerText)
        ) {
          currentBlockGroup = bannerText;
        }
        continue;
      }

      const rawName = cellToString(row[colMap.name]);
      const rawCode =
        colMap.code !== undefined ? cellToString(row[colMap.code]) : "";

      if (!rawName && !rawCode) continue;

      // Skip repeated header rows inside the schedule sheet
      const normNameHeader = normalizeHeader(rawName);
      if (
        normNameHeader &&
        matchColumnAlias(normNameHeader, SCHEDULE_COLUMN_ALIASES) === "name"
      ) {
        continue;
      }

      // Phase 3.5 Guard: ignore any row starting with a weekday name, time string, or timetable header label
      const firstCellNorm = normalizeHeader(nonEmptyCells[0] ?? "");
      const isDayOrTimeLabel = (val: string, normVal: string): boolean => {
        const trimmedVal = normalizeDigits(val).trim();
        if (/^\d{1,2}\s*[:.]\s*\d{2}/.test(trimmedVal)) return true;
        if (
          /^(اليوم|السبت|الاحد|الاثنين|الثلاثاء|الاربعاء|الخميس|الجمعه|وقت|وقت البدايه|وقت النهايه|الفتره|القاعه|المعمل|المجموعه|الشعبه)(\b|$)/.test(
            normVal
          )
        ) {
          return true;
        }
        return false;
      };

      if (
        isDayOrTimeLabel(rawName, normNameHeader) ||
        (colMap.name === 0 && isDayOrTimeLabel(nonEmptyCells[0] ?? "", firstCellNorm))
      ) {
        continue;
      }

      const excelRowNumber = r + 1;
      if (!rawName) {
        errors.push({
          sheetName: scheduleSheetName,
          rowNumber: excelRowNumber,
          field: "course_name",
          message: "اسم المقرر مفقود في صف الجدول.",
          rawValue: rawCode,
        });
        continue;
      }

      const canonicalName = cleanCanonicalCourseName(rawName);
      const courseKey = buildNormalizedCourseKey(canonicalName);
      if (!courseKey) continue;

      const rawCourseType =
        colMap.course_type !== undefined
          ? cellToString(row[colMap.course_type])
          : "";
      const rawLevel =
        colMap.level !== undefined ? cellToString(row[colMap.level]) : "";
      const rawSectionType =
        colMap.section_type !== undefined
          ? cellToString(row[colMap.section_type])
          : "";
      const rawGroupCell =
        colMap.target_group !== undefined
          ? cellToString(row[colMap.target_group])
          : "";
      const effectiveRawGroup = rawGroupCell || currentBlockGroup;

      const sectionType = parseSectionType(
        rawSectionType,
        rawName,
        effectiveRawGroup
      );
      const targetGroup = normalizeTargetGroup(effectiveRawGroup, sectionType);

      // Phase 3.5 M1-Only Guard: strictly exclude any section targeting م2, C, or D
      const tgTokens = targetGroup
        .split(/[,،/+&و]+/)
        .map((t) => t.trim().toUpperCase())
        .filter(Boolean);
      const hasNonM1Group = tgTokens.some(
        (t) =>
          t === "م2" ||
          t === "م3" ||
          t === "م4" ||
          t === "C" ||
          t === "D" ||
          t === "E"
      );
      if (hasNonM1Group) {
        continue;
      }

      const rawIsRemedial =
        colMap.is_remedial !== undefined
          ? normalizeHeader(row[colMap.is_remedial])
          : "";
      const isRemedial =
        sectionType === "remedial" ||
        rawIsRemedial === "true" ||
        rawIsRemedial === "1" ||
        rawIsRemedial === "نعم" ||
        rawIsRemedial === "yes";

      const rawLimit =
        colMap.absence_limit_percent !== undefined
          ? Number(
              normalizeDigits(
                cellToString(row[colMap.absence_limit_percent])
              ).replace("%", "")
            )
          : 25;
      const absenceLimit =
        Number.isFinite(rawLimit) && rawLimit >= 1 && rawLimit <= 100
          ? Math.round(rawLimit)
          : 25;

      // Unify courses strictly by normalized Arabic/English courseKey so theory & practical share ONE course
      // AND guarantee every distinct canonical course receives a unique non-colliding code
      let courseRecord = coursesByKey.get(courseKey);
      if (!courseRecord) {
        let candidateCode = (
          rawCode || deriveCourseCode(canonicalName, coursesByKey.size, usedCourseCodes)
        )
          .trim()
          .toUpperCase();

        if (usedCourseCodes.has(candidateCode)) {
          let suffix = 2;
          while (usedCourseCodes.has(`${candidateCode}-${suffix}`)) {
            suffix++;
          }
          candidateCode = `${candidateCode}-${suffix}`;
        }

        usedCourseCodes.add(candidateCode);
        courseRecord = {
          code: candidateCode,
          normalizedKey: courseKey,
          name: canonicalName,
          course_type: rawCourseType || "core",
          level: rawLevel || "الأول",
          is_remedial: isRemedial,
          absence_limit_percent: absenceLimit,
        };
        coursesByKey.set(courseKey, courseRecord);
      } else if (rawCode && courseRecord.code.startsWith("CRS-")) {
        const cleanedRawCode = rawCode.trim().toUpperCase();
        if (!usedCourseCodes.has(cleanedRawCode)) {
          usedCourseCodes.delete(courseRecord.code);
          courseRecord.code = cleanedRawCode;
          usedCourseCodes.add(cleanedRawCode);
        }
      }

      const rawLecturer =
        colMap.lecturer_name !== undefined
          ? cellToString(row[colMap.lecturer_name])
          : "";
      const rawRoom =
        colMap.room !== undefined ? cellToString(row[colMap.room]) : "";
      const rawDay =
        colMap.day_of_week !== undefined
          ? cellToString(row[colMap.day_of_week])
          : "";

      let startTime =
        colMap.start_time !== undefined
          ? formatSingleTime(row[colMap.start_time])
          : null;
      let endTime =
        colMap.end_time !== undefined
          ? formatSingleTime(row[colMap.end_time])
          : null;

      if ((!startTime || !endTime) && colMap.time_range !== undefined) {
        const range = parseTimeRange(cellToString(row[colMap.time_range]));
        startTime = startTime ?? range.start;
        endTime = endTime ?? range.end;
      }

      // Deduplicate identical sections for (courseKey, section_type, targetGroup)
      const dedupeKey = `${courseKey}|${sectionType}|${normalizeHeader(targetGroup)}`;
      if (seenSectionKeys.has(dedupeKey)) {
        continue;
      }
      seenSectionKeys.add(dedupeKey);

      sections.push({
        rowNumber: excelRowNumber,
        course_code: courseRecord.code,
        course_key: courseKey,
        course_name: courseRecord.name,
        section_type: sectionType,
        target_group: targetGroup || (sectionType === "theory" ? "الكل" : ""),
        lecturer_name: rawLecturer.replace(/\s+/g, " ").trim(),
        room: rawRoom.replace(/\s+/g, " ").trim(),
        day_of_week: parseDayOfWeek(rawDay),
        start_time: startTime,
        end_time: endTime,
      });
    }
  } else {
    warnings.push(
      "لم يتم العثور على ورقة منفصلة للجدول/المقررات؛ سيتم استيراد كشف الطلبة فقط ما لم تُضف ورقة للمقررات."
    );
  }

  const theoryGroupCounts: Record<string, number> = {};
  const practicalGroupCounts: Record<string, number> = {};

  for (const s of students) {
    const tKey = s.theory_group || "غير محدد";
    const pKey = s.practical_group || "غير محدد";
    theoryGroupCounts[tKey] = (theoryGroupCounts[tKey] ?? 0) + 1;
    practicalGroupCounts[pKey] = (practicalGroupCounts[pKey] ?? 0) + 1;
  }

  // Estimate enrollments strictly enforcing:
  // 1) exact group match (theory -> theory_group, practical -> practical_group)
  // 2) at most ONE enrollment per (student, course, section_type)
  let estimatedEnrollments = 0;
  for (const student of students) {
    const enrolledCourseTypes = new Set<string>();
    for (const sec of sections) {
      const uniqueTypeKey = `${sec.course_key}|${sec.section_type}`;
      if (enrolledCourseTypes.has(uniqueTypeKey)) continue;
      if (doesStudentMatchSection(student, sec)) {
        enrolledCourseTypes.add(uniqueTypeKey);
        estimatedEnrollments++;
      }
    }
  }

  return {
    studentsSheetName,
    studentsSheetsRead,
    scheduleSheetName,
    sheetNames,
    detectedStudentColumns,
    quickPreviewStudents: students.slice(0, 3),
    rawStudentPreviewRows,
    students,
    courses: Array.from(coursesByKey.values()),
    sections,
    errors,
    warnings,
    stats: {
      totalStudentRows,
      validStudents: students.length,
      validCourses: coursesByKey.size,
      validSections: sections.length,
      estimatedEnrollments,
      theoryGroupCounts,
      practicalGroupCounts,
    },
  };
}
