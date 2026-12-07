"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bug,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Send,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { generateId } from "@/lib/utils";
import type {
  StudentFeedback,
  StudentFeedbackCategory,
} from "@/types/uniflow";

const DEMO_FEEDBACK_KEY = "uniflow_demo_feedback_v1";

export function StudentFeedbackCard() {
  const { userId, userEmail, userProfile, isDemoMode, isOfflineActive } =
    useUniFlow();
  const supabaseReady = isSupabaseConfigured();
  const supabase = useMemo(() => createClient(), []);

  const [category, setCategory] = useState<StudentFeedbackCategory>("bug");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [myFeedback, setMyFeedback] = useState<StudentFeedback[]>([]);

  const senderName =
    userProfile?.full_name?.trim() ||
    (userEmail ? userEmail.split("@")[0] : "طالب UniFlow");

  const loadMyFeedback = useCallback(async () => {
    if (!userId) return;

    if (!supabaseReady || !supabase || isDemoMode) {
      try {
        const raw = window.localStorage.getItem(DEMO_FEEDBACK_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as StudentFeedback[];
          setMyFeedback(
            Array.isArray(parsed)
              ? parsed.filter((item) => item.user_id === userId)
              : []
          );
        }
      } catch {
        // تجاهل
      }
      return;
    }

    if (isOfflineActive) return;

    try {
      const { data, error } = await supabase
        .from("student_feedback")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(10);

      if (!error && data) {
        setMyFeedback(data as StudentFeedback[]);
      }
    } catch {
      // تجاهل
    }
  }, [isDemoMode, isOfflineActive, supabase, supabaseReady, userId]);

  useEffect(() => {
    void loadMyFeedback();
  }, [loadMyFeedback]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanMessage = message.trim();
    if (cleanMessage.length < 5) {
      setErrorMsg("يرجى كتابة تفاصيل المشكلة أو الاقتراح (5 أحرف على الأقل).");
      return;
    }

    if (!userId) return;
    if (isOfflineActive) {
      setErrorMsg("إرسال البلاغات يتطلب اتصالاً بالإنترنت.");
      return;
    }

    setSubmitting(true);
    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        const created: StudentFeedback = {
          id: generateId(),
          user_id: userId,
          sender_name: senderName,
          category,
          message: cleanMessage,
          status: "open",
          created_at: new Date().toISOString(),
        };
        const raw = window.localStorage.getItem(DEMO_FEEDBACK_KEY);
        const existing: StudentFeedback[] = raw
          ? (JSON.parse(raw) as StudentFeedback[])
          : [];
        const updated = [created, ...(Array.isArray(existing) ? existing : [])];
        window.localStorage.setItem(DEMO_FEEDBACK_KEY, JSON.stringify(updated));
        setMyFeedback((prev) => [created, ...prev]);
        setMessage("");
        setSuccessMsg("تم إرسال رسالتك إلى فريق الإدارة بنجاح. شكراً لمساهمتك!");
        return;
      }

      const { data, error } = await supabase
        .from("student_feedback")
        .insert({
          user_id: userId,
          sender_name: senderName,
          category,
          message: cleanMessage,
          status: "open",
        })
        .select()
        .single();

      if (error) throw error;
      if (data) {
        setMyFeedback((prev) => [data as StudentFeedback, ...prev]);
      }
      setMessage("");
      setSuccessMsg("تم إرسال رسالتك إلى فريق الإدارة بنجاح. شكراً لمساهمتك!");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر إرسال البلاغ أو الاقتراح."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="md:col-span-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
          <MessageSquarePlus className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-sm font-bold">الإبلاغ عن مشكلة أو اقتراح ميزة</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            واجهت خللاً في التطبيق أو لديك فكرة لتحسينه؟ أرسلها مباشرة لمسؤول الدفعة.
          </p>
        </div>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-2.5 max-w-md">
          <button
            type="button"
            onClick={() => setCategory("bug")}
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
              category === "bug"
                ? "border-rose-500/50 bg-rose-500/15 text-rose-600 dark:text-rose-300"
                : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300"
            }`}
          >
            <Bug className="w-4 h-4" />
            <span>تبليغ عن خطأ</span>
          </button>

          <button
            type="button"
            onClick={() => setCategory("suggestion")}
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
              category === "suggestion"
                ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300"
            }`}
          >
            <Lightbulb className="w-4 h-4" />
            <span>اقتراح ميزة</span>
          </button>
        </div>

        <div>
          <textarea
            rows={3}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={
              category === "bug"
                ? "اشرح الخطأ الذي واجهته وأين ظهر..."
                : "اكتب فكرتك أو الميزة التي تقترح إضافتها..."
            }
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500 resize-none"
          />
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || isOfflineActive}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{submitting ? "جارٍ الإرسال..." : "إرسال"}</span>
          </button>
        </div>
      </form>

      {myFeedback.length > 0 && (
        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
          <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400">
            بلاغاتك واقتراحاتك السابقة
          </p>
          <div className="space-y-2">
            {myFeedback.slice(0, 4).map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-3 flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        item.category === "bug"
                          ? "bg-rose-500/15 text-rose-500"
                          : "bg-indigo-500/15 text-indigo-500"
                      }`}
                    >
                      {item.category === "bug" ? "خطأ تقني" : "اقتراح ميزة"}
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {new Intl.DateTimeFormat("ar-SA", {
                        dateStyle: "medium",
                      }).format(new Date(item.created_at))}
                    </span>
                  </div>
                  <p className="text-zinc-700 dark:text-zinc-200 leading-relaxed">
                    {item.message}
                  </p>
                </div>

                <span
                  className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    item.status === "resolved"
                      ? "bg-emerald-500/15 text-emerald-500"
                      : "bg-amber-500/15 text-amber-500"
                  }`}
                >
                  {item.status === "resolved" ? "تم الحل" : "جديد"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
