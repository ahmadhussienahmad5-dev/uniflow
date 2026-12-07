import type { Course, CourseGrade } from "@/types/uniflow";

export type GpaScale = "4.0" | "5.0";
export type LetterGrade = "A+" | "A" | "B+" | "B" | "C+" | "C" | "D+" | "D" | "F";

export interface GradeBand {
  letter: LetterGrade;
  minPercent: number;
  points4: number;
  points5: number;
  colorClass: string;
}

export const GRADE_BANDS: GradeBand[] = [
  {
    letter: "A+",
    minPercent: 95,
    points4: 4.0,
    points5: 5.0,
    colorClass: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  },
  {
    letter: "A",
    minPercent: 90,
    points4: 3.75,
    points5: 4.75,
    colorClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  {
    letter: "B+",
    minPercent: 85,
    points4: 3.5,
    points5: 4.5,
    colorClass: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#60A5FA] dark:border-[#3B82F6]/30",
  },
  {
    letter: "B",
    minPercent: 80,
    points4: 3.0,
    points5: 4.0,
    colorClass: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#60A5FA] dark:border-[#3B82F6]/30",
  },
  {
    letter: "C+",
    minPercent: 75,
    points4: 2.5,
    points5: 3.5,
    colorClass: "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] dark:border-[#F59E0B]/30",
  },
  {
    letter: "C",
    minPercent: 70,
    points4: 2.0,
    points5: 3.0,
    colorClass: "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] dark:border-[#F59E0B]/30",
  },
  {
    letter: "D+",
    minPercent: 65,
    points4: 1.5,
    points5: 2.5,
    colorClass: "bg-orange-500/15 text-orange-400 border-orange-500/30",
  },
  {
    letter: "D",
    minPercent: 60,
    points4: 1.0,
    points5: 2.0,
    colorClass: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  },
  {
    letter: "F",
    minPercent: 0,
    points4: 0.0,
    points5: 0.0,
    colorClass: "bg-red-500/15 text-red-500 border-red-500/30",
  },
];

export function createDefaultGradeForCourse(courseId: string): Omit<
  CourseGrade,
  "id" | "created_at" | "user_id"
> {
  return {
    course_id: courseId,
    coursework_max: 20,
    midterm_max: 20,
    lab_max: 10,
    final_max: 50,
    coursework_score: null,
    midterm_score: null,
    lab_score: null,
    final_score: null,
  };
}

export function getGradeBand(percent: number): GradeBand {
  for (const band of GRADE_BANDS) {
    if (percent >= band.minPercent) {
      return band;
    }
  }
  return GRADE_BANDS[GRADE_BANDS.length - 1];
}

export interface CourseGradeSummary {
  totalMax: number;
  preFinalEarned: number;
  totalEarned: number;
  percent: number;
  hasAnyScore: boolean;
  hasFinalScore: boolean;
  band: GradeBand;
  gpaPoints: number;
}

export function computeCourseGradeSummary(
  grade: Pick<
    CourseGrade,
    | "coursework_max"
    | "midterm_max"
    | "lab_max"
    | "final_max"
    | "coursework_score"
    | "midterm_score"
    | "lab_score"
    | "final_score"
  >,
  scale: GpaScale
): CourseGradeSummary {
  const totalMax =
    Math.max(0, Number(grade.coursework_max) || 0) +
    Math.max(0, Number(grade.midterm_max) || 0) +
    Math.max(0, Number(grade.lab_max) || 0) +
    Math.max(0, Number(grade.final_max) || 0);

  const preFinalEarned =
    (grade.coursework_score ?? 0) +
    (grade.midterm_score ?? 0) +
    (grade.lab_score ?? 0);

  const totalEarned = preFinalEarned + (grade.final_score ?? 0);
  const percent = totalMax > 0 ? Math.min(100, (totalEarned / totalMax) * 100) : 0;

  const hasAnyScore =
    grade.coursework_score !== null ||
    grade.midterm_score !== null ||
    grade.lab_score !== null ||
    grade.final_score !== null;

  const hasFinalScore = grade.final_score !== null;
  const band = getGradeBand(percent);
  const gpaPoints = scale === "5.0" ? band.points5 : band.points4;

  return {
    totalMax,
    preFinalEarned,
    totalEarned,
    percent,
    hasAnyScore,
    hasFinalScore,
    band,
    gpaPoints,
  };
}

export function computeSemesterAndCumulativeGpa(params: {
  courses: Course[];
  grades: CourseGrade[];
  scale: GpaScale;
  priorCredits: number;
  priorGpa: number;
}): {
  semesterGpa: number;
  semesterCredits: number;
  cumulativeGpa: number;
  totalCredits: number;
  gradedCoursesCount: number;
} {
  const { courses, grades, scale, priorCredits, priorGpa } = params;
  const gradeByCourse = new Map<string, CourseGrade>();
  grades.forEach((g) => gradeByCourse.set(g.course_id, g));

  let semesterPointsSum = 0;
  let semesterCredits = 0;
  let gradedCoursesCount = 0;

  for (const course of courses) {
    const grade = gradeByCourse.get(course.id);
    if (!grade) continue;
    const summary = computeCourseGradeSummary(grade, scale);
    if (!summary.hasAnyScore) continue;
    const credits = Math.max(0, Number(course.credit_hours) || 0);
    semesterPointsSum += summary.gpaPoints * credits;
    semesterCredits += credits;
    gradedCoursesCount += 1;
  }

  const semesterGpa =
    semesterCredits > 0 ? semesterPointsSum / semesterCredits : 0;

  const safePriorCredits = Math.max(0, Number(priorCredits) || 0);
  const maxScale = scale === "5.0" ? 5 : 4;
  const safePriorGpa = Math.min(maxScale, Math.max(0, Number(priorGpa) || 0));

  const totalCredits = semesterCredits + safePriorCredits;
  const cumulativeGpa =
    totalCredits > 0
      ? (semesterPointsSum + safePriorCredits * safePriorGpa) / totalCredits
      : 0;

  return {
    semesterGpa,
    semesterCredits,
    cumulativeGpa,
    totalCredits,
    gradedCoursesCount,
  };
}

export interface FinalSimulatorResult {
  targetLetter: LetterGrade;
  targetMinPercent: number;
  requiredTotalPoints: number;
  neededFinalScore: number;
  finalMax: number;
  neededFinalPercent: number;
  maxPossibleTotal: number;
  maxPossiblePercent: number;
  maxPossibleBand: GradeBand;
  status: "already_achieved" | "achievable" | "impossible";
}

export function simulateFinalExamTarget(
  grade: Pick<
    CourseGrade,
    | "coursework_max"
    | "midterm_max"
    | "lab_max"
    | "final_max"
    | "coursework_score"
    | "midterm_score"
    | "lab_score"
    | "final_score"
  >,
  targetLetter: LetterGrade,
  scale: GpaScale
): FinalSimulatorResult {
  const summary = computeCourseGradeSummary(grade, scale);
  const targetBand =
    GRADE_BANDS.find((b) => b.letter === targetLetter) ?? GRADE_BANDS[0];
  const finalMax = Math.max(0, Number(grade.final_max) || 0);

  const requiredTotalPoints = (targetBand.minPercent / 100) * summary.totalMax;
  const rawNeeded = requiredTotalPoints - summary.preFinalEarned;
  const neededFinalScore = Math.max(0, Math.round(rawNeeded * 100) / 100);
  const neededFinalPercent =
    finalMax > 0 ? Math.round((neededFinalScore / finalMax) * 1000) / 10 : 0;

  const maxPossibleTotal = summary.preFinalEarned + finalMax;
  const maxPossiblePercent =
    summary.totalMax > 0
      ? Math.min(100, (maxPossibleTotal / summary.totalMax) * 100)
      : 0;
  const maxPossibleBand = getGradeBand(maxPossiblePercent);

  let status: FinalSimulatorResult["status"] = "achievable";
  if (rawNeeded <= 0) {
    status = "already_achieved";
  } else if (rawNeeded > finalMax) {
    status = "impossible";
  }

  return {
    targetLetter,
    targetMinPercent: targetBand.minPercent,
    requiredTotalPoints: Math.round(requiredTotalPoints * 100) / 100,
    neededFinalScore,
    finalMax,
    neededFinalPercent,
    maxPossibleTotal: Math.round(maxPossibleTotal * 100) / 100,
    maxPossiblePercent: Math.round(maxPossiblePercent * 10) / 10,
    maxPossibleBand,
    status,
  };
}
