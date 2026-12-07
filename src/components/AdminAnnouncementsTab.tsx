"use client";

import React, { useState } from "react";
import { Edit3, Megaphone, Pin, Plus, Trash2, X } from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import type {
  Announcement,
  AnnouncementPriority,
  ScheduleGroup,
} from "@/types/uniflow";

const PRIORITY_LABELS: Record<AnnouncementPriority, string> = {
  normal: "عادي",
  important: "مهم",
  urgent: "عاجل",
};

export function AdminAnnouncementsTab({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const {
    announcements,
    courses,
    addAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
  } = useUniFlow();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<AnnouncementPriority>("normal");
  const [targetGroup, setTargetGroup] = useState<ScheduleGroup>("all");
  const [courseId, setCourseId] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setContent("");
    setPriority("normal");
    setTargetGroup("all");
    setCourseId("");
    setIsPinned(false);
    setExpiresAt("");
  };

  const toLocalInputValue = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const loadForEdit = (item: Announcement) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setPriority(item.priority);
    setTargetGroup(item.target_group);
    setCourseId(item.course_id ?? "");
    setIsPinned(item.is_pinned);
    setExpiresAt(item.expires_at ? toLocalInputValue(item.expires_at) : "");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        content: content.trim(),
        priority,
        target_group: targetGroup,
        course_id: courseId || null,
        is_pinned: isPinned,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      };
      if (editingId) {
        await updateAnnouncement(editingId, payload);
        onNotice("تم تحديث الإعلان بنجاح.");
      } else {
        await addAnnouncement(payload);
        onNotice("تم نشر الإعلان الرسمي بنجاح.");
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
        className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>{editingId ? "تعديل الإعلان" : "إنشاء إعلان رسمي جديد"}</span>
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
            >
              <X className="w-3.5 h-3.5" />
              إلغاء التعديل
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان الإعلان..."
            className="sm:col-span-2 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs font-semibold outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          />

          <select
            value={targetGroup}
            onChange={(e) => setTargetGroup(e.target.value as ScheduleGroup)}
            aria-label="الفئة المستهدفة"
            className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="all">الفئة: الكل</option>
            <option value="A">الفئة: مجموعة A</option>
            <option value="B">الفئة: مجموعة B</option>
          </select>

          <select
            value={priority}
            onChange={(e) =>
              setPriority(e.target.value as AnnouncementPriority)
            }
            aria-label="أولوية الإعلان"
            className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="normal">أولوية: عادي</option>
            <option value="important">أولوية: مهم</option>
            <option value="urgent">أولوية: عاجل</option>
          </select>
        </div>

        <textarea
          rows={3}
          required
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="نص الإعلان وتفاصيله..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            aria-label="ربط بمادة (اختياري)"
            className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="">بدون مادة محددة (إعلان عام)</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} - {c.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <label className="text-[11px] text-[#475569] dark:text-[#94A3B8] shrink-0">
              انتهاء اختياري:
            </label>
            <input
              type="datetime-local"
              dir="ltr"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
            />
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="rounded border-[#E2E8F0] dark:border-[#1E293B] accent-[#1E40AF] dark:accent-[#3B82F6]"
              />
              <span>تثبيت في الأعلى</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{editingId ? "حفظ التعديل" : "نشر الإعلان"}</span>
            </button>
          </div>
        </div>
      </form>

      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
        {announcements.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
            لا توجد إعلانات مسجلة بعد.
          </div>
        ) : (
          announcements.map((item) => (
            <div
              key={item.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold">{item.title}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                    {PRIORITY_LABELS[item.priority]}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
                    {item.target_group === "all"
                      ? "الكل"
                      : `مجموعة ${item.target_group}`}
                  </span>
                  {item.is_pinned && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#D97706] dark:text-[#F59E0B]">
                      <Pin className="w-3 h-3" />
                      مثبّت
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  {item.content}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void updateAnnouncement(item.id, {
                      is_pinned: !item.is_pinned,
                    })
                  }
                  className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] hover:text-[#D97706] dark:hover:text-[#F59E0B]"
                  title={item.is_pinned ? "إلغاء التثبيت" : "تثبيت"}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => loadForEdit(item)}
                  className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
                  title="تعديل"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteAnnouncement(item.id);
                    onNotice("تم حذف الإعلان.");
                  }}
                  className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] hover:text-rose-500"
                  title="حذف"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
