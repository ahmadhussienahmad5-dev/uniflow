"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Unlock,
  Vote,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { generateId } from "@/lib/utils";
import type {
  BatchPoll,
  BatchPollOption,
  BatchPollVote,
  ScheduleGroup,
} from "@/types/uniflow";

const DEMO_POLLS_KEY = "uniflow_demo_polls_v1";

function normalizeOptions(raw: unknown): BatchPollOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (typeof item === "object" && item !== null) {
        const obj = item as { id?: unknown; label?: unknown };
        const label = String(obj.label ?? "").trim();
        if (!label) return null;
        return {
          id: String(obj.id ?? `opt_${idx + 1}`),
          label,
        };
      }
      return null;
    })
    .filter((o): o is BatchPollOption => o !== null);
}

export function AdminPollsTab({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const { userId, isDemoMode } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();
  const supabase = useMemo(() => createClient(), []);

  const [polls, setPolls] = useState<BatchPoll[]>([]);
  const [votes, setVotes] = useState<BatchPollVote[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [question, setQuestion] = useState("");
  const [optionInputs, setOptionInputs] = useState<string[]>(["", ""]);
  const [targetGroup, setTargetGroup] = useState<ScheduleGroup>("all");

  const loadAllPolls = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    if (!supabaseReady || !supabase || isDemoMode) {
      try {
        const raw = window.localStorage.getItem(DEMO_POLLS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            polls?: BatchPoll[];
            votes?: BatchPollVote[];
          };
          setPolls(Array.isArray(parsed.polls) ? parsed.polls : []);
          setVotes(Array.isArray(parsed.votes) ? parsed.votes : []);
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const [pollsRes, votesRes] = await Promise.all([
        supabase
          .from("batch_polls")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("batch_poll_votes").select("*"),
      ]);

      if (pollsRes.error) throw pollsRes.error;
      if (votesRes.error) throw votesRes.error;

      setPolls(
        ((pollsRes.data ?? []) as BatchPoll[]).map((p) => ({
          ...p,
          options: normalizeOptions(p.options),
        }))
      );
      setVotes((votesRes.data ?? []) as BatchPollVote[]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر تحميل التصويتات."
      );
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, supabase, supabaseReady]);

  useEffect(() => {
    void loadAllPolls();
  }, [loadAllPolls]);

  const handleAddOptionField = () => {
    if (optionInputs.length >= 8) return;
    setOptionInputs((prev) => [...prev, ""]);
  };

  const handleRemoveOptionField = (idx: number) => {
    if (optionInputs.length <= 2) return;
    setOptionInputs((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanQuestion = question.trim();
    const cleanOptions = optionInputs
      .map((o) => o.trim())
      .filter(Boolean)
      .map((label, idx) => ({
        id: `opt_${idx + 1}_${Date.now().toString(36)}`,
        label,
      }));

    if (!cleanQuestion) {
      setErrorMsg("أدخل نص سؤال التصويت.");
      return;
    }
    if (cleanOptions.length < 2) {
      setErrorMsg("أدخل خيارين على الأقل للتصويت.");
      return;
    }

    setCreating(true);
    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        const created: BatchPoll = {
          id: generateId(),
          question: cleanQuestion,
          options: cleanOptions,
          target_group: targetGroup,
          is_closed: false,
          created_by: userId,
          created_at: new Date().toISOString(),
        };
        const nextPolls = [created, ...polls];
        setPolls(nextPolls);
        window.localStorage.setItem(
          DEMO_POLLS_KEY,
          JSON.stringify({ polls: nextPolls, votes })
        );
        setQuestion("");
        setOptionInputs(["", ""]);
        setTargetGroup("all");
        onNotice("تم نشر التصويت الجديد للدفعة بنجاح.");
        return;
      }

      const { data, error } = await supabase
        .from("batch_polls")
        .insert({
          question: cleanQuestion,
          options: cleanOptions,
          target_group: targetGroup,
          is_closed: false,
          created_by: userId,
        })
        .select()
        .single();

      if (error) throw error;
      if (data) {
        const created = {
          ...(data as BatchPoll),
          options: normalizeOptions((data as BatchPoll).options),
        };
        setPolls((prev) => [created, ...prev]);
      }
      setQuestion("");
      setOptionInputs(["", ""]);
      setTargetGroup("all");
      onNotice("تم نشر التصويت الجديد للدفعة بنجاح.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر إنشاء التصويت الجديد."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleToggleClose = async (poll: BatchPoll) => {
    setBusyId(poll.id);
    setErrorMsg(null);
    const nextClosed = !poll.is_closed;

    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        const nextPolls = polls.map((p) =>
          p.id === poll.id ? { ...p, is_closed: nextClosed } : p
        );
        setPolls(nextPolls);
        window.localStorage.setItem(
          DEMO_POLLS_KEY,
          JSON.stringify({ polls: nextPolls, votes })
        );
        onNotice(nextClosed ? "تم إغلاق التصويت." : "تمت إعادة فتح التصويت.");
        return;
      }

      const { error } = await supabase
        .from("batch_polls")
        .update({ is_closed: nextClosed })
        .eq("id", poll.id);

      if (error) throw error;
      setPolls((prev) =>
        prev.map((p) =>
          p.id === poll.id ? { ...p, is_closed: nextClosed } : p
        )
      );
      onNotice(nextClosed ? "تم إغلاق التصويت." : "تمت إعادة فتح التصويت.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر تحديث حالة التصويت."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    setBusyId(pollId);
    setErrorMsg(null);

    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        const nextPolls = polls.filter((p) => p.id !== pollId);
        const nextVotes = votes.filter((v) => v.poll_id !== pollId);
        setPolls(nextPolls);
        setVotes(nextVotes);
        window.localStorage.setItem(
          DEMO_POLLS_KEY,
          JSON.stringify({ polls: nextPolls, votes: nextVotes })
        );
        onNotice("تم حذف التصويت نهائياً.");
        return;
      }

      const { error } = await supabase
        .from("batch_polls")
        .delete()
        .eq("id", pollId);

      if (error) throw error;
      setPolls((prev) => prev.filter((p) => p.id !== pollId));
      setVotes((prev) => prev.filter((v) => v.poll_id !== pollId));
      onNotice("تم حذف التصويت نهائياً.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر حذف التصويت."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* نموذج إنشاء تصويت جديد */}
      <form
        onSubmit={(e) => void handleCreatePoll(e)}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
              <Vote className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">إنشاء تصويت جديد للدفعة</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                يظهر التصويت النشط مباشرةً للطلاب في الصفحة الرئيسية مع نتائج لحظية.
              </p>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
            {errorMsg}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold mb-1.5">
            سؤال التصويت
          </label>
          <input
            type="text"
            required
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="مثال: ما الموعد الأنسب لتعويض محاضرة الخوارزميات؟"
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold">خيارات التصويت</label>
            <button
              type="button"
              disabled={optionInputs.length >= 8}
              onClick={handleAddOptionField}
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-500 hover:text-indigo-400 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة خيار</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {optionInputs.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  value={opt}
                  onChange={(e) =>
                    setOptionInputs((prev) =>
                      prev.map((v, i) => (i === idx ? e.target.value : v))
                    )
                  }
                  placeholder={`الخيار ${idx + 1}`}
                  className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none focus:border-indigo-500"
                />
                {optionInputs.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOptionField(idx)}
                    className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-400 hover:text-rose-500"
                    aria-label="حذف الخيار"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
          <div className="sm:w-64">
            <label className="block text-xs font-semibold mb-1.5">
              المجموعة المستهدفة
            </label>
            <select
              value={targetGroup}
              onChange={(e) => setTargetGroup(e.target.value as ScheduleGroup)}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none focus:border-indigo-500"
            >
              <option value="all">جميع طلاب الدفعة (A + B)</option>
              <option value="A">مجموعة A فقط</option>
              <option value="B">مجموعة B فقط</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            {creating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>{creating ? "جارٍ النشر..." : "نشر التصويت"}</span>
          </button>
        </div>
      </form>

      {/* قائمة التصويتات الحالية */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-bold">التصويتات المنشورة</h2>
          </div>
          <span className="text-xs text-zinc-500">{polls.length} تصويت</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-zinc-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>جارٍ تحميل التصويتات...</span>
          </div>
        ) : polls.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            لا توجد تصويتات منشورة بعد. أنشئ أول تصويت من النموذج أعلاه.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {polls.map((poll) => {
              const pollVotes = votes.filter((v) => v.poll_id === poll.id);
              const totalVotes = pollVotes.length;

              return (
                <div key={poll.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold">{poll.question}</h3>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            poll.is_closed
                              ? "bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                              : "bg-emerald-500/15 text-emerald-500"
                          }`}
                        >
                          {poll.is_closed ? "مغلق" : "نشط"}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500">
                          {poll.target_group === "all"
                            ? "الكل"
                            : `مجموعة ${poll.target_group}`}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        إجمالي الأصوات: {totalVotes}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === poll.id}
                        onClick={() => void handleToggleClose(poll)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors ${
                          poll.is_closed
                            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20"
                            : "border-amber-500/35 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20"
                        }`}
                      >
                        {poll.is_closed ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>إعادة فتح</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>إغلاق التصويت</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={busyId === poll.id}
                        onClick={() => void handleDeletePoll(poll.id)}
                        className="px-3 py-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {poll.options.map((opt) => {
                      const count = pollVotes.filter(
                        (v) => v.option_id === opt.id
                      ).length;
                      const pct =
                        totalVotes > 0
                          ? Math.round((count / totalVotes) * 100)
                          : 0;

                      return (
                        <div
                          key={opt.id}
                          className="relative overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-3 py-2 flex items-center justify-between text-xs"
                        >
                          <div
                            className="absolute inset-y-0 start-0 bg-indigo-500/15"
                            style={{ width: `${pct}%` }}
                            aria-hidden="true"
                          />
                          <span className="relative z-10 font-medium">
                            {opt.label}
                          </span>
                          <span className="relative z-10 font-mono text-[11px] text-zinc-500 dark:text-zinc-300">
                            {count} صوت ({pct}%)
                          </span>
                        </div>
                      );
                    })}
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
