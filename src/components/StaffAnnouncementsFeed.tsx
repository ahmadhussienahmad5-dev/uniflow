"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Megaphone,
  Pin,
  UserCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { resolveApiEndpoint } from "@/lib/capacitor-native";

interface StudentStaffAnnouncement {
  id: string;
  title: string;
  body: string;
  category: "exam" | "announcement" | "schedule_change" | "urgent";
  target_scope: "all_m1" | "group_A" | "group_B" | "section";
  section_label: string | null;
  exam_date: string | null;
  is_pinned: boolean;
  author_name: string;
  author_role: "super_admin" | "coordinator" | "lecturer";
  created_at: string;
}

const CAT_BADGE: Record<
  StudentStaffAnnouncement["category"],
  { label: string; badge: string; border: string }
> = {
  exam: {
    label: "خبر اختبار",
    badge:
      "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] dark:border-[#F59E0B]/30",
    border:
      "border-[#FDE68A] dark:border-[#F59E0B]/30 bg-[#FEF3C7]/30 dark:bg-[rgba(245,158,11,0.06)]",
  },
  urgent: {
    label: "عاجل",
    badge:
      "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35",
    border: "border-rose-500/35 bg-rose-500/[0.04]",
  },
  schedule_change: {
    label: "تعديل جدول",
    badge:
      "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
    border: "border-purple-500/25 bg-purple-500/[0.03]",
  },
  announcement: {
    label: "إعلان رسمي",
    badge:
      "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#60A5FA] dark:border-[#3B82F6]/30",
    border: "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120]",
  },
};

const ROLE_LABEL: Record<StudentStaffAnnouncement["author_role"], string> = {
  super_admin: "إدارة النظام",
  coordinator: "منسق التخصص",
  lecturer: "أستاذ المادة",
};

export function StaffAnnouncementsFeed({ compact = false }: { compact?: boolean }) {
  const [items, setItems] = useState<StudentStaffAnnouncement[]>([]);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const load = async () => {
      try {
        const supabase = createClient();
        const token = supabase
          ? (await supabase.auth.getSession()).data.session?.access_token
          : null;
        if (!token) return;
        const res = await fetch(resolveApiEndpoint("/api/announcements"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          announcements?: StudentStaffAnnouncement[];
        };
        if (active && Array.isArray(data.announcements)) {
          setItems(data.announcements);
        }
      } catch {
        // ignore quietly on offline mode
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (items.length === 0) return null;

  const limit = compact ? 2 : 3;
  const visible = showAll ? items : items.slice(0, limit);

  return (
    <section
      aria-label="أخبار الاختبارات وإعلانات الكادر الأكاديمي"
      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#D97706]/15 text-[#D97706] dark:text-[#F59E0B] flex items-center justify-center">
            <Megaphone className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold">
              أخبار الاختبارات وإعلانات الكادر الأكاديمي
            </h2>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              تنبيهات رسمية مباشرة من منسق التخصص وأساتذة المقررات
            </p>
          </div>
        </div>

        {items.length > limit && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] px-2.5 py-1 text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF]"
          >
            {showAll ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>عرض أقل</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>عرض الكل ({items.length})</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visible.map((item) => {
          const meta = CAT_BADGE[item.category];
          return (
            <article
              key={item.id}
              className={`rounded-xl border p-3.5 space-y-2 ${meta.border}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}
                  >
                    {item.category === "urgent" ? (
                      <AlertCircle className="w-3 h-3" />
                    ) : null}
                    {meta.label}
                  </span>

                  {item.is_pinned && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#60A5FA] px-2 py-0.5 text-[10px] font-bold">
                      <Pin className="w-3 h-3" /> مثبّت
                    </span>
                  )}

                  {item.section_label && (
                    <span className="rounded-full bg-white/80 dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] px-2 py-0.5 text-[10px] font-semibold">
                      {item.section_label}
                    </span>
                  )}
                </div>

                <span className="text-[10px] text-[#64748B]">
                  {new Date(item.created_at).toLocaleDateString("ar-YE")}
                </span>
              </div>

              <h3 className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {item.title}
              </h3>

              <p className="text-xs text-[#475569] dark:text-[#CBD5E1] whitespace-pre-line leading-relaxed">
                {item.body}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px]">
                <span className="inline-flex items-center gap-1 font-semibold text-[#1E40AF] dark:text-[#60A5FA]">
                  <UserCheck className="w-3 h-3" />
                  <span>
                    {item.author_name} — {ROLE_LABEL[item.author_role]}
                  </span>
                </span>

                {item.exam_date && (
                  <span className="inline-flex items-center gap-1 font-bold text-[#B45309] dark:text-[#F59E0B]">
                    <CalendarClock className="w-3 h-3" />
                    {new Date(item.exam_date).toLocaleString("ar-YE", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
