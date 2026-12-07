"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FolderGit2,
  FolderOpen,
  Minus,
  Plus,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { parseGoogleDriveUrl } from "@/lib/google-drive";
import { COURSE_COLORS } from "@/lib/utils";
import type { Course } from "@/types/uniflow";

interface CourseAbsenceRecord {
  count: number;
  max: number;
}

const DEFAULT_MAX_ABSENCES = 4;

export default function CoursesPage() {
  const {
    userId,
    courses,
    assignments,
    lectures,
    notes,
    resources,
    isAdmin,
    addCourse,
    updateCourse,
    deleteCourse,
    importSemester8Courses,
  } = useUniFlow();

  const absenceStorageKey = `uniflow_course_absences_v1_${userId ?? "guest"}`;
  const [absencesByCourse, setAbsencesByCourse] = useState<
    Record<string, CourseAbsenceRecord>
  >({});
  const [editingMaxCourseId, setEditingMaxCourseId] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(absenceStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<
          string,
          Partial<CourseAbsenceRecord>
        >;
        const normalized: Record<string, CourseAbsenceRecord> = {};
        for (const [k, v] of Object.entries(parsed)) {
          normalized[k] = {
            count: Math.max(0, Number(v?.count) || 0),
            max: Math.max(1, Number(v?.max) || DEFAULT_MAX_ABSENCES),
          };
        }
        queueMicrotask(() => setAbsencesByCourse(normalized));
      } else {
        queueMicrotask(() => setAbsencesByCourse({}));
      }
    } catch {
      // تجاهل أخطاء التخزين المحلي
    }
  }, [absenceStorageKey]);

  const updateCourseAbsence = (
    courseId: string,
    updater: (cur: CourseAbsenceRecord) => CourseAbsenceRecord
  ) => {
    setAbsencesByCourse((prev) => {
      const current = prev[courseId] ?? {
        count: 0,
        max: DEFAULT_MAX_ABSENCES,
      };
      const updated = updater(current);
      const next = {
        ...prev,
        [courseId]: {
          count: Math.max(0, updated.count),
          max: Math.min(30, Math.max(1, updated.max)),
        },
      };
      try {
        window.localStorage.setItem(absenceStorageKey, JSON.stringify(next));
      } catch {
        // تجاهل
      }
      return next;
    });
  };

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [instructor, setInstructor] = useState("");
  const [color, setColor] = useState(COURSE_COLORS[0]);
  const [creditHours, setCreditHours] = useState(3);
  const [driveFolderUrl, setDriveFolderUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const [seedingCourses, setSeedingCourses] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);

  // عارض مجلد Google Drive المدمج
  const [driveModalCourse, setDriveModalCourse] = useState<Course | null>(null);

  const openCreateModal = () => {
    setEditingCourse(null);
    setName("");
    setCode("");
    setInstructor("");
    setColor(COURSE_COLORS[courses.length % COURSE_COLORS.length]);
    setCreditHours(3);
    setDriveFolderUrl("");
    setModalOpen(true);
  };

  const openEditModal = (course: Course) => {
    setEditingCourse(course);
    setName(course.name);
    setCode(course.code);
    setInstructor(course.instructor);
    setColor(course.color);
    setCreditHours(course.credit_hours);
    setDriveFolderUrl(course.drive_folder_url ?? "");
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !name.trim() || !code.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        instructor: instructor.trim(),
        color,
        credit_hours: Number(creditHours) || 3,
        drive_folder_url: driveFolderUrl.trim(),
      };
      if (editingCourse) {
        await updateCourse(editingCourse.id, payload);
      } else {
        await addCourse(payload);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleImportSemester8 = async () => {
    if (!isAdmin) return;
    setSeedingCourses(true);
    setSeedMessage(null);
    try {
      const { added, skipped } = await importSemester8Courses();
      if (added > 0) {
        setSeedMessage(
          `تم تحميل ${added} مادة من مواد الفصل الدراسي بنجاح${
            skipped > 0 ? ` (تم تخطي ${skipped} مادة موجودة مسبقاً)` : ""
          }.`
        );
      } else {
        setSeedMessage("جميع مواد الفصل الـ 8 مسجلة بالفعل دون تكرار.");
      }
      window.setTimeout(() => setSeedMessage(null), 5000);
    } finally {
      setSeedingCourses(false);
    }
  };

  const courseStats = useMemo(() => {
    const map = new Map<
      string,
      {
        totalAssignments: number;
        completedAssignments: number;
        completionPct: number;
        lecturesCount: number;
        notesCount: number;
        resourcesCount: number;
      }
    >();
    for (const c of courses) {
      const cAssignments = assignments.filter((a) => a.course_id === c.id);
      const completed = cAssignments.filter((a) => a.status === "completed").length;
      const total = cAssignments.length;
      map.set(c.id, {
        totalAssignments: total,
        completedAssignments: completed,
        completionPct: total > 0 ? Math.round((completed / total) * 100) : 0,
        lecturesCount: lectures.filter((l) => l.course_id === c.id).length,
        notesCount: notes.filter((n) => n.course_id === c.id).length,
        resourcesCount: resources.filter((r) => r.course_id === c.id).length,
      });
    }
    return map;
  }, [assignments, courses, lectures, notes, resources]);

  const parsedDriveModal = useMemo(
    () =>
      driveModalCourse?.drive_folder_url
        ? parseGoogleDriveUrl(driveModalCourse.drive_folder_url)
        : null,
    [driveModalCourse]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">المواد الدراسية</h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            {isAdmin
              ? "إدارة مواد الدفعة وربط مجلدات Google Drive لكل مادة."
              : "تصفح مواد الفصل الدراسي ومجلدات المراجع المرتبطة بها."}
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={seedingCourses}
              onClick={() => void handleImportSemester8()}
              className="px-3.5 py-2.5 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 disabled:opacity-50 text-[#1E40AF] dark:text-[#3B82F6] text-xs font-bold flex items-center gap-1.5 transition-opacity"
            >
              <Download className="w-4 h-4" />
              <span>
                {seedingCourses
                  ? "جارٍ التحميل..."
                  : "تحميل مواد الفصل الـ 8 تلقائياً"}
              </span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مادة جديدة</span>
            </button>
          </div>
        )}
      </div>

      {seedMessage && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{seedMessage}</span>
        </div>
      )}

      {courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E8F0] dark:border-[#1E293B] p-12 text-center space-y-3">
          <BookOpen className="w-10 h-10 text-[#475569] dark:text-[#94A3B8] mx-auto" />
          <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">لا توجد مواد مسجلة بعد</p>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            {isAdmin
              ? "اضغط على «تحميل مواد الفصل الـ 8 تلقائياً» أو أضف مادة جديدة."
              : "سيقوم مسؤول الدفعة بإضافة المواد الدراسية قريباً."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {courses.map((course) => {
            const st = courseStats.get(course.id);
            const hasDriveFolder = Boolean(course.drive_folder_url?.trim());

            return (
              <div
                key={course.id}
                className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 flex flex-col justify-between gap-4 hover:border-[#1E40AF]/40 dark:hover:border-[#3B82F6]/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-3.5 h-10 rounded-full shrink-0"
                        style={{ backgroundColor: course.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                            style={{
                              backgroundColor: `${course.color}20`,
                              color: course.color,
                            }}
                          >
                            {course.code}
                          </span>
                          <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                            {course.credit_hours} ساعات
                          </span>
                        </div>
                        <h2 className="text-base font-bold mt-1 truncate text-[#0F172A] dark:text-[#F8FAFC]">
                          {course.name}
                        </h2>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(course)}
                          className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                          title="تعديل"
                          aria-label={`تعديل ${course.name}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteCourse(course.id)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10"
                          title="حذف"
                          aria-label={`حذف ${course.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {course.instructor && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{course.instructor}</span>
                    </p>
                  )}

                  {hasDriveFolder && (
                    <button
                      type="button"
                      onClick={() => setDriveModalCourse(course)}
                      className="w-full py-2 px-3 rounded-xl border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                    >
                      <FolderGit2 className="w-4 h-4" />
                      <span>فتح مجلد Google Drive المدمج</span>
                    </button>
                  )}

                  {/* شريط نسبة إنجاز التكاليف */}
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-500 dark:text-zinc-400">
                        إنجاز تكاليفي ({st?.completedAssignments ?? 0}/
                        {st?.totalAssignments ?? 0})
                      </span>
                      <span className="font-bold" style={{ color: course.color }}>
                        {st?.completionPct ?? 0}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${st?.completionPct ?? 0}%`,
                          backgroundColor: course.color,
                        }}
                      />
                    </div>
                  </div>

                  {/* عدّاد الغياب الشخصي (localStorage) */}
                  {(() => {
                    const abs = absencesByCourse[course.id] ?? {
                      count: 0,
                      max: DEFAULT_MAX_ABSENCES,
                    };
                    const ratio = abs.max > 0 ? abs.count / abs.max : 0;
                    const zone: "safe" | "warning" | "danger" =
                      abs.count >= abs.max
                        ? "danger"
                        : abs.count === abs.max - 1 || ratio >= 0.7
                          ? "warning"
                          : "safe";
                    const barColor =
                      zone === "danger"
                        ? "bg-rose-500"
                        : zone === "warning"
                          ? "bg-amber-500"
                          : "bg-emerald-500";
                    const badgeStyle =
                      zone === "danger"
                        ? "bg-rose-500/15 text-rose-500 border-rose-500/35"
                        : zone === "warning"
                          ? "bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] border-[#D97706]/30 dark:border-[#F59E0B]/35"
                          : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30";
                    const statusLabel =
                      zone === "danger"
                        ? "خطر الحرمان!"
                        : zone === "warning"
                          ? "اقتربت من الحد"
                          : "آمن";

                    return (
                      <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[11px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                              الغياب الشخصي
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeStyle}`}
                            >
                              {zone !== "safe" && (
                                <AlertTriangle className="w-2.5 h-2.5" />
                              )}
                              <span>{statusLabel}</span>
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                updateCourseAbsence(course.id, (cur) => ({
                                  ...cur,
                                  count: Math.max(0, cur.count - 1),
                                }))
                              }
                              disabled={abs.count <= 0}
                              aria-label={`إنقاص غياب ${course.name}`}
                              className="w-6 h-6 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] flex items-center justify-center text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] disabled:opacity-40"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-extrabold tabular-nums px-1.5 min-w-[38px] text-center">
                              {abs.count} / {abs.max}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateCourseAbsence(course.id, (cur) => ({
                                  ...cur,
                                  count: cur.count + 1,
                                }))
                              }
                              aria-label={`تسجيل غياب ${course.name}`}
                              className="w-6 h-6 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] flex items-center justify-center text-[#475569] dark:text-[#94A3B8] hover:border-rose-500/50 hover:text-rose-500"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="h-2 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{
                              width: `${Math.min(100, Math.round(ratio * 100))}%`,
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-[#475569] dark:text-[#94A3B8]">
                          <span>
                            {zone === "danger"
                              ? "تنبيه: بلغت الحد الأقصى للغياب في هذه المادة."
                              : `متبقي ${Math.max(0, abs.max - abs.count)} غيابات قبل الحد`}
                          </span>
                          {editingMaxCourseId === course.id ? (
                            <div className="flex items-center gap-1">
                              <span>الحد:</span>
                              <input
                                type="number"
                                min={1}
                                max={30}
                                value={abs.max}
                                onChange={(e) =>
                                  updateCourseAbsence(course.id, (cur) => ({
                                    ...cur,
                                    max: Math.max(1, Number(e.target.value) || 1),
                                  }))
                                }
                                onBlur={() => setEditingMaxCourseId(null)}
                                autoFocus
                                className="w-11 px-1.5 py-0.5 rounded border border-[#1E40AF] dark:border-[#3B82F6] bg-white dark:bg-[#0B1120] text-center text-[10px] font-bold outline-none"
                              />
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingMaxCourseId(course.id)}
                              className="text-[#1E40AF] dark:text-[#3B82F6] hover:underline font-semibold"
                            >
                              تعديل الحد ({abs.max})
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* ملخص العناصر المرتبطة */}
                <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] grid grid-cols-3 gap-2 text-center text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  <div className="flex items-center justify-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>{st?.lecturesCount ?? 0} محاضرة</span>
                  </div>
                  <div className="flex items-center justify-center gap-1">
                    <FileText className="w-3.5 h-3.5" />
                    <span>{st?.notesCount ?? 0} ملاحظة</span>
                  </div>
                  <div className="flex items-center justify-center gap-1">
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{st?.resourcesCount ?? 0} مرجع</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* نافذة إضافة / تعديل مادة (للمسؤول فقط) */}
      {modalOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {editingCourse ? "تعديل المادة الدراسية" : "إضافة مادة دراسية"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  اسم المادة
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: تصميم الويب"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    رمز المادة
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="WEB101"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    الساعات المعتمدة
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={creditHours}
                    onChange={(e) => setCreditHours(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  اسم الدكتور / المحاضر
                </label>
                <input
                  type="text"
                  value={instructor}
                  onChange={(e) => setInstructor(e.target.value)}
                  placeholder="أ. محمد الحكيم"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  رابط مجلد Google Drive للمادة (اختياري)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={driveFolderUrl}
                  onChange={(e) => setDriveFolderUrl(e.target.value)}
                  placeholder="https://drive.google.com/drive/folders/..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left"
                />
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-1">
                  اجعل مشاركة المجلد «أي شخص لديه الرابط (عارض)» لعرضه داخل التطبيق.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2 text-[#0F172A] dark:text-[#F8FAFC]">
                  اللون المميز للمادة
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {COURSE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`w-8 h-8 rounded-full transition-transform ${
                        color === c
                          ? "scale-110 ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#131C31] ring-[#1E40AF] dark:ring-[#3B82F6]"
                          : "opacity-80 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`اختيار اللون ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#0F172A] dark:text-[#F8FAFC] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{saving ? "جارٍ الحفظ..." : "حفظ المادة"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* عارض مجلد Google Drive المدمج */}
      {driveModalCourse && parsedDriveModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 bg-black/70"
          onClick={() => setDriveModalCourse(null)}
        >
          <div
            className="w-full max-w-5xl h-[86vh] rounded-2xl border border-[#1E293B] bg-[#131C31] text-[#F8FAFC] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#1E293B] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">
                  مجلد Drive: {driveModalCourse.name} ({driveModalCourse.code})
                </h3>
                <p className="text-[11px] text-[#94A3B8] truncate">
                  استعراض ملفات المادة مباشرة من Google Drive
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={parsedDriveModal.openUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح في Google Drive</span>
                </a>
                <button
                  type="button"
                  onClick={() => setDriveModalCourse(null)}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293B]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-[#0B1120] flex items-center justify-center overflow-auto">
              {parsedDriveModal.embedUrl ? (
                <iframe
                  src={parsedDriveModal.embedUrl}
                  title={`مجلد ${driveModalCourse.name}`}
                  className="w-full h-full border-0 bg-white"
                />
              ) : (
                <div className="p-6 text-center space-y-3">
                  <p className="text-xs text-[#94A3B8]">
                    تعذر استخراج معرف مجلد Drive للعرض المدمج. يمكنك فتحه مباشرة.
                  </p>
                  <a
                    href={parsedDriveModal.openUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح في Google Drive</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
