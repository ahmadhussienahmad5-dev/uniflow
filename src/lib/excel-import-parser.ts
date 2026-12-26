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
  academic_id: string;
  full_name: string;
  level: string;
  theory_group: string;
  practical_group: string;
}

export interface ParsedCourseRow {
  code: string;
  name: string;
  course_type: string;
  level: string;
  is_remedial: boolean;
  absence_limit_percent: number;
}

export interface ParsedSectionRow {
  rowNumber: number;
  course_code: string;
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

export interface UnifiedExcelParseResult {
  studentsSheetName: string | null;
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

  // Handle scientific notation like 2.02530100072E+11
  if (/^\d+(?:\.\d+)?e[+-]?\d+$/i.test(str.replace(/\s+/g, ""))) {
    const num = Number(str.replace(/\s+/g, ""));
    if (Number.isFinite(num)) {
      str = Math.round(num).toFixed(0);
    }
  }

  // Strip trailing decimal zeros (e.g. "202530100072.0" or "202530100072.00")
  str = str.replace(/\.0+$/, "");

  // Remove spaces, commas, hyphens, and invisible characters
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
    /^(مجموعه|شعبه|قاعه|نظري)\s*1$/.test(norm) ||
    /^م\s*1$/.test(norm)
  ) {
    return "م1";
  }
  if (
    /^(م|g|t|ق)?2$/i.test(compact) ||
    /^(مجموعه|شعبه|قاعه|نظري)\s*2$/.test(norm) ||
    /^م\s*2$/.test(norm)
  ) {
    return "م2";
  }
  if (
    /^(م|g|t|ق)?3$/i.test(compact) ||
    /^(مجموعه|شعبه|قاعه|نظري)\s*3$/.test(norm) ||
    /^م\s*3$/.test(norm)
  ) {
    return "م3";
  }
  if (
    /^(م|g|t|ق)?4$/i.test(compact) ||
    /^(مجموعه|شعبه|قاعه|نظري)\s*4$/.test(norm) ||
    /^م\s*4$/.test(norm)
  ) {
    return "م4";
  }
  return trimmed;
}

export function normalizePracticalGroup(raw: string): string {
  const trimmed = normalizeDigits(cellToString(raw));
  if (!trimmed) return "";
  const cleaned = trimmed
    .replace(/مجموع[هة]|شعب[هة]|معمل|مختبر|عملي|group|lab|practical/gi, "")
    .replace(/[:\-_()]/g, "")
    .trim()
    .toUpperCase();

  if (cleaned === "A" || cleaned === "أ" || cleaned === "ا") return "A";
  if (cleaned === "B" || cleaned === "ب") return "B";
  if (cleaned === "C" || cleaned === "ج") return "C";
  if (cleaned === "D" || cleaned === "د") return "D";
  if (cleaned === "E" || cleaned === "ه" || cleaned === "هـ") return "E";
  return cleaned || trimmed;
}

function isTheoryGroupValue(raw: unknown): boolean {
  const norm = normalizeTheoryGroup(cellToString(raw));
  return /^م[1-4]$/.test(norm);
}

function isPracticalGroupValue(raw: unknown): boolean {
  const val = cellToString(raw);
  if (!val || val.length > 16) return false;
  const norm = normalizePracticalGroup(val);
  return /^[A-E]$/.test(norm);
}

function normalizeTargetGroup(raw: string, sectionType: SectionTypeValue): string {
  const trimmed = normalizeDigits(raw).trim();
  if (!trimmed) return "";
  const norm = normalizeHeader(trimmed);
  if (
    norm === "الكل" ||
    norm === "كل" ||
    norm === "جميع" ||
    norm === "الجميع" ||
    norm === "عام" ||
    norm === "all"
  ) {
    return "الكل";
  }

  const parts = trimmed
    .split(/[,،/+&]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length > 1) {
    return parts
      .map((part) =>
        sectionType === "theory"
          ? normalizeTheoryGroup(part)
          : normalizePracticalGroup(part)
      )
      .join(", ");
  }

  if (sectionType === "theory") {
    return normalizeTheoryGroup(trimmed);
  }
  if (sectionType === "practical" || sectionType === "tutorial") {
    if (/^م\s*\d+$/.test(trimmed)) {
      return normalizeTheoryGroup(trimmed);
    }
    return normalizePracticalGroup(trimmed);
  }
  return trimmed;
}

function parseSectionType(raw: string): SectionTypeValue {
  const norm = normalizeHeader(raw);
  if (!norm) return "theory";
  if (
    norm.includes("عملي") ||
    norm.includes("معمل") ||
    norm.includes("مختبر") ||
    norm.includes("practical") ||
    norm.includes("lab")
  ) {
    return "practical";
  }
  if (
    norm.includes("تمارين") ||
    norm.includes("تمرين") ||
    norm.includes("تطبيق") ||
    norm.includes("tutorial") ||
    norm.includes("exercise")
  ) {
    return "tutorial";
  }
  if (
    norm.includes("تكميلي") ||
    norm.includes("استدراكي") ||
    norm.includes("تقويه") ||
    norm.includes("remedial")
  ) {
    return "remedial";
  }
  if (norm.includes("نشاط") || norm.includes("activity")) {
    return "activity";
  }
  return "theory";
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

function deriveCourseCode(courseName: string, index: number): string {
  const norm = normalizeHeader(courseName);
  const knownMap: Array<[string, string]> = [
    ["تصميم الويب", "WEB101"],
    ["التصميم المنطقي", "DLD102"],
    ["برمجه الحاسوب", "CS102"],
    ["الاحصاء", "STAT201"],
    ["الرياضيات", "MATH102"],
    ["اساسيات تقنيه المعلومات", "IT101"],
    ["اللغه العربيه", "ARB102"],
    ["اللغه الانجليزيه", "ENG102"],
  ];

  for (const [needle, code] of knownMap) {
    if (norm.includes(needle)) return code;
  }

  const latinWords = courseName
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 6);
  if (latinWords.length >= 3) {
    return latinWords;
  }

  return `CRS-${String(index + 1).padStart(2, "0")}`;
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
    "النوع",
    "section type",
    "session type",
    "type",
  ],
  target_group: [
    "المجموعه",
    "الشعبه",
    "المجموعه المستهدفه",
    "المجموعات",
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

  // 1) Exact match first
  for (const [key, list] of Object.entries(aliases)) {
    for (const alias of list) {
      if (headerText === alias) return key;
    }
  }

  // 2) Substring match (longest aliases first to prevent short generic matches overriding specific ones)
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

function countAcademicIdsBelow(
  rows: unknown[][],
  headerRowIndex: number,
  colIndex: number
): number {
  let count = 0;
  const end = Math.min(rows.length, headerRowIndex + 30);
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

    // Ignore single-cell merged banner rows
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
        score += 100 + Math.min(validIdsBelow, 25);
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

/**
 * Fallback column detector when header names do not match known aliases:
 * - Academic ID column: values with 9–14 digits
 * - Theory group column: values matching م1 / م2 / م3 / م4
 * - Practical group column: values matching A / B / C / D / E
 * - Full name column: remaining column with highest count of multi-character text names
 */
function inferStudentColumnsFromValues(
  rows: unknown[][]
): {
  headerRowIndex: number;
  dataStartIndex: number;
  colMap: Record<string, number>;
} | null {
  if (rows.length === 0) return null;

  let maxCols = 0;
  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    if (Array.isArray(rows[r]) && rows[r].length > maxCols) {
      maxCols = rows[r].length;
    }
  }
  if (maxCols === 0) return null;

  const sampleRows = rows.slice(0, Math.min(rows.length, 80));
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
      // Likely full name: has Arabic or Latin letters, >= 6 chars, not purely numeric, not email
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

  // Locate first row containing a candidate academic ID in bestIdCol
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

export function doesStudentMatchSection(
  student: Pick<ParsedStudentRow, "theory_group" | "practical_group">,
  section: Pick<ParsedSectionRow, "section_type" | "target_group">
): boolean {
  const target = section.target_group.trim();
  if (!target || target === "الكل" || target.toLowerCase() === "all") {
    return true;
  }

  const tokens = target
    .split(/[,،/+&]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const studentTheory = normalizeTheoryGroup(student.theory_group);
  const studentPractical = normalizePracticalGroup(student.practical_group);

  for (const token of tokens) {
    const asTheory = normalizeTheoryGroup(token);
    const asPractical = normalizePracticalGroup(token);

    if (studentTheory && asTheory === studentTheory) return true;
    if (studentPractical && asPractical === studentPractical) return true;
    if (
      student.theory_group &&
      token.toLowerCase() === student.theory_group.trim().toLowerCase()
    ) {
      return true;
    }
    if (
      student.practical_group &&
      token.toLowerCase() === student.practical_group.trim().toLowerCase()
    ) {
      return true;
    }
  }

  return false;
}

function isStudentSheetName(sheetName: string): boolean {
  const norm = normalizeHeader(sheetName);
  return (
    norm.includes("طلاب") ||
    norm.includes("طلبه") ||
    norm.includes("دفعه") ||
    norm.includes("كشف") ||
    norm.includes("student") ||
    norm.includes("roster")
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

/**
 * Parses a unified university Excel workbook (students roster + schedule/courses)
 * using raw 2D arrays (`header: 1, defval: '', raw: false`), Arabic header normalization,
 * first-15-row header scanning, and value-based column detection fallback.
 */
export function parseUnifiedExcelBuffer(
  buffer: ArrayBuffer | Buffer
): UnifiedExcelParseResult {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheetNames = workbook.SheetNames ?? [];

  const errors: ImportRowError[] = [];
  const warnings: string[] = [];

  type StudentHeaderCandidate = {
    rowIndex: number;
    dataStartIndex: number;
    colMap: Record<string, number>;
    detectionMode: "headers" | "fallback_values";
    score: number;
  };

  let studentsSheetName: string | null = null;
  let scheduleSheetName: string | null = null;
  let studentHeaderInfo: StudentHeaderCandidate | null = null;
  let scheduleHeaderInfo: {
    rowIndex: number;
    colMap: Record<string, number>;
  } | null = null;

  const sheetRowsCache = new Map<string, unknown[][]>();

  for (const name of sheetNames) {
    const ws = workbook.Sheets[name];
    if (!ws) continue;

    // Raw 2D matrix with formatted strings (raw: false) so Excel numbers/formulas read cleanly
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: "",
      raw: false,
      blankrows: false,
    });
    sheetRowsCache.set(name, rows);

    const prefersStudentName = isStudentSheetName(name);
    const prefersScheduleName = isScheduleSheetName(name);

    // 1) Try header-based student sheet detection
    const sHeader = findStudentHeaderRow(rows);
    const sHeaderHasIds =
      sHeader && sHeader.colMap.academic_id !== undefined
        ? countAcademicIdsBelow(rows, sHeader.rowIndex, sHeader.colMap.academic_id)
        : 0;

    let candidateStudentInfo: StudentHeaderCandidate | null = null;
    if (
      sHeader &&
      sHeader.colMap.academic_id !== undefined &&
      sHeader.colMap.full_name !== undefined &&
      sHeaderHasIds > 0
    ) {
      candidateStudentInfo = {
        rowIndex: sHeader.rowIndex,
        dataStartIndex: sHeader.rowIndex + 1,
        colMap: sHeader.colMap,
        detectionMode: "headers",
        score: sHeader.score + (prefersStudentName ? 60 : 0),
      };
    } else {
      // 2) Fallback: infer student columns directly from cell values (9-14 digit IDs, م1/م2, A/B/C/D)
      const inferred = inferStudentColumnsFromValues(rows);
      if (inferred && (!prefersScheduleName || prefersStudentName)) {
        // Merge any known header columns (like level/full_name) if the row above data is a valid header
        const mergedColMap = { ...inferred.colMap };
        if (sHeader && sHeader.rowIndex === inferred.headerRowIndex) {
          for (const [k, v] of Object.entries(sHeader.colMap)) {
            if (mergedColMap[k] === undefined) {
              mergedColMap[k] = v;
            }
          }
        }
        candidateStudentInfo = {
          rowIndex: inferred.headerRowIndex,
          dataStartIndex: inferred.dataStartIndex,
          colMap: mergedColMap,
          detectionMode: "fallback_values",
          score: 90 + (prefersStudentName ? 60 : 0),
        };
      } else if (
        sHeader &&
        sHeader.colMap.academic_id !== undefined &&
        sHeader.colMap.full_name !== undefined
      ) {
        candidateStudentInfo = {
          rowIndex: sHeader.rowIndex,
          dataStartIndex: sHeader.rowIndex + 1,
          colMap: sHeader.colMap,
          detectionMode: "headers",
          score: sHeader.score + (prefersStudentName ? 40 : 0),
        };
      } else if (prefersStudentName && !studentsSheetName) {
        // Remember sheet by name so we can emit a helpful diagnostic warning if empty/unmatched
        studentsSheetName = name;
      }
    }

    if (
      candidateStudentInfo &&
      (!studentHeaderInfo || candidateStudentInfo.score > studentHeaderInfo.score)
    ) {
      studentsSheetName = name;
      studentHeaderInfo = candidateStudentInfo;
    }

    const cHeader = findScheduleHeaderRow(rows);
    if (cHeader && cHeader.colMap.name !== undefined) {
      if (
        name !== studentsSheetName &&
        (!scheduleSheetName || prefersScheduleName)
      ) {
        scheduleSheetName = name;
        scheduleHeaderInfo = cHeader;
      }
    }
  }

  // Ensure schedule sheet wasn't accidentally dropped if studentsSheetName was reassigned later
  if (!scheduleSheetName) {
    for (const name of sheetNames) {
      if (name === studentsSheetName) continue;
      const rows = sheetRowsCache.get(name) ?? [];
      const cHeader = findScheduleHeaderRow(rows);
      if (cHeader && cHeader.colMap.name !== undefined) {
        scheduleSheetName = name;
        scheduleHeaderInfo = cHeader;
        break;
      }
    }
  }

  const students: ParsedStudentRow[] = [];
  const seenAcademicIds = new Set<string>();
  let totalStudentRows = 0;

  let detectedStudentColumns: DetectedStudentColumnsInfo = {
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

  let rawStudentPreviewRows: string[][] = [];

  if (studentsSheetName) {
    const rows = sheetRowsCache.get(studentsSheetName) ?? [];
    rawStudentPreviewRows = rows
      .filter((r) => Array.isArray(r) && r.some((c) => cellToString(c) !== ""))
      .slice(0, 3)
      .map((r) => r.map((c) => cellToString(c)));

    if (studentHeaderInfo) {
      const { rowIndex, dataStartIndex, colMap, detectionMode } =
        studentHeaderInfo;
      const headerRow = rowIndex >= 0 ? rows[rowIndex] ?? [] : [];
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

      detectedStudentColumns = {
        headerRowNumber: rowIndex >= 0 ? rowIndex + 1 : null,
        detectionMode,
        rawHeaders,
        mappedColumns: {
          academic_id: headerLabel(colMap.academic_id),
          full_name: headerLabel(colMap.full_name),
          theory_group: headerLabel(colMap.theory_group),
          practical_group: headerLabel(colMap.practical_group),
          level: headerLabel(colMap.level),
        },
      };

      // If fallback detected only academic_id/groups without full_name, warn clearly
      if (colMap.full_name === undefined) {
        warnings.push(
          `تم التعرف على عمود الرقم الأكاديمي في ورقة «${studentsSheetName}» لكن لم يتم العثور على عمود «اسم الطالب».`
        );
      }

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

        // Skip totally blank rows or repeated sub-header rows inside the sheet
        if (!rawId && !rawName && !rawTheory && !rawPractical) continue;
        const normIdHeaderCheck = normalizeHeader(rawId);
        if (
          normIdHeaderCheck &&
          matchColumnAlias(normIdHeaderCheck, STUDENT_COLUMN_ALIASES) ===
            "academic_id"
        ) {
          continue;
        }

        // Skip summary/total rows at the bottom (e.g. "الإجمالي" with no academic ID)
        const normNameCheck = normalizeHeader(rawName);
        if (
          !rawId &&
          (normNameCheck.includes("الاجمالي") ||
            normNameCheck.includes("المجموع") ||
            normNameCheck.includes("total"))
        ) {
          continue;
        }

        totalStudentRows++;

        const excelRowNumber = r + 1;
        const academicId = cleanExcelAcademicId(rawId);

        if (!ACADEMIC_ID_REGEX.test(academicId)) {
          errors.push({
            sheetName: studentsSheetName,
            rowNumber: excelRowNumber,
            field: "academic_id",
            message:
              "الرقم الأكاديمي يجب أن يتكون من 12 رقماً بالضبط بعد إزالة المسافات والكسور.",
            rawValue: rawId || "(فارغ)",
          });
          continue;
        }

        if (seenAcademicIds.has(academicId)) {
          errors.push({
            sheetName: studentsSheetName,
            rowNumber: excelRowNumber,
            field: "academic_id",
            message: "رقم أكاديمي مكرر داخل ملف الإكسل.",
            rawValue: academicId,
          });
          continue;
        }

        if (rawName.length < 2) {
          errors.push({
            sheetName: studentsSheetName,
            rowNumber: excelRowNumber,
            field: "full_name",
            message: "اسم الطالب مفقود أو قصير جداً.",
            rawValue: rawName || "(فارغ)",
          });
          continue;
        }

        seenAcademicIds.add(academicId);
        students.push({
          rowNumber: excelRowNumber,
          academic_id: academicId,
          full_name: rawName.replace(/\s+/g, " ").trim(),
          level: rawLevel || "الأول",
          theory_group: normalizeTheoryGroup(rawTheory),
          practical_group: normalizePracticalGroup(rawPractical),
        });
      }

      if (students.length === 0) {
        const nonEmptyRowsCount = rows.filter(
          (row) => Array.isArray(row) && row.some((c) => cellToString(c) !== "")
        ).length;
        if (nonEmptyRowsCount > 0) {
          warnings.push(
            `ورقة الطلبة «${studentsSheetName}» تحتوي على ${nonEmptyRowsCount} صفاً غير فارغ، لكن تم استخراج 0 طالب صالح (صف العناوين المكتشف: ${detectedStudentColumns.headerRowNumber ?? "غير محدد"}، الأعمدة: ${rawHeaders.join(" | ") || "غير واضحة"}). تحقق من وجود أرقام أكاديمية من 12 رقماً.`
          );
        }
      }
    } else {
      const nonEmptyRowsCount = rows.filter(
        (row) => Array.isArray(row) && row.some((c) => cellToString(c) !== "")
      ).length;
      warnings.push(
        `تم اكتشاف ورقة «${studentsSheetName}» (${nonEmptyRowsCount} صفاً غير فارغ)، لكن لم يتم العثور على صف عناوين مطابق أو أرقام أكاديمية (9-14 رقماً). راجع المعاينة الخام للصفوف الأولى.`
      );
    }
  } else {
    warnings.push(
      "لم يتم العثور على ورقة كشف طلبة تحتوي على عمودي «الرقم الأكاديمي» و«الاسم» أو أرقام أكاديمية صالحة."
    );
  }

  const coursesMap = new Map<string, ParsedCourseRow>();
  const sections: ParsedSectionRow[] = [];

  if (scheduleSheetName && scheduleHeaderInfo) {
    const rows = sheetRowsCache.get(scheduleSheetName) ?? [];
    const { rowIndex, colMap } = scheduleHeaderInfo;

    for (let r = rowIndex + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;

      const rawName = cellToString(row[colMap.name]);
      const rawCode =
        colMap.code !== undefined ? cellToString(row[colMap.code]) : "";

      if (!rawName && !rawCode) continue;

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

      const courseCode = (
        rawCode || deriveCourseCode(rawName, coursesMap.size)
      )
        .trim()
        .toUpperCase();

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
      const sectionType = parseSectionType(rawSectionType);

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

      if (!coursesMap.has(courseCode)) {
        coursesMap.set(courseCode, {
          code: courseCode,
          name: rawName.replace(/\s+/g, " ").trim(),
          course_type: rawCourseType || "core",
          level: rawLevel || "الأول",
          is_remedial: isRemedial,
          absence_limit_percent: absenceLimit,
        });
      }

      const rawGroup =
        colMap.target_group !== undefined
          ? cellToString(row[colMap.target_group])
          : "";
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

      sections.push({
        rowNumber: excelRowNumber,
        course_code: courseCode,
        course_name: rawName.replace(/\s+/g, " ").trim(),
        section_type: sectionType,
        target_group: normalizeTargetGroup(rawGroup, sectionType),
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

  let estimatedEnrollments = 0;
  for (const student of students) {
    for (const sec of sections) {
      if (doesStudentMatchSection(student, sec)) {
        estimatedEnrollments++;
      }
    }
  }

  return {
    studentsSheetName,
    scheduleSheetName,
    sheetNames,
    detectedStudentColumns,
    quickPreviewStudents: students.slice(0, 3),
    rawStudentPreviewRows,
    students,
    courses: Array.from(coursesMap.values()),
    sections,
    errors,
    warnings,
    stats: {
      totalStudentRows,
      validStudents: students.length,
      validCourses: coursesMap.size,
      validSections: sections.length,
      estimatedEnrollments,
      theoryGroupCounts,
      practicalGroupCounts,
    },
  };
}
