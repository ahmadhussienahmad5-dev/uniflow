"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  BarChart3,
  Calculator,
  CheckCircle2,
  Edit3,
  GraduationCap,
  SlidersHorizontal,
  TrendingUp,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import {
  computeCourseGradeSummary,
  computeSemesterAndCumulativeGpa,
  createDefaultGradeForCourse,
  type GpaScale,
} from "@/lib/grades";
import type { Course, CourseGrade } from "@/types/uniflow";

const WHAT_IF_TARGETS = [
  { label: "ناجح", percent: 50 },
  { label: "جيد", percent: 65 },
  { label: "جيد جداً", percent: 75 },
  { label: "ممتاز", percent: 85 },
] as const;

const GPA_PREFS_KEY = "uniflow_gpa_prefs_v1";

interface GpaPrefs {
  scale: GpaScale;
  priorCredits: number;
  priorGpa: number;
}

export default function GradesPage() {
  const { courses, courseGrades, upsertCourseGrade } = useUniFlow();

  const [prefs, setPrefs] = useState<GpaPrefs>({
    scale: "4.0",
    priorCredits: 0,
    priorGpa: 0,
  });

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(GPA_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GpaPrefs>;
        queueMicrotask(() => {
          setPrefs({
            scale: parsed.scale === "5.0" ? "5.0" : "4.0",
            priorCredits: Number(parsed.priorCredits) || 0,
            priorGpa: Number(parsed.priorGpa) || 0,
          });
        });
      }
    } catch {
      // تجاهل أخطاء التخزين المحلي
    }
  }, []);

  const updatePrefs = (patch: Partial<GpaPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(GPA_PREFS_KEY, JSON.stringify(next));
      } catch {
        // تجاهل
      }
      return next;
    });
  };

  const gradeByCourse = useMemo(() => {
    const map = new Map<string, CourseGrade>();
    courseGrades.forEach((g) => map.set(g.course_id, g));
    return map;
  }, [courseGrades]);

  const effectiveGrades = useMemo(() => {
    return courses.map((course) => {
      const existing = gradeByCourse.get(course.id);
      const base = existing ?? {
        ...createDefaultGradeForCourse(course.id),
        id: course.id,
        created_at: "",
      };
      const summary = computeCourseGradeSummary(base, prefs.scale);
      return {
        course,
        grade: base,
        hasSavedRow: Boolean(existing),
        summary,
      };
    });
  }, [courses, gradeByCourse, prefs.scale]);

  const gpaStats = useMemo(
    () =>
      computeSemesterAndCumulativeGpa({
        courses,
        grades: courseGrades,
        scale: prefs.scale,
        priorCredits: prefs.priorCredits,
        priorGpa: prefs.priorGpa,
      }),
    [courseGrades, courses, prefs.priorCredits, prefs.priorGpa, prefs.scale]
  );

  // محاكي الدرجات «كم أحتاج؟»
  const [simCourseId, setSimCourseId] = useState<string>("custom");
  const [whatIfCoursework, setWhatIfCoursework] = useState<string>("18");
  const [whatIfMidterm, setWhatIfMidterm] = useState<string>("15");
  const [whatIfFinalMax, setWhatIfFinalMax] = useState<string>("50");
  const [whatIfTotalMax, setWhatIfTotalMax] = useState<string>("100");
  const [whatIfTargetPercent, setWhatIfTargetPercent] = useState<number>(85);

  const handleSelectSimCourse = (selectedId: string) => {
    setSimCourseId(selectedId);
    if (selectedId === "custom") return;
    const found = effectiveGrades.find((e) => e.course.id === selectedId);
    if (!found) return;
    const cwAndLab =
      (found.grade.coursework_score ?? 0) + (found.grade.lab_score ?? 0);
    setWhatIfCoursework(String(cwAndLab));
    setWhatIfMidterm(String(found.grade.midterm_score ?? 0));
    setWhatIfFinalMax(String(found.grade.final_max || 50));
    setWhatIfTotalMax(String(found.summary.totalMax || 100));
  };

  const whatIfResult = useMemo(() => {
    const cw = Math.max(0, Number(whatIfCoursework) || 0);
    const mid = Math.max(0, Number(whatIfMidterm) || 0);
    const finalMax = Math.max(1, Number(whatIfFinalMax) || 50);
    const totalMax = Math.max(finalMax, Number(whatIfTotalMax) || 100);
    const currentEarned = cw + mid;
    const requiredTotal = (whatIfTargetPercent / 100) * totalMax;
    const rawNeeded = requiredTotal - currentEarned;
    const neededFinal = Math.max(0, Math.round(rawNeeded * 100) / 100);
    const neededPercentOfFinal = Math.round((neededFinal / finalMax) * 1000) / 10;
    const maxPossibleTotal = currentEarned + finalMax;
    const maxPossiblePercent =
      Math.round(Math.min(100, (maxPossibleTotal / totalMax) * 100) * 10) / 10;

    const status: "already_achieved" | "achievable" | "impossible" =
      rawNeeded <= 0
        ? "already_achieved"
        : rawNeeded <= finalMax
          ? "achievable"
          : "impossible";

    return {
      currentEarned: Math.round(currentEarned * 100) / 100,
      finalMax,
      totalMax,
      requiredTotal: Math.round(requiredTotal * 100) / 100,
      neededFinal,
      neededPercentOfFinal,
      maxPossibleTotal: Math.round(maxPossibleTotal * 100) / 100,
      maxPossiblePercent,
      status,
    };
  }, [
    whatIfCoursework,
    whatIfFinalMax,
    whatIfMidterm,
    whatIfTargetPercent,
    whatIfTotalMax,
  ]);

  // نافذة تعديل توزيع ودرجات المادة
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [cwMax, setCwMax] = useState(20);
  const [midMax, setMidMax] = useState(20);
  const [labMax, setLabMax] = useState(10);
  const [finMax, setFinMax] = useState(50);
  const [cwScore, setCwScore] = useState("");
  const [midScore, setMidScore] = useState("");
  const [labScore, setLabScore] = useState("");
  const [finScore, setFinScore] = useState("");
  const [saving, setSaving] = useState(false);

  const openGradeModal = (course: Course) => {
    const current =
      gradeByCourse.get(course.id) ?? createDefaultGradeForCourse(course.id);
    setEditingCourse(course);
    setCwMax(current.coursework_max);
    setMidMax(current.midterm_max);
    setLabMax(current.lab_max);
    setFinMax(current.final_max);
    setCwScore(current.coursework_score !== null ? String(current.coursework_score) : "");
    setMidScore(current.midterm_score !== null ? String(current.midterm_score) : "");
    setLabScore(current.lab_score !== null ? String(current.lab_score) : "");
    setFinScore(current.final_score !== null ? String(current.final_score) : "");
  };

  const parseNullableScore = (raw: string, max: number): number | null => {
    if (raw.trim() === "") return null;
    const val = Number(raw);
    if (Number.isNaN(val)) return null;
    return Math.min(max, Math.max(0, val));
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourse) return;
    setSaving(true);
    try {
      const safeCwMax = Math.max(0, Number(cwMax) || 0);
      const safeMidMax = Math.max(0, Number(midMax) || 0);
      const safeLabMax = Math.max(0, Number(labMax) || 0);
      const safeFinMax = Math.max(0, Number(finMax) || 0);

      await upsertCourseGrade({
        course_id: editingCourse.id,
        coursework_max: safeCwMax,
        midterm_max: safeMidMax,
        lab_max: safeLabMax,
        final_max: safeFinMax,
        coursework_score: parseNullableScore(cwScore, safeCwMax),
        midterm_score: parseNullableScore(midScore, safeMidMax),
        lab_score: parseNullableScore(labScore, safeLabMax),
        final_score: parseNullableScore(finScore, safeFinMax),
      });
      setEditingCourse(null);
    } finally {
      setSaving(false);
    }
  };

  const modalMaxSum =
    (Number(cwMax) || 0) +
    (Number(midMax) || 0) +
    (Number(labMax) || 0) +
    (Number(finMax) || 0);

  return (
    <div className="space-y-6">
      {/* الترويسة ومقياس المعدل */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">الدرجات والمعدل</h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            تتبع توزيع درجات كل مادة، المعدل الفصلي والتراكمي، ومحاكاة درجة الامتحان النهائي.
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] self-start sm:self-center">
          <button
            type="button"
            onClick={() => updatePrefs({ scale: "4.0" })}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              prefs.scale === "4.0"
                ? "bg-indigo-600 text-white"
                : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
            }`}
          >
            مقياس 4.0
          </button>
          <button
            type="button"
            onClick={() => updatePrefs({ scale: "5.0" })}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              prefs.scale === "5.0"
                ? "bg-indigo-600 text-white"
                : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
            }`}
          >
            مقياس 5.0
          </button>
        </div>
      </div>

      {/* بطاقات المعدل الفصلي والتراكمي */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>المعدل الفصلي</span>
            <GraduationCap className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-indigo-500 tabular-nums">
              {gpaStats.semesterGpa.toFixed(2)}
            </span>
            <span className="text-xs text-zinc-500">/ {prefs.scale}</span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            محسوب على {gpaStats.gradedCoursesCount} مادة ({gpaStats.semesterCredits} ساعة معتمدة)
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>المعدل التراكمي</span>
            <Award className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-emerald-500 tabular-nums">
              {gpaStats.cumulativeGpa.toFixed(2)}
            </span>
            <span className="text-xs text-zinc-500">/ {prefs.scale}</span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            إجمالي الساعات المحتسبة: {gpaStats.totalCredits} ساعة
          </p>
        </div>

        {/* إعداد الساعات والمعدل التراكمي السابق */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>السجل السابق للتراكمي (اختياري)</span>
            <SlidersHorizontal className="w-4 h-4 text-amber-400" />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                الساعات السابقة
              </label>
              <input
                type="number"
                min={0}
                max={300}
                value={prefs.priorCredits}
                onChange={(e) =>
                  updatePrefs({ priorCredits: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs font-bold outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                المعدل السابق
              </label>
              <input
                type="number"
                min={0}
                max={prefs.scale === "5.0" ? 5 : 4}
                step="0.01"
                value={prefs.priorGpa}
                onChange={(e) =>
                  updatePrefs({ priorGpa: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs font-bold outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* القسم الرئيسي: بطاقات درجات المواد + محاكي النهائي والرسم البياني */}
      {courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 p-12 text-center space-y-2">
          <Award className="w-10 h-10 text-zinc-400 mx-auto" />
          <p className="text-sm font-semibold">لا توجد مواد مسجلة بعد</p>
          <p className="text-xs text-zinc-500">
            أضف موادك من صفحة «المواد الدراسية» لتسجيل الدرجات وحساب المعدل.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* قائمة درجات المواد */}
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">توزيع ودرجات المواد</h2>
              <span className="text-xs text-zinc-500">
                اضغط على «إدخال / تعديل» لضبط التوزيع والدرجات
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {effectiveGrades.map(({ course, grade, summary }) => (
                <div
                  key={course.id}
                  className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-2.5 h-10 rounded-full shrink-0"
                        style={{ backgroundColor: course.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                            style={{
                              backgroundColor: `${course.color}20`,
                              color: course.color,
                            }}
                          >
                            {course.code}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {course.credit_hours} ساعات
                          </span>
                        </div>
                        <h3 className="text-sm sm:text-base font-bold truncate mt-0.5">
                          {course.name}
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-start sm:text-end">
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-extrabold tabular-nums">
                            {summary.totalEarned.toFixed(1)}
                            <span className="text-xs font-normal text-zinc-500">
                              /{summary.totalMax}
                            </span>
                          </span>
                          <span
                            className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${
                              summary.hasAnyScore
                                ? summary.band.colorClass
                                : "border-zinc-200 dark:border-zinc-700 text-zinc-500"
                            }`}
                          >
                            {summary.hasAnyScore ? summary.band.letter : "—"}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500">
                          {summary.hasAnyScore
                            ? `${summary.percent.toFixed(1)}% • ${summary.gpaPoints.toFixed(2)} نقطة`
                            : "لم تُسجل درجات بعد"}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openGradeModal(course)}
                        className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:border-indigo-500/50 hover:bg-indigo-500/10 text-xs font-bold flex items-center gap-1.5 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
                        <span>إدخال / تعديل</span>
                      </button>
                    </div>
                  </div>

                  {/* تفصيل المكونات الأربعة */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800">
                      <span className="text-[11px] text-zinc-500 block">أعمال السنة</span>
                      <span className="font-bold tabular-nums">
                        {grade.coursework_score ?? "—"} / {grade.coursework_max}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800">
                      <span className="text-[11px] text-zinc-500 block">الاختبار النصفي</span>
                      <span className="font-bold tabular-nums">
                        {grade.midterm_score ?? "—"} / {grade.midterm_max}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800">
                      <span className="text-[11px] text-zinc-500 block">العملي</span>
                      <span className="font-bold tabular-nums">
                        {grade.lab_score ?? "—"} / {grade.lab_max}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800">
                      <span className="text-[11px] text-zinc-500 block">الاختبار النهائي</span>
                      <span className="font-bold tabular-nums">
                        {grade.final_score ?? "—"} / {grade.final_max}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* العمود الأيسر: محاكي الدرجات «كم أحتاج؟» + الرسم البياني للأداء */}
          <div className="space-y-4">
            {/* محاكي الدرجات «كم أحتاج؟» */}
            <div className="rounded-2xl border glass-card p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl gradient-accent-bg text-white flex items-center justify-center shadow-sm">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold">محاكي الدرجات «كم أحتاج؟»</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    أدخل درجاتك الحالية وحدد التقدير المستهدف لمعرفة المطلوب في النهائي
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1 text-slate-600 dark:text-slate-300">
                  استيراد سريع من مادة (اختياري)
                </label>
                <select
                  value={simCourseId}
                  onChange={(e) => handleSelectSimCourse(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900 text-xs outline-none focus:border-indigo-500"
                >
                  <option value="custom">إدخال يدوي مخصص</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-slate-500">
                    أعمال السنة
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    dir="ltr"
                    value={whatIfCoursework}
                    onChange={(e) => {
                      setSimCourseId("custom");
                      setWhatIfCoursework(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900 text-xs font-bold outline-none focus:border-indigo-500 text-left"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-slate-500">
                    النصفي
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    dir="ltr"
                    value={whatIfMidterm}
                    onChange={(e) => {
                      setSimCourseId("custom");
                      setWhatIfMidterm(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900 text-xs font-bold outline-none focus:border-indigo-500 text-left"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-slate-500">
                    درجة النهائي الكلية
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    dir="ltr"
                    value={whatIfFinalMax}
                    onChange={(e) => {
                      setSimCourseId("custom");
                      setWhatIfFinalMax(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900 text-xs font-bold outline-none focus:border-indigo-500 text-left"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1 text-slate-500">
                    المجموع الكلي للمادة
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    dir="ltr"
                    value={whatIfTotalMax}
                    onChange={(e) => {
                      setSimCourseId("custom");
                      setWhatIfTotalMax(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900 text-xs font-bold outline-none focus:border-indigo-500 text-left"
                  />
                </div>
              </div>

              {/* اختيار التقدير المستهدف أو شريط التمرير */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">التقدير المستهدف:</span>
                  <span className="font-extrabold text-indigo-500 tabular-nums">
                    {whatIfTargetPercent}% ({whatIfResult.requiredTotal} / {whatIfResult.totalMax})
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {WHAT_IF_TARGETS.map((preset) => {
                    const active = whatIfTargetPercent === preset.percent;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setWhatIfTargetPercent(preset.percent)}
                        className={`py-1.5 px-1 rounded-xl border text-[10px] font-bold transition-colors ${
                          active
                            ? "border-indigo-500 bg-indigo-600 text-white"
                            : "border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-indigo-500/40"
                        }`}
                      >
                        <div>{preset.label}</div>
                        <div className="text-[9px] opacity-85">{preset.percent}%+</div>
                      </button>
                    );
                  })}
                </div>

                <input
                  type="range"
                  min={50}
                  max={100}
                  step={1}
                  value={whatIfTargetPercent}
                  onChange={(e) => setWhatIfTargetPercent(Number(e.target.value))}
                  aria-label="النسبة المئوية المستهدفة"
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500">مجموعك الحالي قبل النهائي:</span>
                <span className="font-extrabold tabular-nums">
                  {whatIfResult.currentEarned} / {whatIfResult.totalMax - whatIfResult.finalMax}
                </span>
              </div>

              {whatIfResult.status === "already_achieved" ? (
                <div className="p-3.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-600 dark:text-emerald-300 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">تحقق الهدف مسبقاً!</p>
                    <p className="mt-0.5">
                      درجاتك الحالية ({whatIfResult.currentEarned}) تكفي بالفعل للوصول إلى {whatIfTargetPercent}% دون الحاجة لدرجات إضافية.
                    </p>
                  </div>
                </div>
              ) : whatIfResult.status === "achievable" ? (
                <div className="p-3.5 rounded-xl border border-indigo-500/35 bg-indigo-500/10 text-xs space-y-2">
                  <p className="font-bold text-indigo-600 dark:text-indigo-300 text-sm">
                    تحتاج {whatIfResult.neededFinal} من {whatIfResult.finalMax} في النهائي لتحقيق هذا التقدير
                  </p>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full gradient-accent-bg rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, whatIfResult.neededPercentOfFinal)}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    يعادل <strong>{whatIfResult.neededPercentOfFinal}%</strong> من درجة الاختبار النهائي.
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">الهدف غير ممكن حسابياً!</p>
                    <p className="mt-0.5">
                      تحتاج {whatIfResult.neededFinal} من {whatIfResult.finalMax}، وهو أعلى من الدرجة الكلية للنهائي. أقصى مجموع ممكن لك هو{" "}
                      <strong>
                        {whatIfResult.maxPossibleTotal} ({whatIfResult.maxPossiblePercent}%)
                      </strong>
                      .
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* رسم بياني بسيط وواضح للأداء */}
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-sm font-bold">مؤشر الأداء حسب المادة</h2>
                </div>
                <TrendingUp className="w-4 h-4 text-zinc-400" />
              </div>

              <div className="space-y-3">
                {effectiveGrades.map(({ course, summary }) => {
                  const maxPossiblePct =
                    summary.totalMax > 0 && !summary.hasFinalScore
                      ? Math.min(
                          100,
                          ((summary.preFinalEarned +
                            (gradeByCourse.get(course.id)?.final_max ?? 50)) /
                            summary.totalMax) *
                            100
                        )
                      : summary.percent;

                  return (
                    <div key={course.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold truncate max-w-[160px]">
                          {course.code} - {course.name}
                        </span>
                        <span className="font-bold tabular-nums">
                          {summary.percent.toFixed(0)}% ({summary.band.letter})
                        </span>
                      </div>
                      <div className="h-3 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden relative">
                        {/* السقف الأقصى الممكن قبل النهائي */}
                        {!summary.hasFinalScore && (
                          <div
                            className="absolute inset-y-0 start-0 opacity-25 rounded-full"
                            style={{
                              width: `${maxPossiblePct}%`,
                              backgroundColor: course.color,
                            }}
                          />
                        )}
                        {/* الدرجة المحققة فعلياً */}
                        <div
                          className="h-full rounded-full transition-all duration-300 relative z-10"
                          style={{
                            width: `${summary.percent}%`,
                            backgroundColor: course.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                الشريط الداكن يوضح الدرجة المحققة حالياً، والظل الفاتح يوضح السقف الأقصى الممكن بعد الاختبار النهائي.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* نافذة إدخال وتعديل توزيع ودرجات المادة */}
      {editingCourse && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setEditingCourse(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">
                  درجات {editingCourse.name} ({editingCourse.code})
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  اضبط الوزن الأقصى لكل بند وأدخل درجتك (اترك النهائي فارغاً قبل الامتحان).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCourse(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveGrade} className="space-y-4">
              <div className="grid grid-cols-3 gap-2.5 text-xs font-bold text-zinc-500 px-1">
                <span>البند</span>
                <span>الدرجة المحصّلة</span>
                <span>الدرجة القصوى</span>
              </div>

              {[
                {
                  label: "أعمال السنة",
                  score: cwScore,
                  setScore: setCwScore,
                  max: cwMax,
                  setMax: setCwMax,
                },
                {
                  label: "الاختبار النصفي",
                  score: midScore,
                  setScore: setMidScore,
                  max: midMax,
                  setMax: setMidMax,
                },
                {
                  label: "العملي",
                  score: labScore,
                  setScore: setLabScore,
                  max: labMax,
                  setMax: setLabMax,
                },
                {
                  label: "الاختبار النهائي",
                  score: finScore,
                  setScore: setFinScore,
                  max: finMax,
                  setMax: setFinMax,
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-3 gap-2.5 items-center"
                >
                  <label className="text-xs font-semibold">{row.label}</label>
                  <input
                    type="number"
                    step="0.25"
                    min={0}
                    max={row.max}
                    dir="ltr"
                    value={row.score}
                    onChange={(e) => row.setScore(e.target.value)}
                    placeholder="—"
                    className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500 text-left"
                  />
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    required
                    dir="ltr"
                    value={row.max}
                    onChange={(e) => row.setMax(Number(e.target.value))}
                    className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500 text-left"
                  />
                </div>
              ))}

              <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <span className="text-zinc-500">مجموع الدرجات القصوى:</span>
                <span
                  className={`font-bold ${
                    modalMaxSum === 100 ? "text-emerald-500" : "text-amber-500"
                  }`}
                >
                  {modalMaxSum} {modalMaxSum !== 100 ? "(يُفضل أن يكون 100)" : "✓"}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCourse(null)}
                  className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  {saving ? "جارٍ الحفظ..." : "حفظ الدرجات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
