"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen,
  CalendarClock,
  CheckSquare,
  Edit3,
  FileText,
  FolderOpen,
  Plus,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { COURSE_COLORS } from "@/lib/utils";
import type { Course } from "@/types/uniflow";

export default function CoursesPage() {
  const {
    courses,
    assignments,
    lectures,
    notes,
    resources,
    addCourse,
    updateCourse,
    deleteCourse,
  } = useUniFlow();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [instructor, setInstructor] = useState("");
  const [color, setColor] = useState(COURSE_COLORS[0]);
  const [creditHours, setCreditHours] = useState(3);
  const [saving, setSaving] = useState(false);

  const openCreateModal = () => {
    setEditingCourse(null);
    setName("");
    setCode("");
    setInstructor("");
    setColor(COURSE_COLORS[courses.length % COURSE_COLORS.length]);
    setCreditHours(3);
    setModalOpen(true);
  };

  const openEditModal = (course: Course) => {
    setEditingCourse(course);
    setName(course.name);
    setCode(course.code);
    setInstructor(course.instructor);
    setColor(course.color);
    setCreditHours(course.credit_hours);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    setSaving(true);
    try {
      if (editingCourse) {
        await updateCourse(editingCourse.id, {
          name: name.trim(),
          code: code.trim().toUpperCase(),
          instructor: instructor.trim(),
          color,
          credit_hours: Number(creditHours) || 3,
        });
      } else {
        await addCourse({
          name: name.trim(),
          code: code.trim().toUpperCase(),
          instructor: instructor.trim(),
          color,
          credit_hours: Number(creditHours) || 3,
        });
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">المواد الدراسية</h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            أضف مواد الفصل الدراسي وتابع نسبة إنجاز التكاليف لكل مادة تلقائياً.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة مادة جديدة</span>
        </button>
      </div>

      {courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 p-12 text-center space-y-3">
          <BookOpen className="w-10 h-10 text-zinc-400 mx-auto" />
          <p className="text-sm font-semibold">لا توجد مواد مسجلة بعد</p>
          <p className="text-xs text-zinc-500">
            ابدأ بإضافة موادك الدراسية أو أضف بيانات تجريبية من الإعدادات.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {courses.map((course) => {
            const st = courseStats.get(course.id);
            return (
              <div
                key={course.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 flex flex-col justify-between gap-4 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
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
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {course.credit_hours} ساعات
                          </span>
                        </div>
                        <h2 className="text-base font-bold mt-1 truncate">
                          {course.name}
                        </h2>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(course)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-indigo-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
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
                  </div>

                  {course.instructor && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" />
                      <span>{course.instructor}</span>
                    </p>
                  )}

                  {/* شريط نسبة إنجاز التكاليف */}
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-500 dark:text-zinc-400">
                        إنجاز التكاليف ({st?.completedAssignments ?? 0}/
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
                </div>

                {/* ملخص العناصر المرتبطة */}
                <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-3 gap-2 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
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

      {/* نافذة إضافة / تعديل مادة */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">
                {editingCourse ? "تعديل المادة الدراسية" : "إضافة مادة دراسية"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  اسم المادة
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: هياكل البيانات والخوارزميات"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    رمز المادة
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="CS204"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500 text-left uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    الساعات المعتمدة
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={creditHours}
                    onChange={(e) => setCreditHours(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  اسم الدكتور / المحاضر
                </label>
                <input
                  type="text"
                  value={instructor}
                  onChange={(e) => setInstructor(e.target.value)}
                  placeholder="د. أحمد المنصور"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2">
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
                          ? "scale-110 ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#18181B] ring-indigo-500"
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
                  className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{saving ? "جارٍ الحفظ..." : "حفظ المادة"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
