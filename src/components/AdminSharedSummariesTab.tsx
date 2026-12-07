"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Trash2,
  User,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import type { SharedSummary } from "@/types/uniflow";

const MarkdownRenderer = dynamic(
  () => import("@/components/MarkdownRenderer").then((m) => m.MarkdownRenderer),
  {
    loading: () => (
      <div className="h-20 rounded-xl bg-slate-200/60 dark:bg-slate-800/50 animate-pulse" />
    ),
  }
);

export function AdminSharedSummariesTab({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const {
    sharedSummaries,
    approveSharedSummary,
    rejectSharedSummary,
    refreshSharedSummaries,
  } = useUniFlow();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [filterView, setFilterView] = useState<"pending" | "approved">("pending");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pendingSummaries = useMemo(
    () => sharedSummaries.filter((s) => s.status === "pending"),
    [sharedSummaries]
  );

  const approvedSummaries = useMemo(
    () => sharedSummaries.filter((s) => s.status === "approved"),
    [sharedSummaries]
  );

  const visibleList =
    filterView === "pending" ? pendingSummaries : approvedSummaries;

  const handleApprove = async (summary: SharedSummary) => {
    setBusyId(summary.id);
    setErrorMsg(null);
    try {
      await approveSharedSummary(summary.id);
      onNotice(`تمت الموافقة على ملخص «${summary.title}» ونشره للدفعة.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّرت الموافقة على الملخص."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (summary: SharedSummary) => {
    setBusyId(summary.id);
    setErrorMsg(null);
    try {
      await rejectSharedSummary(summary.id);
      onNotice(`تم رفض وحذف ملخص «${summary.title}».`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر رفض أو حذف الملخص."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>مراجعة ملخصات الدفعة</span>
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            راجع ملخصات الطلاب المرسلة ووافق على نشرها في بنك ملخصات الدفعة أو ارفضها.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
            <button
              type="button"
              onClick={() => setFilterView("pending")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                filterView === "pending"
                  ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                  : "text-[#475569] dark:text-[#94A3B8]"
              }`}
            >
              قيد المراجعة ({pendingSummaries.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterView("approved")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                filterView === "approved"
                  ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                  : "text-[#475569] dark:text-[#94A3B8]"
              }`}
            >
              المنشورة ({approvedSummaries.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => void refreshSharedSummaries()}
            className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-bold hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
          >
            تحديث
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      {visibleList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E8F0] dark:border-[#1E293B] p-10 text-center space-y-2">
          <FileText className="w-9 h-9 text-[#475569] dark:text-[#94A3B8] mx-auto" />
          <p className="text-sm font-bold">
            {filterView === "pending"
              ? "لا توجد ملخصات معلّقة بانتظار المراجعة حالياً."
              : "لا توجد ملخصات منشورة في البنك بعد."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleList.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                        <BookOpen className="w-3 h-3" />
                        {item.course_name || "مادة عامة"}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          item.status === "approved"
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]"
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {item.status === "approved" ? "معتمد ومنشور" : "بانتظار الموافقة"}
                      </span>
                    </div>

                    <h3 className="text-base font-bold">{item.title}</h3>

                    <div className="flex items-center gap-3 text-xs text-[#475569] dark:text-[#94A3B8] flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5" />
                        {item.author_name || "طالب"}
                      </span>
                      <span>
                        {new Date(item.created_at).toLocaleString("ar-SA", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === "pending" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprove(item)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>موافقة ونشر</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleReject(item)}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>{item.status === "pending" ? "رفض وحذف" : "حذف"}</span>
                    </button>
                  </div>
                </div>

                {item.image_url && (
                  <div className="rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] max-w-md">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.image_url}
                      alt={item.title}
                      className="w-full max-h-64 object-contain"
                    />
                  </div>
                )}

                <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-4 max-h-72 overflow-y-auto">
                  <MarkdownRenderer content={item.content} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
