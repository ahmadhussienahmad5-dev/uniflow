"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";
import type { StaffMemberItem } from "@/components/staff/AdminStaffManager";
import type {
  ProgramOption,
  TermOption,
} from "@/components/staff/CoordinatorExcelImporter";

export interface CourseSectionItem {
  id: string;
  course_id: string;
  term_id: string;
  section_type: string;
  target_group: string;
  lecturer_user_id: string | null;
  lecturer_name: string;
  room: string;
  day_of_week: number | null;
  start_time: string | null;
  end_time: string | null;
  course_code: string;
  course_name: string;
  program_id: string | null;
  term_name: string;
  term_is_active?: boolean;
  enrollments_count?: number;
}

const SECTION_TYPE_AR: Record<string, string> = {
  theory: "نظري",
  practical: "عملي",
  tutorial: "تمارين",
  remedial: "تكميلي",
  activity: "نشاط",
};

const DAY_NAMES_AR: Record<number, string> = {
  0: "الأحد",
  1: "الإثنين",
  2: "الثلاثاء",
  3: "الأربعاء",
  4: "الخميس",
  5: "الجمعة",
  6: "السبت",
};

interface AdminSectionAssignmentManagerProps {
  sections: CourseSectionItem[];
  staff: StaffMemberItem[];
  terms: TermOption[];
  programs: ProgramOption[];
  selectedTermId: string;
  selectedProgramId: string;
  onTermChange: (termId: string) => void;
  onProgramChange: (programId: string) => void;
  onRefresh: () => void;
}

export function AdminSectionAssignmentManager({
  sections,
  staff,
  terms,
  programs,
  selectedTermId,
  selectedProgramId,
  onTermChange,
  onProgramChange,
  onRefresh,
}: AdminSectionAssignmentManagerProps) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleAssignLecturer = async (
    sectionId: string,
    lecturerUserId: string
  ) => {
    setSavingId(sectionId);
    setFeedback(null);
    const chosen = staff.find((m) => m.user_id === lecturerUserId);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/admin/sections",
        {
          method: "PATCH",
          body: {
            sectionId,
            lecturerUserId: lecturerUserId || null,
            lecturerName: chosen?.display_name || undefined,
          },
        }
      );

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: res.error ?? "تعذر إسناد الشعبة للدكتور.",
        });
        return;
      }

      setFeedback({
        type: "success",
        text: res.data?.message ?? "تم تحديث إسناد الشعبة بنجاح.",
      });
      onRefresh();
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
            <BookOpenCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold">
              إسناد المقررات والشعب لأعضاء هيئة التدريس ({sections.length})
            </h3>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              ربط كل شعبة (`course_sections.lecturer_user_id`) بحساب الدكتور لتمكينه من فتح جلسات التحضير.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedTermId}
            onChange={(e) => onTermChange(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="">كل الفصول</option>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={selectedProgramId}
            onChange={(e) => onProgramChange(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="">كل البرامج</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.program_name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onRefresh}
            className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF]"
            title="تحديث الشعب"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
        <table className="w-full text-xs text-right">
          <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
            <tr>
              <th className="p-3">المقرر</th>
              <th className="p-3">النوع والمجموعة</th>
              <th className="p-3">الموعد والقاعة</th>
              <th className="p-3">الاسم من الجدول</th>
              <th className="p-3">حساب الدكتور المسند</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {sections.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="p-8 text-center text-[#475569] dark:text-[#94A3B8]"
                >
                  لا توجد شعب مستوردة لهذا الفصل بعد. استخدم أداة «استيراد الإكسل
                  الموحّد» في لوحة منسق التخصص لإضافة المقررات والشعب.
                </td>
              </tr>
            ) : (
              sections.map((sec) => (
                <tr key={sec.id}>
                  <td className="p-3">
                    <p className="font-bold">{sec.course_name}</p>
                    <p
                      dir="ltr"
                      className="text-[10px] font-mono text-[#475569] dark:text-[#94A3B8]"
                    >
                      {sec.course_code}
                    </p>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded-md bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] font-bold text-[10px]">
                      {SECTION_TYPE_AR[sec.section_type] ?? sec.section_type}
                    </span>{" "}
                    <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] font-bold text-[10px]">
                      {sec.target_group || "الكل"}
                    </span>
                    {typeof sec.enrollments_count === "number" && (
                      <span className="ms-1.5 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px]">
                        {sec.enrollments_count} طالب
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-[#475569] dark:text-[#94A3B8]">
                    {sec.day_of_week !== null
                      ? DAY_NAMES_AR[sec.day_of_week] ?? ""
                      : "—"}
                    {sec.start_time ? ` • ${sec.start_time.slice(0, 5)}` : ""}
                    {sec.room ? ` (${sec.room})` : ""}
                  </td>
                  <td className="p-3">{sec.lecturer_name || "—"}</td>
                  <td className="p-3">
                    <select
                      disabled={savingId === sec.id}
                      value={sec.lecturer_user_id ?? ""}
                      onChange={(e) =>
                        void handleAssignLecturer(sec.id, e.target.value)
                      }
                      className="w-full min-w-[200px] px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF]"
                    >
                      <option value="">— غير مسند بعد —</option>
                      {staff.map((m) => (
                        <option key={m.user_id} value={m.user_id}>
                          {m.display_name || m.email} ({m.role})
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
