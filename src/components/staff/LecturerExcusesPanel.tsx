"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";

interface LecturerExcuseItem {
  id: string;
  student_id: string;
  student_name: string;
  theory_group: string;
  practical_group: string;
  section_id: string;
  session_id: string | null;
  course_code: string;
  course_name: string;
  section_type: string;
  target_group: string;
  session_title: string | null;
  lecture_date: string;
  reason_text: string;
  attachment_url: string | null;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export function LecturerExcusesPanel({
  onPendingCountChange,
}: {
  onPendingCountChange?: (count: number) => void;
}) {
  const [excuses, setExcuses] = useState<LecturerExcuseItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("pending");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [reviewingItem, setReviewingItem] = useState<{
    excuse: LecturerExcuseItem;
    decision: "approved" | "rejected";
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [saving, setSaving] = useState(false);

  const loadExcuses = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await staffFetch<{
      excuses: LecturerExcuseItem[];
      pendingCount: number;
    }>("/api/staff/lecturer/excuses");
    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? "تعذر تحميل طلبات الأعذار.");
    } else {
      setExcuses(res.data.excuses ?? []);
      onPendingCountChange?.(res.data.pendingCount ?? 0);
    }
    setLoading(false);
  }, [onPendingCountChange]);

  useEffect(() => {
    let active = true;
    void staffFetch<{
      excuses: LecturerExcuseItem[];
      pendingCount: number;
    }>("/api/staff/lecturer/excuses").then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? "تعذر تحميل طلبات الأعذار.");
      } else {
        setExcuses(res.data.excuses ?? []);
        onPendingCountChange?.(res.data.pendingCount ?? 0);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [onPendingCountChange]);

  const handleDecisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingItem) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await staffFetch<{ message?: string }>(
        "/api/staff/lecturer/excuses",
        {
          method: "PATCH",
          body: {
            excuseId: reviewingItem.excuse.id,
            decision: reviewingItem.decision,
            reviewNote,
          },
        }
      );
      if (!res.ok) {
        setErrorMsg(res.error ?? "تعذر حفظ القرار.");
        return;
      }
      setSuccessMsg(res.data?.message ?? "تم حفظ القرار بنجاح.");
      setReviewingItem(null);
      setReviewNote("");
      await loadExcuses();
    } finally {
      setSaving(false);
    }
  };

  const filtered =
    statusFilter === "all"
      ? excuses
      : excuses.filter((e) => e.status === statusFilter);

  return (
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D97706]/15 text-[#D97706] dark:text-[#F59E0B] flex items-center justify-center">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold">طلبات أعذار الطلبة</h3>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              قبول العذر يحوّل حالة الطالب في تلك الجلسة تلقائياً إلى «مستأذن» (لا يُحتسب ضمن الغياب).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as typeof statusFilter)
            }
            className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs font-semibold"
          >
            <option value="pending">قيد المراجعة</option>
            <option value="approved">مقبول (مستأذن)</option>
            <option value="rejected">مرفوض</option>
            <option value="all">الكل ({excuses.length})</option>
          </select>

          <button
            type="button"
            onClick={() => void loadExcuses()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <p className="text-xs text-center text-[#475569] dark:text-[#94A3B8] py-6">
          جارٍ تحميل طلبات الأعذار...
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-xs text-center text-[#475569] dark:text-[#94A3B8] py-8">
          لا توجد طلبات أعذار ضمن هذه الفئة حالياً.
        </p>
      ) : (
        <div className="space-y-3">
          {filtered.map((ex) => (
            <div
              key={ex.id}
              className="p-4 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">{ex.student_name}</span>
                    <span
                      className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]"
                      dir="ltr"
                    >
                      {ex.student_id}
                    </span>
                    <span className="text-[11px] font-semibold text-[#1E40AF] dark:text-[#60A5FA]">
                      {ex.course_name} ({ex.target_group || ex.section_type})
                    </span>
                  </div>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                    تاريخ المحاضرة: <strong>{ex.lecture_date}</strong>
                    {ex.session_title ? ` — ${ex.session_title}` : ""}
                  </p>
                </div>

                <div>
                  {ex.status === "pending" ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-[#B45309] dark:text-[#F59E0B] text-[10px] font-bold">
                      <Clock className="w-3 h-3" /> قيد المراجعة
                    </span>
                  ) : ex.status === "approved" ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> مقبول — مستأذن
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                      <XCircle className="w-3 h-3" /> مرفوض
                    </span>
                  )}
                </div>
              </div>

              <p className="text-xs leading-relaxed text-[#0F172A] dark:text-[#E2E8F0] bg-white dark:bg-[#131C31] p-3 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B]">
                {ex.reason_text}
              </p>

              {ex.attachment_url && (
                <a
                  href={ex.attachment_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E40AF] dark:text-[#60A5FA] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>عرض المرفق المرسل من الطالب</span>
                </a>
              )}

              {ex.review_note && (
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  رد الدكتور: <strong>{ex.review_note}</strong>
                </p>
              )}

              {ex.status === "pending" && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setReviewingItem({ excuse: ex, decision: "approved" });
                      setReviewNote("");
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>قبول العذر (تحويل لمستأذن)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReviewingItem({ excuse: ex, decision: "rejected" });
                      setReviewNote("");
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 text-xs font-bold"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>رفض العذر</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* نافذة تأكيد قبول/رفض العذر */}
      {reviewingItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleDecisionSubmit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] p-5 space-y-4"
          >
            <h4 className="text-sm font-bold">
              {reviewingItem.decision === "approved"
                ? "تأكيد قبول العذر وتحويل الحالة إلى «مستأذن»"
                : "تأكيد رفض العذر"}
            </h4>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              الطالب: <strong>{reviewingItem.excuse.student_name}</strong> (
              {reviewingItem.excuse.course_name} — {reviewingItem.excuse.lecture_date})
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {reviewingItem.decision === "rejected"
                  ? "سبب الرفض (إلزامي)"
                  : "ملاحظة الدكتور (اختياري)"}
              </label>
              <textarea
                rows={3}
                required={reviewingItem.decision === "rejected"}
                minLength={reviewingItem.decision === "rejected" ? 3 : 0}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={
                  reviewingItem.decision === "rejected"
                    ? "اكتب سبب رفض العذر ليظهر للطالب ويوثق في سجل التدقيق..."
                    : "مثال: تم قبول العذر الطبي وتحويل الحالة إلى مستأذن."
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewingItem(null)}
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-60 ${
                  reviewingItem.decision === "approved"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {reviewingItem.decision === "approved"
                    ? "تأكيد القبول"
                    : "تأكيد الرفض"}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
