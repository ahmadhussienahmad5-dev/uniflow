"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Megaphone,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";
import type { StaffRole } from "@/lib/attendance-auth";

interface AvailableSection {
  id: string;
  course_code: string;
  course_name: string;
  section_type: string;
  target_group: string;
}

interface StaffAnnouncementItem {
  id: string;
  title: string;
  body: string;
  category: "exam" | "announcement" | "schedule_change" | "urgent";
  target_scope: "all_m1" | "group_A" | "group_B" | "section";
  section_id: string | null;
  section_label: string | null;
  exam_date: string | null;
  is_pinned: boolean;
  author_name: string;
  author_role: "super_admin" | "coordinator" | "lecturer";
  created_at: string;
  can_manage: boolean;
}

const CATEGORY_META: Record<
  StaffAnnouncementItem["category"],
  { label: string; cls: string }
> = {
  exam: {
    label: "خبر اختبار",
    cls: "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] dark:border-[#F59E0B]/30",
  },
  urgent: {
    label: "عاجل",
    cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35",
  },
  schedule_change: {
    label: "تعديل جدول",
    cls: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30",
  },
  announcement: {
    label: "إعلان عام",
    cls: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#60A5FA] dark:border-[#3B82F6]/30",
  },
};

const SCOPE_LABELS: Record<StaffAnnouncementItem["target_scope"], string> = {
  all_m1: "كل دفعة م1",
  group_A: "مجموعة العملي A",
  group_B: "مجموعة العملي B",
  section: "شعبة محددة",
};

const AUTHOR_ROLE_BADGE: Record<StaffAnnouncementItem["author_role"], string> = {
  super_admin: "إدارة النظام",
  coordinator: "منسق التخصص",
  lecturer: "أستاذ المادة",
};

export function StaffAnnouncementsManager({ role }: { role: StaffRole }) {
  const [announcements, setAnnouncements] = useState<StaffAnnouncementItem[]>([]);
  const [sections, setSections] = useState<AvailableSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] =
    useState<StaffAnnouncementItem["category"]>("exam");
  const [targetScope, setTargetScope] = useState<
    StaffAnnouncementItem["target_scope"]
  >(role === "lecturer" ? "section" : "all_m1");
  const [sectionId, setSectionId] = useState("");
  const [examDate, setExamDate] = useState("");
  const [isPinned, setIsPinned] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await staffFetch<{
      announcements: StaffAnnouncementItem[];
      availableSections: AvailableSection[];
    }>("/api/staff/announcements");
    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? "تعذر تحميل الإعلانات.");
    } else {
      setAnnouncements(res.data.announcements ?? []);
      const avail = res.data.availableSections ?? [];
      setSections(avail);
      if (role === "lecturer" && avail.length > 0) {
        setSectionId((prev) => prev || avail[0].id);
      }
    }
    setLoading(false);
  }, [role]);

  useEffect(() => {
    let active = true;
    void staffFetch<{
      announcements: StaffAnnouncementItem[];
      availableSections: AvailableSection[];
    }>("/api/staff/announcements").then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? "تعذر تحميل الإعلانات.");
      } else {
        setAnnouncements(res.data.announcements ?? []);
        const avail = res.data.availableSections ?? [];
        setSections(avail);
        if (role === "lecturer" && avail.length > 0) {
          setSectionId(avail[0].id);
        }
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [role]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await staffFetch<{ message?: string }>(
        "/api/staff/announcements",
        {
          method: "POST",
          body: {
            title,
            body,
            category,
            targetScope: role === "lecturer" ? "section" : targetScope,
            sectionId:
              role === "lecturer" || targetScope === "section"
                ? sectionId
                : null,
            examDate: examDate ? new Date(examDate).toISOString() : null,
            isPinned,
          },
        }
      );
      if (!res.ok) {
        setErrorMsg(res.error ?? "تعذر نشر الإعلان.");
        return;
      }
      setSuccessMsg(res.data?.message ?? "تم نشر الإعلان بنجاح.");
      setTitle("");
      setBody("");
      setExamDate("");
      setIsPinned(false);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (item: StaffAnnouncementItem) => {
    setErrorMsg(null);
    const res = await staffFetch("/api/staff/announcements", {
      method: "PATCH",
      body: { id: item.id, isPinned: !item.is_pinned },
    });
    if (!res.ok) {
      setErrorMsg(res.error ?? "تعذر تحديث التثبيت.");
      return;
    }
    await loadData();
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    const res = await staffFetch(
      `/api/staff/announcements?id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      setErrorMsg(res.error ?? "تعذر حذف الإعلان.");
      return;
    }
    setSuccessMsg("تم حذف الإعلان بنجاح.");
    await loadData();
  };

  return (
    <div className="space-y-5">
      {/* نموذج نشر خبر اختبار أو إعلان */}
      <form
        onSubmit={handlePublish}
        className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D97706]/15 text-[#D97706] dark:text-[#F59E0B] flex items-center justify-center">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                نشر خبر اختبار أو إعلان رسمي للطلبة
              </h3>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                {role === "lecturer"
                  ? "يظهر إعلانك لطلبة الشعبة المسندة إليك بشارة «أستاذ المادة»."
                  : "يظهر الإعلان فوراً في الصفحة الرئيسية وصفحة الحضور للطلبة المستهدفين."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold hover:border-[#1E40AF]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>تحديث</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
              عنوان الإعلان / الاختبار
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: موعد الاختبار النصفي لمقرر تصميم الويب"
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                التصنيف
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(
                    e.target.value as StaffAnnouncementItem["category"]
                  )
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
              >
                <option value="exam">خبر اختبار</option>
                <option value="announcement">إعلان عام</option>
                <option value="schedule_change">تعديل جدول</option>
                <option value="urgent">عاجل</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                النطاق المستهدف
              </label>
              <select
                value={role === "lecturer" ? "section" : targetScope}
                disabled={role === "lecturer"}
                onChange={(e) =>
                  setTargetScope(
                    e.target.value as StaffAnnouncementItem["target_scope"]
                  )
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none disabled:opacity-70"
              >
                {role !== "lecturer" && (
                  <>
                    <option value="all_m1">كل دفعة م1</option>
                    <option value="group_A">مجموعة العملي A</option>
                    <option value="group_B">مجموعة العملي B</option>
                  </>
                )}
                <option value="section">شعبة محددة</option>
              </select>
            </div>
          </div>
        </div>

        {(role === "lecturer" || targetScope === "section") && (
          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
              اختر الشعبة الدراسية
            </label>
            <select
              required
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
            >
              <option value="">— اختر الشعبة —</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.course_name} ({s.target_group || s.section_type})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
            التفاصيل
          </label>
          <textarea
            required
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="اكتب تفاصيل الاختبار، القاعة، المنهج المطلوب، أو التعليمات للطلبة..."
            className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
                موعد الاختبار (اختياري):
              </label>
              <input
                type="datetime-local"
                dir="ltr"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="rounded accent-[#1E40AF]"
              />
              <span>تثبيت الإعلان بالأعلى</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-xs font-bold disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>نشر الإعلان الآن</span>
          </button>
        </div>
      </form>

      {/* قائمة الإعلانات المنشورة */}
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-3">
        <h4 className="text-sm font-bold">
          الإعلانات المنشورة ({announcements.length})
        </h4>

        {loading ? (
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] py-4 text-center">
            جارٍ تحميل الإعلانات...
          </p>
        ) : announcements.length === 0 ? (
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] py-6 text-center">
            لا توجد إعلانات منشورة بعد.
          </p>
        ) : (
          <div className="space-y-3">
            {announcements.map((item) => {
              const meta = CATEGORY_META[item.category];
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.cls}`}
                      >
                        {meta.label}
                      </span>
                      {item.is_pinned && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#60A5FA] text-[10px] font-bold">
                          <Pin className="w-3 h-3" /> مثبّت
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-[#E2E8F0]/70 dark:bg-[#1E293B] text-[10px] font-semibold">
                        {item.section_label ?? SCOPE_LABELS[item.target_scope]}
                      </span>
                      <span className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                        بواسطة: <strong>{item.author_name}</strong> (
                        {AUTHOR_ROLE_BADGE[item.author_role]})
                      </span>
                    </div>

                    {item.can_manage && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(item)}
                          className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF] text-xs"
                          title={item.is_pinned ? "إلغاء التثبيت" : "تثبيت"}
                        >
                          {item.is_pinned ? (
                            <PinOff className="w-3.5 h-3.5 text-[#D97706]" />
                          ) : (
                            <Pin className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          className="p-1.5 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs"
                          title="حذف الإعلان"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <h5 className="text-sm font-bold">{item.title}</h5>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] whitespace-pre-line leading-relaxed">
                    {item.body}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#64748B] pt-1">
                    <span>
                      نُشر:{" "}
                      {new Date(item.created_at).toLocaleString("ar-YE", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                    {item.exam_date && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#D97706] dark:text-[#F59E0B]">
                        <CalendarClock className="w-3 h-3" />
                        موعد الاختبار:{" "}
                        {new Date(item.exam_date).toLocaleString("ar-YE", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
