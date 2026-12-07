"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bug,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageSquareWarning,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { StudentFeedback, StudentFeedbackStatus } from "@/types/uniflow";

const DEMO_FEEDBACK_KEY = "uniflow_demo_feedback_v1";

export function AdminFeedbackTab({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const { isDemoMode } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();
  const supabase = useMemo(() => createClient(), []);

  const [items, setItems] = useState<StudentFeedback[]>([]);
  const [filter, setFilter] = useState<"all" | StudentFeedbackStatus>("open");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);

    if (!supabaseReady || !supabase || isDemoMode) {
      try {
        const raw = window.localStorage.getItem(DEMO_FEEDBACK_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as StudentFeedback[];
          setItems(Array.isArray(parsed) ? parsed : []);
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const { data, error } = await supabase
        .from("student_feedback")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setItems((data ?? []) as StudentFeedback[]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "تعذّر تحميل بلاغات واقتراحات الطلاب."
      );
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, supabase, supabaseReady]);

  useEffect(() => {
    void loadFeedback();
  }, [loadFeedback]);

  const openCount = useMemo(
    () => items.filter((i) => i.status === "open").length,
    [items]
  );
  const resolvedCount = useMemo(
    () => items.filter((i) => i.status === "resolved").length,
    [items]
  );

  const filteredItems = useMemo(() => {
    if (filter === "all") return items;
    return items.filter((i) => i.status === filter);
  }, [filter, items]);

  const handleToggleStatus = async (item: StudentFeedback) => {
    setBusyId(item.id);
    setErrorMsg(null);
    const nextStatus: StudentFeedbackStatus =
      item.status === "open" ? "resolved" : "open";

    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        const nextItems = items.map((i) =>
          i.id === item.id ? { ...i, status: nextStatus } : i
        );
        setItems(nextItems);
        window.localStorage.setItem(
          DEMO_FEEDBACK_KEY,
          JSON.stringify(nextItems)
        );
        onNotice(
          nextStatus === "resolved"
            ? "تم تعليم البلاغ كـ «تم الحل»."
            : "تمت إعادة فتح البلاغ."
        );
        return;
      }

      const { error } = await supabase
        .from("student_feedback")
        .update({ status: nextStatus })
        .eq("id", item.id);

      if (error) throw error;
      setItems((prev) =>
        prev.map((i) =>
          i.id === item.id ? { ...i, status: nextStatus } : i
        )
      );
      onNotice(
        nextStatus === "resolved"
          ? "تم تعليم البلاغ كـ «تم الحل»."
          : "تمت إعادة فتح البلاغ."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر تحديث حالة البلاغ."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setErrorMsg(null);

    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        const nextItems = items.filter((i) => i.id !== id);
        setItems(nextItems);
        window.localStorage.setItem(
          DEMO_FEEDBACK_KEY,
          JSON.stringify(nextItems)
        );
        onNotice("تم حذف البلاغ بنجاح.");
        return;
      }

      const { error } = await supabase
        .from("student_feedback")
        .delete()
        .eq("id", id);

      if (error) throw error;
      setItems((prev) => prev.filter((i) => i.id !== id));
      onNotice("تم حذف البلاغ بنجاح.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر حذف البلاغ."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] overflow-hidden">
      <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
            <MessageSquareWarning className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold">بلاغات الأخطاء واقتراحات الطلاب</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              تابع ملاحظات الطلاب التقنية واقتراحاتهم وعلّمها كـ «تم الحل» بعد المعالجة.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setFilter("open")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              filter === "open"
                ? "bg-indigo-600 text-white"
                : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            جديد ({openCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter("resolved")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              filter === "resolved"
                ? "bg-indigo-600 text-white"
                : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            تم الحل ({resolvedCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              filter === "all"
                ? "bg-indigo-600 text-white"
                : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            الكل ({items.length})
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="m-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-zinc-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>جارٍ تحميل البلاغات والاقتراحات...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-8 text-center text-xs text-zinc-500">
          لا توجد عناصر ضمن هذا التصنيف حالياً.
        </div>
      ) : (
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      item.category === "bug"
                        ? "bg-rose-500/15 text-rose-500"
                        : "bg-indigo-500/15 text-indigo-500"
                    }`}
                  >
                    {item.category === "bug" ? (
                      <Bug className="w-3 h-3" />
                    ) : (
                      <Lightbulb className="w-3 h-3" />
                    )}
                    <span>
                      {item.category === "bug" ? "تبليغ عن خطأ" : "اقتراح ميزة"}
                    </span>
                  </span>

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      item.status === "resolved"
                        ? "bg-emerald-500/15 text-emerald-500"
                        : "bg-amber-500/15 text-amber-500"
                    }`}
                  >
                    {item.status === "resolved" ? "تم الحل" : "جديد"}
                  </span>

                  <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                    {item.sender_name || "طالب"}
                  </span>

                  <span className="text-[11px] text-zinc-500">
                    {new Intl.DateTimeFormat("ar-SA", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(item.created_at))}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {item.message}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleToggleStatus(item)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors ${
                    item.status === "open"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20"
                      : "border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20"
                  }`}
                >
                  {item.status === "open" ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>تم الحل</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>إعادة فتح</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleDelete(item.id)}
                  className="px-3 py-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
