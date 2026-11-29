"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Columns3,
  Edit3,
  List,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { exportAssignmentsToIcs } from "@/lib/ics-export";
import {
  formatDateAr,
  getRemainingTimeText,
  PRIORITY_LABELS,
  resolveEffectiveStatus,
  STATUS_LABELS,
} from "@/lib/utils";
import type {
  Assignment,
  AssignmentPriority,
  AssignmentStatus,
} from "@/types/uniflow";

const KANBAN_COLUMNS: {
  id: AssignmentStatus;
  title: string;
  accent: string;
}[] = [
  { id: "pending", title: "قيد الانتظار", accent: "border-zinc-400/40" },
  { id: "in_progress", title: "جاري العمل", accent: "border-indigo-500/40" },
  { id: "completed", title: "تم التسليم", accent: "border-emerald-500/40" },
];

export default function AssignmentsPage() {
  const {
    courses,
    assignments,
    addAssignment,
    updateAssignment,
    deleteAssignment,
  } = useUniFlow();

  const [viewMode, setViewMode] = useState<"list" | "kanban">("kanban");
  const [filterCourse, setFilterCourse] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterPriority, setFilterPriority] = useState<string>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDateInput, setDueDateInput] = useState("");
  const [priority, setPriority] = useState<AssignmentPriority>("medium");
  const [status, setStatus] = useState<AssignmentStatus>("pending");
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [icsFeedback, setIcsFeedback] = useState<string | null>(null);

  const handleExportAssignmentsIcs = () => {
    const ok = exportAssignmentsToIcs(assignments, courses);
    setIcsFeedback(
      ok
        ? "تم تنزيل ملف مواعيد التكاليف (.ics) مع تذكيرين قبل 24 ساعة و3 ساعات."
        : "لا توجد تكاليف غير مكتملة لتصديرها."
    );
    window.setTimeout(() => setIcsFeedback(null), 4000);
  };

  const courseMap = useMemo(() => {
    const map = new Map<string, (typeof courses)[number]>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const enrichedAssignments = useMemo(() => {
    const now = new Date();
    return assignments
      .map((a) => ({
        ...a,
        effectiveStatus: resolveEffectiveStatus(a, now),
        timing: getRemainingTimeText(a.due_date, now),
      }))
      .filter((a) => {
        if (filterCourse !== "all" && a.course_id !== filterCourse) return false;
        if (filterStatus !== "all" && a.effectiveStatus !== filterStatus)
          return false;
        if (filterPriority !== "all" && a.priority !== filterPriority)
          return false;
        return true;
      });
  }, [assignments, filterCourse, filterPriority, filterStatus]);

  const overdueCount = useMemo(
    () =>
      enrichedAssignments.filter((a) => a.effectiveStatus === "overdue").length,
    [enrichedAssignments]
  );

  const openCreateModal = () => {
    setEditing(null);
    setCourseId(courses[0]?.id ?? "");
    setTitle("");
    setDescription("");
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const localIso = new Date(
      tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000
    )
      .toISOString()
      .slice(0, 16);
    setDueDateInput(localIso);
    setPriority("medium");
    setStatus("pending");
    setModalOpen(true);
  };

  const openEditModal = (item: Assignment) => {
    setEditing(item);
    setCourseId(item.course_id);
    setTitle(item.title);
    setDescription(item.description);
    const d = new Date(item.due_date);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setDueDateInput(localIso);
    setPriority(item.priority);
    setStatus(item.status === "overdue" ? "pending" : item.status);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !courseId || !dueDateInput) return;
    const dueIso = new Date(dueDateInput).toISOString();

    if (editing) {
      await updateAssignment(editing.id, {
        course_id: courseId,
        title: title.trim(),
        description: description.trim(),
        due_date: dueIso,
        priority,
        status,
      });
    } else {
      await addAssignment({
        course_id: courseId,
        title: title.trim(),
        description: description.trim(),
        due_date: dueIso,
        priority,
        status,
      });
    }
    setModalOpen(false);
  };

  const priorityBadgeClass = (p: AssignmentPriority) => {
    if (p === "urgent") return "bg-red-500/15 text-red-500 dark:text-red-300";
    if (p === "medium") return "bg-amber-500/15 text-amber-600 dark:text-amber-300";
    return "bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300";
  };

  return (
    <div className="space-y-6">
      {/* الترويسة */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            التكاليف والمهام
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            تنظيم الواجبات والمشاريع مع أتمتة تحويل المهام المتجاوزة للموعد إلى «متأخر».
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]">
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === "kanban"
                  ? "bg-indigo-600 text-white"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>لوحة Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === "list"
                  ? "bg-indigo-600 text-white"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>قائمة</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportAssignmentsIcs}
            disabled={assignments.filter((a) => a.status !== "completed").length === 0}
            className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] hover:border-indigo-500/40 disabled:opacity-50 text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            <CalendarPlus className="w-4 h-4 text-indigo-400" />
            <span>تصدير للتقويم (.ics)</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            disabled={courses.length === 0}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>تكليف جديد</span>
          </button>
        </div>
      </div>

      {icsFeedback && (
        <div className="rounded-2xl border border-indigo-500/35 bg-indigo-500/10 px-4 py-3 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
          {icsFeedback}
        </div>
      )}

      {/* تنبيه التكاليف المتأخرة التلقائي */}
      {overdueCount > 0 && (
        <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-red-500 shrink-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-red-600 dark:text-red-300">
                تنبيه تلقائي: لديك {overdueCount} تكليف متأخر عن موعد التسليم!
              </span>
              <p className="text-xs text-red-600/80 dark:text-red-300/80">
                تم تحويل حالتها تلقائياً إلى «متأخر» لتسهيل متابعتها وإنجازها.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setFilterStatus((s) => (s === "overdue" ? "all" : "overdue"))
            }
            className="px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-bold shrink-0 self-start sm:self-center"
          >
            {filterStatus === "overdue" ? "إظهار الكل" : "عرض المتأخرة فقط"}
          </button>
        </div>
      )}

      {/* الفلاتر */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select
          value={filterCourse}
          onChange={(e) => setFilterCourse(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] text-xs outline-none focus:border-indigo-500"
          aria-label="تصفية حسب المادة"
        >
          <option value="all">جميع المواد الدراسية</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} - {c.name}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] text-xs outline-none focus:border-indigo-500"
          aria-label="تصفية حسب الحالة"
        >
          <option value="all">جميع الحالات</option>
          <option value="pending">قيد الانتظار</option>
          <option value="in_progress">جاري العمل</option>
          <option value="overdue">متأخر</option>
          <option value="completed">تم التسليم</option>
        </select>

        <select
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] text-xs outline-none focus:border-indigo-500"
          aria-label="تصفية حسب الأولوية"
        >
          <option value="all">جميع الأولويات</option>
          <option value="urgent">عاجل</option>
          <option value="medium">متوسط</option>
          <option value="normal">عادي</option>
        </select>
      </div>

      {/* العرض: Kanban أو List */}
      {viewMode === "kanban" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {KANBAN_COLUMNS.map((col) => {
            const colItems = enrichedAssignments.filter((item) => {
              if (col.id === "pending") {
                return (
                  item.effectiveStatus === "pending" ||
                  item.effectiveStatus === "overdue"
                );
              }
              return item.effectiveStatus === col.id;
            });

            return (
              <div
                key={col.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedId) {
                    void updateAssignment(draggedId, { status: col.id });
                    setDraggedId(null);
                  }
                }}
                className={`rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#121215] p-3.5 space-y-3 border-t-2 ${col.accent}`}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-bold">{col.title}</h2>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-semibold">
                    {colItems.length}
                  </span>
                </div>

                {colItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 p-6 text-center text-xs text-zinc-500">
                    لا توجد مهام في هذا العمود
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {colItems.map((item) => {
                      const course = courseMap.get(item.course_id);
                      const isOverdue = item.effectiveStatus === "overdue";

                      return (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={() => setDraggedId(item.id)}
                          className={`rounded-xl border p-3.5 bg-white dark:bg-[#18181B] space-y-2.5 cursor-grab active:cursor-grabbing ${
                            isOverdue
                              ? "border-red-500/45"
                              : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded-md"
                                style={{
                                  backgroundColor: `${course?.color ?? "#6366F1"}20`,
                                  color: course?.color ?? "#818CF8",
                                }}
                              >
                                {course?.code ?? "مادة"}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${priorityBadgeClass(
                                  item.priority
                                )}`}
                              >
                                {PRIORITY_LABELS[item.priority]}
                              </span>
                              {isOverdue && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-red-500 text-white">
                                  متأخر
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="p-1 rounded-md text-zinc-400 hover:text-indigo-400"
                                aria-label="تعديل التكليف"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteAssignment(item.id)}
                                className="p-1 rounded-md text-zinc-400 hover:text-red-500"
                                aria-label="حذف التكليف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div>
                            <h3
                              className={`text-sm font-bold ${
                                item.effectiveStatus === "completed"
                                  ? "line-through text-zinc-500"
                                  : ""
                              }`}
                            >
                              {item.title}
                            </h3>
                            {item.description && (
                              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                                {item.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-[11px]">
                            <span
                              className={`flex items-center gap-1 ${
                                isOverdue
                                  ? "text-red-500 font-semibold"
                                  : item.timing.isWithin48Hours &&
                                      item.effectiveStatus !== "completed"
                                    ? "text-amber-500 font-semibold"
                                    : "text-zinc-500"
                              }`}
                            >
                              <Calendar className="w-3 h-3" />
                              {item.effectiveStatus === "completed"
                                ? "مكتمل"
                                : item.timing.text}
                            </span>

                            <select
                              value={
                                item.effectiveStatus === "overdue"
                                  ? "pending"
                                  : item.effectiveStatus
                              }
                              onChange={(e) =>
                                void updateAssignment(item.id, {
                                  status: e.target.value as AssignmentStatus,
                                })
                              }
                              className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-[11px] outline-none"
                              aria-label="تغيير الحالة"
                            >
                              <option value="pending">قيد الانتظار</option>
                              <option value="in_progress">جاري العمل</option>
                              <option value="completed">تم التسليم</option>
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] overflow-hidden">
          {enrichedAssignments.length === 0 ? (
            <div className="p-10 text-center text-xs text-zinc-500">
              لا توجد تكاليف مطابقة للفلاتر المحددة.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {enrichedAssignments.map((item) => {
                const course = courseMap.get(item.course_id);
                const isOverdue = item.effectiveStatus === "overdue";
                const isCompleted = item.effectiveStatus === "completed";

                return (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/40 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          void updateAssignment(item.id, {
                            status: isCompleted ? "pending" : "completed",
                          })
                        }
                        className={`mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          isCompleted
                            ? "bg-emerald-500 border-emerald-500 text-white"
                            : "border-zinc-400 dark:border-zinc-600 hover:border-indigo-500"
                        }`}
                        aria-label="تبديل الإكمال"
                      >
                        {isCompleted && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded-md"
                            style={{
                              backgroundColor: `${course?.color ?? "#6366F1"}20`,
                              color: course?.color ?? "#818CF8",
                            }}
                          >
                            {course?.code ?? "مادة"}
                          </span>
                          <span className="text-sm font-bold">{item.title}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${priorityBadgeClass(
                              item.priority
                            )}`}
                          >
                            {PRIORITY_LABELS[item.priority]}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              isOverdue
                                ? "bg-red-500 text-white"
                                : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                            }`}
                          >
                            {STATUS_LABELS[item.effectiveStatus]}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          موعد التسليم: {formatDateAr(item.due_date)} •{" "}
                          {isCompleted ? "تم التسليم" : item.timing.text}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      <select
                        value={
                          item.effectiveStatus === "overdue"
                            ? "pending"
                            : item.effectiveStatus
                        }
                        onChange={(e) =>
                          void updateAssignment(item.id, {
                            status: e.target.value as AssignmentStatus,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none"
                      >
                        <option value="pending">قيد الانتظار</option>
                        <option value="in_progress">جاري العمل</option>
                        <option value="completed">تم التسليم</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="p-2 rounded-xl text-zinc-400 hover:text-indigo-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteAssignment(item.id)}
                        className="p-2 rounded-xl text-zinc-400 hover:text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* نافذة إضافة / تعديل تكليف */}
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
                {editing ? "تعديل التكليف" : "إضافة تكليف جديد"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1.5">المادة</label>
                <select
                  required
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  عنوان التكليف
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: تسليم المشروع النصفي"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  وصف وملاحظات
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="تفاصيل التسليم أو المتطلبات..."
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  موعد التسليم النهائي
                </label>
                <input
                  type="datetime-local"
                  required
                  dir="ltr"
                  value={dueDateInput}
                  onChange={(e) => setDueDateInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    الأولوية
                  </label>
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as AssignmentPriority)
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none"
                  >
                    <option value="urgent">عاجل</option>
                    <option value="medium">متوسط</option>
                    <option value="normal">عادي</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    الحالة
                  </label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as AssignmentStatus)
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none"
                  >
                    <option value="pending">قيد الانتظار</option>
                    <option value="in_progress">جاري العمل</option>
                    <option value="completed">تم التسليم</option>
                  </select>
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
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  حفظ التكليف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
