"use client";

import React, { useState } from "react";
import { CalendarCheck2, Edit3, Plus, Trash2, X } from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { EXAM_TYPE_LABELS } from "@/components/ExamCountdownCard";
import type { Exam, ExamType, ScheduleGroup } from "@/types/uniflow";

export function AdminExamsTab({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const { exams, courses, addExam, updateExam, deleteExam } = useUniFlow();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [examType, setExamType] = useState<ExamType>("midterm");
  const [examDate, setExamDate] = useState("");
  const [location, setLocation] = useState("");
  const [targetGroup, setTargetGroup] = useState<ScheduleGroup>("all");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const effectiveCourseId = courseId || courses[0]?.id || "";

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setExamType("midterm");
    setExamDate("");
    setLocation("");
    setTargetGroup("all");
    setNotes("");
  };

  const toLocalInputValue = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const loadForEdit = (ex: Exam) => {
    setEditingId(ex.id);
    setCourseId(ex.course_id);
    setTitle(ex.title);
    setExamType(ex.exam_type);
    setExamDate(toLocalInputValue(ex.exam_date));
    setLocation(ex.location);
    setTargetGroup(ex.target_group);
    setNotes(ex.notes);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveCourseId || !title.trim() || !examDate) return;
    setSaving(true);
    try {
      const payload = {
        course_id: effectiveCourseId,
        title: title.trim(),
        exam_type: examType,
        exam_date: new Date(examDate).toISOString(),
        location: location.trim(),
        target_group: targetGroup,
        notes: notes.trim(),
      };
      if (editingId) {
        await updateExam(editingId, payload);
        onNotice("تم تحديث بيانات الاختبار بنجاح.");
      } else {
        await addExam(payload);
        onNotice("تمت إضافة الاختبار إلى العدّاد التنازلي بنجاح.");
      }
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <CalendarCheck2 className="w-4 h-4 text-emerald-400" />
            <span>{editingId ? "تعديل اختبار" : "إضافة اختبار جديد للدفعة"}</span>
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-200"
            >
              <X className="w-3.5 h-3.5" />
              إلغاء التعديل
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            required
            value={effectiveCourseId}
            onChange={(e) => setCourseId(e.target.value)}
            aria-label="المادة"
            className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} - {c.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان الاختبار..."
            className="sm:col-span-2 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs font-semibold outline-none focus:border-indigo-500"
          />

          <select
            value={examType}
            onChange={(e) => setExamType(e.target.value as ExamType)}
            aria-label="نوع الاختبار"
            className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none"
          >
            <option value="midterm">اختبار نصفي</option>
            <option value="practical">اختبار عملي</option>
            <option value="quiz">كويز</option>
            <option value="final">اختبار نهائي</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="datetime-local"
            required
            dir="ltr"
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none"
          />

          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="القاعة أو المعمل (مثال: قاعة 505)"
            className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none focus:border-indigo-500"
          />

          <select
            value={targetGroup}
            onChange={(e) => setTargetGroup(e.target.value as ScheduleGroup)}
            aria-label="المجموعة المستهدفة"
            className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none"
          >
            <option value="all">المجموعة: الكل</option>
            <option value="A">المجموعة: A فقط</option>
            <option value="B">المجموعة: B فقط</option>
          </select>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظات إضافية (الفصول المطلوبة، الأدوات المسموحة...)"
            className="flex-1 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none focus:border-indigo-500"
          />

          <button
            type="submit"
            disabled={saving || courses.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{editingId ? "حفظ التعديلات" : "إضافة الاختبار"}</span>
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] divide-y divide-zinc-200 dark:divide-zinc-800">
        {exams.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            لا توجد اختبارات مضافة بعد.
          </div>
        ) : (
          exams.map((ex) => {
            const course = courses.find((c) => c.id === ex.course_id);
            return (
              <div
                key={ex.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {course && (
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded-md"
                        style={{
                          backgroundColor: `${course.color}20`,
                          color: course.color,
                        }}
                      >
                        {course.code}
                      </span>
                    )}
                    <span className="text-sm font-bold">{ex.title}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800">
                      {EXAM_TYPE_LABELS[ex.exam_type]}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500">
                      {ex.target_group === "all"
                        ? "الكل"
                        : `مجموعة ${ex.target_group}`}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    📅{" "}
                    {new Date(ex.exam_date).toLocaleString("ar-SA", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {ex.location ? ` • 📍 ${ex.location}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => loadForEdit(ex)}
                    className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-indigo-500"
                    title="تعديل"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteExam(ex.id);
                      onNotice("تم حذف الاختبار.");
                    }}
                    className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-rose-500"
                    title="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
