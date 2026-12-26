import * as XLSX from "xlsx";
import {
  ACADEMIC_ID_REGEX,
  cleanAcademicId,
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

export interface UnifiedExcelParseResult {
  studentsSheetName: string | null;
  scheduleSheetName: string | null;
  sheetNames: string[];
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

function normalizeHeader(value: unknown): string {
  return normalizeDigits(String(value ?? ""))
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // Remove Arabic diacritics & tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    if (Number.isInteger(value)) {
      return value.toFixed(0);
    }
    return String(value);
  }
  return String(value).trim();
}

export function normalizeTheoryGroup(raw: string): string {
  const trimmed = normalizeDigits(raw).trim();
  if (!trimmed) return "";
  const compact = trimmed.replace(/\s+/g, "");
  if (/^(م|g|t)?1$/i.test(compact) || /مجموع[هة]?\s*1/.test(trimmed)) {
    return "م1";
  }
  if (/^(م|g|t)?2$/i.test(compact) || /مجموع[هة]?\s*2/.test(trimmed)) {
    return "م2";
  }
  if (/^(م|g|t)?3$/i.test(compact) || /مجموع[هة]?\s*3/.test(trimmed)) {
    return "م3";
  }
  if (/^(م|g|t)?4$/i.test(compact) || /مجموع[هة]?\s*4/.test(trimmed)) {
    return "م4";
  }
  return trimmed;
}

export function normalizePracticalGroup(raw: string): string {
  const trimmed = normalizeDigits(raw).trim();
  if (!trimmed) return "";
  const cleaned = trimmed
    .replace(/مجموع[هة]|شعب[هة]|معمل|group|lab/gi, "")
    .trim()
    .toUpperCase();

  if (cleaned === "A" || cleaned === "أ" || cleaned === "ا") return "A";
  if (cleaned === "B" || cleaned === "ب") return "B";
  if (cleaned === "C" || cleaned === "ج") return "C";
  if (cleaned === "D" || cleaned === "د") return "D";
  if (cleaned === "E" || cleaned === "ه" || cleaned === "هـ") return "E";
  return cleaned || trimmed;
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
    // Allow theory group labels like م1/م2 in tutorials too if explicitly written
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

  // Excel serial time fraction (0..1)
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

const STUDENT_COLUMN_ALIASES = {
  academic_id: [
    "الرقم الاكاديمي",
    "رقم اكاديمي",
    "الرقم الجامعي",
    "رقم الطالب",
    "academic id",
    "student id",
    "university id",
    "academic number",
    "id",
  ],
  full_name: [
    "الاسم",
    "اسم الطالب",
    "الاسم الكامل",
    "الاسم الرباعي",
    "الاسم الثلاثي",
    "الطالب",
    "full name",
    "student name",
    "name",
  ],
  theory_group: [
    "المجموعه النظريه",
    "مجموعه النظري",
    "المجموعه النظري",
    "النظري",
    "نظري",
    "شعبه النظري",
    "الشعبه النظريه",
    "theory group",
    "theory",
    "lecture group",
  ],
  practical_group: [
    "المجموعه العمليه",
    "مجموعه العملي",
    "المجموعه العملي",
    "العملي",
    "عملي",
    "مجموعه المعمل",
    "المعمل",
    "الشعبه العمليه",
    "practical group",
    "practical",
    "lab group",
    "lab",
  ],
  level: ["المستوي", "level", "السنه", "year"],
};

const SCHEDULE_COLUMN_ALIASES = {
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
  if (!headerText) return null;
  for (const [key, list] of Object.entries(aliases)) {
    for (const alias of list) {
      if (headerText === alias) return key;
    }
  }
  for (const [key, list] of Object.entries(aliases)) {
    for (const alias of list) {
      if (alias.length >= 3 && headerText.includes(alias)) return key;
    }
  }
  return null;
}

function findHeaderRow(
  rows: unknown[][],
  aliases: Record<string, string[]>
): { rowIndex: number; colMap: Record<string, number> } | null {
  let best: { rowIndex: number; colMap: Record<string, number>; score: number } | null =
    null;

  const scanLimit = Math.min(rows.length, 15);
  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const colMap: Record<string, number> = {};
    for (let c = 0; c < row.length; c++) {
      const normalized = normalizeHeader(row[c]);
      if (!normalized) continue;
      const matched = matchColumnAlias(normalized, aliases);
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

/**
 * Parses a unified university Excel workbook (students roster + schedule/courses)
 * with flexible Arabic/English sheet and header matching.
 */
export function parseUnifiedExcelBuffer(
  buffer: ArrayBuffer | Buffer
): UnifiedExcelParseResult {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheetNames = workbook.SheetNames ?? [];

  const errors: ImportRowError[] = [];
  const warnings: string[] = [];

  let studentsSheetName: string | null = null;
  let scheduleSheetName: string | null = null;
  let studentHeaderInfo: { rowIndex: number; colMap: Record<string, number> } | null =
    null;
  let scheduleHeaderInfo: { rowIndex: number; colMap: Record<string, number> } | null =
    null;
  const sheetRowsCache = new Map<string, unknown[][]>();

  for (const name of sheetNames) {
    const ws = workbook.Sheets[name];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: "",
      blankrows: false,
    });
    sheetRowsCache.set(name, rows);

    const normSheet = normalizeHeader(name);

    const sHeader = findHeaderRow(rows, STUDENT_COLUMN_ALIASES);
    if (
      sHeader &&
      sHeader.colMap.academic_id !== undefined &&
      sHeader.colMap.full_name !== undefined
    ) {
      const prefersStudent =
        normSheet.includes("طلاب") ||
        normSheet.includes("طلبه") ||
        normSheet.includes("كشف") ||
        normSheet.includes("student") ||
        normSheet.includes("roster");
      if (!studentsSheetName || prefersStudent) {
        studentsSheetName = name;
        studentHeaderInfo = sHeader;
      }
    }

    const cHeader = findHeaderRow(rows, SCHEDULE_COLUMN_ALIASES);
    if (cHeader && cHeader.colMap.name !== undefined) {
      // Avoid matching the exact same sheet as both students & schedule unless only 1 sheet exists
      const prefersSchedule =
        normSheet.includes("جدول") ||
        normSheet.includes("مقررات") ||
        normSheet.includes("مواد") ||
        normSheet.includes("شعب") ||
        normSheet.includes("schedule") ||
        normSheet.includes("course") ||
        normSheet.includes("timetable");
      if (
        name !== studentsSheetName &&
        (!scheduleSheetName || prefersSchedule)
      ) {
        scheduleSheetName = name;
        scheduleHeaderInfo = cHeader;
      }
    }
  }

  const students: ParsedStudentRow[] = [];
  const seenAcademicIds = new Set<string>();
  let totalStudentRows = 0;

  if (studentsSheetName && studentHeaderInfo) {
    const rows = sheetRowsCache.get(studentsSheetName) ?? [];
    const { rowIndex, colMap } = studentHeaderInfo;

    for (let r = rowIndex + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;

      const rawId = cellToString(row[colMap.academic_id]);
      const rawName = cellToString(row[colMap.full_name]);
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

      // Skip totally blank trailing rows
      if (!rawId && !rawName && !rawTheory && !rawPractical) continue;
      totalStudentRows++;

      const excelRowNumber = r + 1;
      const academicId = cleanAcademicId(rawId);

      if (!ACADEMIC_ID_REGEX.test(academicId)) {
        errors.push({
          sheetName: studentsSheetName,
          rowNumber: excelRowNumber,
          field: "academic_id",
          message: "الرقم الأكاديمي يجب أن يتكون من 12 رقماً بالضبط.",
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
  } else {
    warnings.push(
      "لم يتم العثور على ورقة كشف طلبة تحتوي على عمودي «الرقم الأكاديمي» و«الاسم»."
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
          ? Number(normalizeDigits(cellToString(row[colMap.absence_limit_percent])).replace("%", ""))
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
