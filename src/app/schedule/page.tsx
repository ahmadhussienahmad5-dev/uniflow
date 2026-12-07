"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit3,
  Layers,
  MapPin,
  Plus,
  StickyNote,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { ExamCountdownCard } from "@/components/ExamCountdownCard";
import { PullToRefresh } from "@/components/PullToRefresh";
import {
  GROUP_LABELS,
  SESSION_TYPE_STYLES,
  UNIVERSITY_WEEK_DAYS,
} from "@/lib/group-a-schedule";
import { formatTime12Ar, getDayLabel, timeToMinutes } from "@/lib/utils";
import type {
  ScheduleGroup,
  WeeklyScheduleItem,
  WeeklySessionType,
} from "@/types/uniflow";

const SESSION_TYPES: WeeklySessionType[] = ["نظري", "عملي", "تمارين", "نشاط"];

export default function WeeklySchedulePage() {
  const {
    weeklySchedule,
    isAdmin,
    studentGroup,
    updateStudentGroup,
    addWeeklyScheduleItem,
    updateWeeklyScheduleItem,
    deleteWeeklyScheduleItem,
    importBatchSchedule,
    refreshAll,
  } = useUniFlow();

  const todayDay = useMemo(() => new Date().getDay(), []);
  const [selectedMobileDay, setSelectedMobileDay] = useState<number>(todayDay);
  const [showAllMobileDays, setShowAllMobileDays] = useState(false);
  const [selectedViewGroup, setSelectedViewGroup] = useState<ScheduleGroup | null>(
    null
  );
  const viewGroup: ScheduleGroup = selectedViewGroup ?? studentGroup;

  const handleSelectViewGroup = (nextGroup: ScheduleGroup) => {
    setSelectedViewGroup(nextGroup);
    if (nextGroup === "A" || nextGroup === "B") {
      void updateStudentGroup(nextGroup);
    }
  };

  const [importingMode, setImportingMode] = useState<"A" | "B" | "full" | null>(
    null
  );
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // نافذة الإضافة / التعديل (للمسؤول فقط)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WeeklyScheduleItem | null>(null);
  const [dayOfWeek, setDayOfWeek] = useState<number>(6);
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("10:00");
  const [subjectName, setSubjectName] = useState("");
  const [sessionType, setSessionType] = useState<WeeklySessionType>("نظري");
  const [groupName, setGroupName] = useState<ScheduleGroup>("all");
  const [room, setRoom] = useState("");
  const [lecturer, setLecturer] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const filteredSchedule = useMemo(() => {
    if (viewGroup === "all") {
      return weeklySchedule;
    }
    return weeklySchedule.filter((item) => {
      const grp = item.group_name || "all";
      return grp === "all" || grp === viewGroup;
    });
  }, [viewGroup, weeklySchedule]);

  const scheduleByDay = useMemo(() => {
    return UNIVERSITY_WEEK_DAYS.map((day) => ({
      ...day,
      isToday: day.value === todayDay,
      items: filteredSchedule
        .filter((item) => item.day_of_week === day.value)
        .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)),
    }));
  }, [filteredSchedule, todayDay]);

  const todayItems = useMemo(
    () => scheduleByDay.find((d) => d.value === todayDay)?.items ?? [],
    [scheduleByDay, todayDay]
  );

  const visibleDesktopDays = useMemo(
    () =>
      scheduleByDay.filter(
        (d) => d.value !== 5 || d.items.length > 0 || d.isToday
      ),
    [scheduleByDay]
  );

  const visibleMobileDays = useMemo(() => {
    if (showAllMobileDays) {
      return scheduleByDay.filter(
        (d) => d.value !== 5 || d.items.length > 0 || d.isToday
      );
    }
    return scheduleByDay.filter((d) => d.value === selectedMobileDay);
  }, [scheduleByDay, selectedMobileDay, showAllMobileDays]);

  const openCreateModal = (defaultDay = todayDay) => {
    setEditingItem(null);
    setDayOfWeek(defaultDay);
    setStartTime("08:00");
    setEndTime("10:00");
    setSubjectName("");
    setSessionType("نظري");
    setGroupName("all");
    setRoom("");
    setLecturer("");
    setNotes("");
    setModalOpen(true);
  };

  const openEditModal = (item: WeeklyScheduleItem) => {
    setEditingItem(item);
    setDayOfWeek(item.day_of_week);
    setStartTime(item.start_time.slice(0, 5));
    setEndTime(item.end_time.slice(0, 5));
    setSubjectName(item.subject_name);
    setSessionType(item.session_type);
    setGroupName(item.group_name ?? "all");
    setRoom(item.room);
    setLecturer(item.lecturer);
    setNotes(item.notes);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !subjectName.trim()) return;
    setSaving(true);
    try {
      const payload = {
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        subject_name: subjectName.trim(),
        session_type: sessionType,
        group_name: groupName,
        room: room.trim(),
        lecturer: lecturer.trim(),
        notes: notes.trim(),
      };
      if (editingItem) {
        await updateWeeklyScheduleItem(editingItem.id, payload);
      } else {
        await addWeeklyScheduleItem(payload);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleImportSchedule = async (mode: "A" | "B" | "full") => {
    if (!isAdmin) return;
    setImportingMode(mode);
    setImportFeedback(null);
    try {
      const { added, skipped } = await importBatchSchedule(mode);
      const label =
        mode === "A"
          ? "جدول مجموعة A"
          : mode === "B"
            ? "جدول مجموعة B"
            : "جدول الدفعة كاملاً (A + B)";
      if (added > 0) {
        setImportFeedback(
          `تم تحميل ${added} حصة من ${label} بنجاح${
            skipped > 0 ? ` (تم تخطي ${skipped} حصة موجودة مسبقاً)` : ""
          }.`
        );
      } else {
        setImportFeedback(
          `جميع حصص ${label} موجودة بالفعل في قاعدة البيانات (بدون تكرار).`
        );
      }
      window.setTimeout(() => setImportFeedback(null), 5000);
    } finally {
      setImportingMode(null);
    }
  };

  return (
    <PullToRefresh onRefresh={refreshAll}>
    <div className="space-y-6">
      {/* الترويسة ومحول المجموعة */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              الجدول الأسبوعي
            </h1>
            <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
              يعرض المحاضرات المشتركة وحصص مجموعتك تلقائياً حسب اختيارك.
            </p>
          </div>

          {/* محول اختيار المجموعة A / B / A + B لجميع المستخدمين */}
          <div className="relative z-20 flex items-center gap-2 flex-wrap pointer-events-auto">
            <div
              role="group"
              aria-label="اختيار المجموعة الدراسية"
              className="relative z-20 flex items-center gap-1 p-1 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] pointer-events-auto"
            >
              <span className="px-2 text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] flex items-center gap-1 select-none">
                <Users className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">مجموعتك:</span>
              </span>
              <button
                type="button"
                aria-pressed={viewGroup === "A"}
                onClick={() => handleSelectViewGroup("A")}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors touch-manipulation cursor-pointer select-none active:scale-[0.98] ${
                  viewGroup === "A"
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                }`}
              >
                مجموعة A
              </button>
              <button
                type="button"
                aria-pressed={viewGroup === "B"}
                onClick={() => handleSelectViewGroup("B")}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors touch-manipulation cursor-pointer select-none active:scale-[0.98] ${
                  viewGroup === "B"
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                }`}
              >
                مجموعة B
              </button>
              <button
                type="button"
                aria-pressed={viewGroup === "all"}
                onClick={() => handleSelectViewGroup("all")}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 touch-manipulation cursor-pointer select-none active:scale-[0.98] ${
                  viewGroup === "all"
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>A + B</span>
              </button>
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => openCreateModal(todayDay)}
                className="px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة حصة</span>
              </button>
            )}
          </div>
        </div>

        {/* أزرار المسؤول السريعة لتحميل الجداول */}
        {isAdmin && (
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-bold text-[#475569] dark:text-[#94A3B8] flex items-center gap-1.5">
              <CalendarDays className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
              <span>أدوات المسؤول — تحميل الجداول الافتراضية (بدون تكرار):</span>
            </span>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={importingMode !== null}
                onClick={() => void handleImportSchedule("A")}
                className="px-3 py-1.5 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 disabled:opacity-50 text-[#1E40AF] dark:text-[#3B82F6] text-xs font-bold transition-opacity"
              >
                {importingMode === "A" ? "جارٍ التحميل..." : "تحميل جدول مجموعة A"}
              </button>
              <button
                type="button"
                disabled={importingMode !== null}
                onClick={() => void handleImportSchedule("B")}
                className="px-3 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-50 text-emerald-600 dark:text-emerald-300 text-xs font-bold transition-colors"
              >
                {importingMode === "B" ? "جارٍ التحميل..." : "تحميل جدول مجموعة B"}
              </button>
              <button
                type="button"
                disabled={importingMode !== null}
                onClick={() => void handleImportSchedule("full")}
                className="px-3 py-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold transition-colors"
              >
                {importingMode === "full"
                  ? "جارٍ التحميل..."
                  : "تحميل جدول الدفعة كاملاً (A + B)"}
              </button>
            </div>
          </div>
        )}
      </div>

      {importFeedback && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{importFeedback}</span>
        </div>
      )}

      {/* شريط ملخص محاضرات اليوم */}
      <div className="rounded-2xl border border-[#1E40AF]/25 dark:border-[#3B82F6]/25 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white flex items-center justify-center shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              محاضرات اليوم ({getDayLabel(todayDay)}) •{" "}
              {viewGroup === "all"
                ? "جميع المجموعات (A + B)"
                : `مجموعة ${viewGroup}`}
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              {todayItems.length > 0
                ? `لديك ${todayItems.length} ${
                    todayItems.length === 1 ? "حصة" : "حصص"
                  } مجدولة اليوم.`
                : "لا توجد حصص مجدولة لهذا اليوم."}
            </p>
          </div>
        </div>

        <span className="text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]">
          الحصص المعروضة: {filteredSchedule.length}
        </span>
      </div>

      {/* عرض الجوال: تنقل يومي سريع + تمييز محاضرات اليوم */}
      <div className="md:hidden space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 flex-1">
            {UNIVERSITY_WEEK_DAYS.filter((d) => d.value !== 5).map((day) => {
              const isToday = day.value === todayDay;
              const active = !showAllMobileDays && selectedMobileDay === day.value;
              const count =
                scheduleByDay.find((d) => d.value === day.value)?.items.length ?? 0;

              return (
                <button
                  key={day.value}
                  type="button"
                  onClick={() => {
                    setShowAllMobileDays(false);
                    setSelectedMobileDay(day.value);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 border transition-colors flex items-center gap-1.5 ${
                    active
                      ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white border-[#1E40AF] dark:border-[#3B82F6]"
                      : isToday
                        ? "border-[#1E40AF]/40 dark:border-[#3B82F6]/40 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                        : "border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8]"
                  }`}
                >
                  <span>{day.label}</span>
                  {isToday && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-white/20">
                      اليوم
                    </span>
                  )}
                  {count > 0 && (
                    <span className="text-[10px] opacity-80">({count})</span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowAllMobileDays((v) => !v)}
            className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold shrink-0 ${
              showAllMobileDays
                ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white border-[#1E40AF] dark:border-[#3B82F6]"
                : "border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8]"
            }`}
          >
            {showAllMobileDays ? "اليوم" : "الكل"}
          </button>
        </div>

        <div className="space-y-3">
          {visibleMobileDays.map((day) => (
            <div
              key={day.value}
              className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{day.label}</h3>
                  {day.isToday && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                      محاضرات اليوم
                    </span>
                  )}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openCreateModal(day.value)}
                    className="text-xs font-semibold text-[#1E40AF] dark:text-[#3B82F6] flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة</span>
                  </button>
                )}
              </div>

              {day.items.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] py-3 text-center">
                  لا توجد حصص مجدولة في هذا اليوم.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {day.items.map((item) => {
                    const style = SESSION_TYPE_STYLES[item.session_type];
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3.5 space-y-2"
                        style={{
                          borderInlineStartWidth: "4px",
                          borderInlineStartColor: style.accent,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${style.badge}`}
                            >
                              {item.session_type}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                              {GROUP_LABELS[item.group_name ?? "all"]}
                            </span>
                          </div>
                          {isAdmin && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
                                aria-label={`تعديل ${item.subject_name}`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteWeeklyScheduleItem(item.id)}
                                className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-red-500"
                                aria-label={`حذف ${item.subject_name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{item.subject_name}</h4>

                        <div className="space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                          <p className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                            <Clock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6] shrink-0" />
                            <span>
                              {formatTime12Ar(item.start_time)} -{" "}
                              {formatTime12Ar(item.end_time)}
                            </span>
                          </p>
                          {item.room && (
                            <p className="flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span>{item.room}</span>
                            </p>
                          )}
                          {item.lecturer && (
                            <p className="flex items-center gap-1.5">
                              <User className="w-3.5 h-3.5 shrink-0" />
                              <span>{item.lecturer}</span>
                            </p>
                          )}
                          {item.notes && (
                            <p className="flex items-center gap-1.5 text-[11px] text-[#92400E] dark:text-[#F59E0B]">
                              <StickyNote className="w-3.5 h-3.5 shrink-0" />
                              <span>{item.notes}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* عرض الكمبيوتر: جدول أسبوعي منظم */}
      <div className="hidden md:block rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] overflow-hidden">
        <table className="w-full text-right border-collapse">
          <thead>
            <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs text-[#475569] dark:text-[#94A3B8]">
              <th className="py-3.5 px-4 font-bold w-36">اليوم</th>
              <th className="py-3.5 px-4 font-bold">الحصص والمحاضرات المجدولة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {visibleDesktopDays.map((day) => (
              <tr
                key={day.value}
                className={
                  day.isToday
                    ? "bg-[#EFF6FF]/60 dark:bg-[rgba(59,130,246,0.08)]"
                    : "hover:bg-[#F5F7FA]/70 dark:hover:bg-[#0B1120]/50 transition-colors"
                }
              >
                <td className="py-4 px-4 align-top">
                  <div className="flex items-center justify-between gap-2">
                    <div className="space-y-1">
                      <span className="text-sm font-bold block text-[#0F172A] dark:text-[#F8FAFC]">{day.label}</span>
                      {day.isToday && (
                        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1E40AF] dark:bg-[#3B82F6] text-white">
                          اليوم
                        </span>
                      )}
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => openCreateModal(day.value)}
                        className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                        title={`إضافة حصة ليوم ${day.label}`}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>

                <td className="py-3.5 px-4">
                  {day.items.length === 0 ? (
                    <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      لا توجد حصص مجدولة
                    </span>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
                      {day.items.map((item) => {
                        const style = SESSION_TYPE_STYLES[item.session_type];
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3.5 space-y-2"
                            style={{
                              borderInlineStartWidth: "4px",
                              borderInlineStartColor: style.accent,
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${style.badge}`}
                                >
                                  {item.session_type}
                                </span>
                                <span className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                                  {GROUP_LABELS[item.group_name ?? "all"]}
                                </span>
                              </div>
                              {isAdmin && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(item)}
                                    className="p-1 rounded text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
                                    title="تعديل"
                                    aria-label={`تعديل ${item.subject_name}`}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void deleteWeeklyScheduleItem(item.id)
                                    }
                                    className="p-1 rounded text-[#475569] dark:text-[#94A3B8] hover:text-red-500"
                                    title="حذف"
                                    aria-label={`حذف ${item.subject_name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            <h4 className="text-sm font-bold leading-snug text-[#0F172A] dark:text-[#F8FAFC]">
                              {item.subject_name}
                            </h4>

                            <div className="space-y-1 text-[11px] text-[#475569] dark:text-[#94A3B8] pt-1">
                              <p className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                <Clock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6] shrink-0" />
                                <span>
                                  {formatTime12Ar(item.start_time)} -{" "}
                                  {formatTime12Ar(item.end_time)}
                                </span>
                              </p>
                              {item.room && (
                                <p className="flex items-center gap-1.5 truncate">
                                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{item.room}</span>
                                </p>
                              )}
                              {item.lecturer && (
                                <p className="flex items-center gap-1.5 truncate">
                                  <User className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{item.lecturer}</span>
                                </p>
                              )}
                              {item.notes && (
                                <p className="flex items-center gap-1.5 text-[#92400E] dark:text-[#F59E0B] truncate">
                                  <StickyNote className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{item.notes}</span>
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* نافذة إضافة / تعديل حصة (للمسؤول فقط) */}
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
                {editingItem ? "تعديل الحصة الدراسية" : "إضافة حصة جديدة"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  اسم المادة / النشاط
                </label>
                <input
                  type="text"
                  required
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="مثال: تصميم الويب"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">اليوم</label>
                  <select
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(Number(e.target.value))}
                    className="w-full px-2.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
                  >
                    {UNIVERSITY_WEEK_DAYS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    النوع
                  </label>
                  <select
                    value={sessionType}
                    onChange={(e) =>
                      setSessionType(e.target.value as WeeklySessionType)
                    }
                    className="w-full px-2.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
                  >
                    {SESSION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    المجموعة
                  </label>
                  <select
                    value={groupName}
                    onChange={(e) =>
                      setGroupName(e.target.value as ScheduleGroup)
                    }
                    className="w-full px-2.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
                  >
                    <option value="all">مشترك للجميع</option>
                    <option value="A">مجموعة A</option>
                    <option value="B">مجموعة B</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    وقت البداية
                  </label>
                  <input
                    type="time"
                    required
                    dir="ltr"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    وقت النهاية
                  </label>
                  <input
                    type="time"
                    required
                    dir="ltr"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    القاعة / المعمل
                  </label>
                  <input
                    type="text"
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    placeholder="مثال: BOY ق 504"
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    اسم المحاضر
                  </label>
                  <input
                    type="text"
                    value={lecturer}
                    onChange={(e) => setLecturer(e.target.value)}
                    placeholder="مثال: أ. محمد الحكيم"
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  ملاحظات (اختياري)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: إحضار اللابتوب أو تسليم شيت..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                />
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
                  className="px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold"
                >
                  {saving ? "جارٍ الحفظ..." : "حفظ الحصة"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* عرض الاختبارات القادمة وعدّادها داخل صفحة الجدول */}
      <ExamCountdownCard showListToggle />
    </div>
    </PullToRefresh>
  );
}
