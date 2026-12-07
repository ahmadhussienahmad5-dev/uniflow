"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, CheckCircle2, Loader2, Users, Vote } from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { generateId } from "@/lib/utils";
import type { BatchPoll, BatchPollOption, BatchPollVote } from "@/types/uniflow";

const DEMO_POLLS_KEY = "uniflow_demo_polls_v1";

function normalizePollOptions(raw: unknown): BatchPollOption[] {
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

export function BatchPollsCard() {
  const { userId, studentGroup, isAdmin, isDemoMode, isOfflineActive } =
    useUniFlow();
  const supabaseReady = isSupabaseConfigured();
  const supabase = useMemo(() => createClient(), []);

  const [polls, setPolls] = useState<BatchPoll[]>([]);
  const [votes, setVotes] = useState<BatchPollVote[]>([]);
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPolls = useCallback(async () => {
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
      } catch {
        // تجاهل
      }
      return;
    }

    if (isOfflineActive) return;

    try {
      const { data: pollsData, error: pollsErr } = await supabase
        .from("batch_polls")
        .select("*")
        .eq("is_closed", false)
        .order("created_at", { ascending: false });

      if (pollsErr) throw pollsErr;

      const activePolls = ((pollsData ?? []) as BatchPoll[]).map((p) => ({
        ...p,
        options: normalizePollOptions(p.options),
      }));
      setPolls(activePolls);

      if (activePolls.length > 0) {
        const pollIds = activePolls.map((p) => p.id);
        const { data: votesData, error: votesErr } = await supabase
          .from("batch_poll_votes")
          .select("*")
          .in("poll_id", pollIds);
        if (!votesErr && votesData) {
          setVotes(votesData as BatchPollVote[]);
        }
      } else {
        setVotes([]);
      }
    } catch {
      // تجاهل الأخطاء الصامتة إذا لم تُنفذ الجداول بعد
    }
  }, [isDemoMode, isOfflineActive, supabase, supabaseReady]);

  useEffect(() => {
    void loadPolls();
  }, [loadPolls]);

  useEffect(() => {
    if (!supabaseReady || !supabase || !userId || isDemoMode || isOfflineActive) {
      return;
    }

    const channel = supabase
      .channel("uniflow-batch-polls-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "batch_polls" },
        () => {
          void loadPolls();
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "batch_poll_votes" },
        (payload) => {
          const incoming = payload.new as BatchPollVote | undefined;
          if (!incoming?.id) return;
          setVotes((prev) => {
            const filtered = prev.filter(
              (v) =>
                !(v.poll_id === incoming.poll_id && v.user_id === incoming.user_id)
            );
            return [...filtered, incoming];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "batch_poll_votes" },
        (payload) => {
          const updated = payload.new as BatchPollVote | undefined;
          if (!updated?.id) return;
          setVotes((prev) => {
            const exists = prev.some((v) => v.id === updated.id);
            if (!exists) return [...prev, updated];
            return prev.map((v) => (v.id === updated.id ? updated : v));
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "batch_poll_votes" },
        (payload) => {
          const oldRow = payload.old as { id?: string } | undefined;
          if (!oldRow?.id) return;
          setVotes((prev) => prev.filter((v) => v.id !== oldRow.id));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isDemoMode, isOfflineActive, loadPolls, supabase, supabaseReady, userId]);

  const visiblePolls = useMemo(() => {
    return polls.filter(
      (p) =>
        !p.is_closed &&
        (p.target_group === "all" ||
          p.target_group === studentGroup ||
          isAdmin)
    );
  }, [isAdmin, polls, studentGroup]);

  const handleVote = async (pollId: string, optionId: string) => {
    if (!userId || votingPollId) return;
    if (isOfflineActive) {
      setErrorMsg("التصويت يتطلب اتصالاً بالإنترنت.");
      return;
    }

    setVotingPollId(pollId);
    setErrorMsg(null);

    if (!supabaseReady || !supabase || isDemoMode) {
      const nextVotes = [
        ...votes.filter((v) => !(v.poll_id === pollId && v.user_id === userId)),
        {
          id: generateId(),
          poll_id: pollId,
          user_id: userId,
          option_id: optionId,
          created_at: new Date().toISOString(),
        },
      ];
      setVotes(nextVotes);
      try {
        window.localStorage.setItem(
          DEMO_POLLS_KEY,
          JSON.stringify({ polls, votes: nextVotes })
        );
      } catch {
        // تجاهل
      }
      setVotingPollId(null);
      return;
    }

    const previousVotes = votes;
    const optimisticVote: BatchPollVote = {
      id:
        votes.find((v) => v.poll_id === pollId && v.user_id === userId)?.id ??
        generateId(),
      poll_id: pollId,
      user_id: userId,
      option_id: optionId,
      created_at: new Date().toISOString(),
    };

    setVotes((prev) => [
      ...prev.filter((v) => !(v.poll_id === pollId && v.user_id === userId)),
      optimisticVote,
    ]);

    try {
      const { data, error } = await supabase
        .from("batch_poll_votes")
        .upsert(
          {
            poll_id: pollId,
            user_id: userId,
            option_id: optionId,
          },
          { onConflict: "poll_id,user_id" }
        )
        .select()
        .single();

      if (error) throw error;
      if (data) {
        const confirmed = data as BatchPollVote;
        setVotes((prev) => [
          ...prev.filter(
            (v) =>
              !(v.poll_id === confirmed.poll_id && v.user_id === confirmed.user_id)
          ),
          confirmed,
        ]);
      }
    } catch (err) {
      setVotes(previousVotes);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "تعذّر تسجيل صوتك. تأكد من أن التصويت لا يزال مفتوحاً."
      );
    } finally {
      setVotingPollId(null);
    }
  };

  if (visiblePolls.length === 0) return null;

  return (
    <section
      aria-label="تصويتات الدفعة النشطة"
      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
            <Vote className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold">تصويتات الدفعة النشطة</h2>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              اختر رأيك وسيظهر التوزيع والنسب المئوية فوراً
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:border-[#3B82F6]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#1E40AF] dark:text-[#3B82F6]">
          <BarChart3 className="w-3 h-3" />
          <span>{visiblePolls.length} تصويت نشط</span>
        </span>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {visiblePolls.map((poll) => {
          const pollVotes = votes.filter((v) => v.poll_id === poll.id);
          const totalVotes = pollVotes.length;
          const myVote = pollVotes.find((v) => v.user_id === userId);
          const isVotingThis = votingPollId === poll.id;

          return (
            <div
              key={poll.id}
              className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold leading-snug">
                  {poll.question}
                </h3>
                <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                  {poll.target_group === "all"
                    ? "جميع الدفعة"
                    : `مجموعة ${poll.target_group}`}
                </span>
              </div>

              <div className="space-y-2">
                {poll.options.map((opt) => {
                  const optionCount = pollVotes.filter(
                    (v) => v.option_id === opt.id
                  ).length;
                  const percent =
                    totalVotes > 0
                      ? Math.round((optionCount / totalVotes) * 100)
                      : 0;
                  const isMyChoice = myVote?.option_id === opt.id;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isVotingThis || isOfflineActive}
                      onClick={() => void handleVote(poll.id, opt.id)}
                      className={`relative w-full overflow-hidden rounded-xl border text-start transition-colors ${
                        isMyChoice
                          ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] hover:border-[#1E40AF]/40 dark:hover:border-[#3B82F6]/40"
                      }`}
                    >
                      <div
                        className={`absolute inset-y-0 start-0 transition-all duration-500 ${
                          isMyChoice
                            ? "bg-[#1E40AF]/12 dark:bg-[#3B82F6]/20"
                            : "bg-[#E2E8F0]/60 dark:bg-[#1E293B]/70"
                        }`}
                        style={{ width: `${percent}%` }}
                        aria-hidden="true"
                      />
                      <div className="relative z-10 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <span className="flex items-center gap-2 font-semibold min-w-0">
                          {isVotingThis && isMyChoice ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E40AF] dark:text-[#3B82F6] shrink-0" />
                          ) : isMyChoice ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6] shrink-0" />
                          ) : (
                            <span className="w-3.5 h-3.5 rounded-full border border-[#94A3B8] shrink-0" />
                          )}
                          <span className="truncate">{opt.label}</span>
                        </span>

                        <span className="shrink-0 flex items-center gap-2 font-mono text-[11px]">
                          <span className="text-[#475569] dark:text-[#94A3B8]">
                            {optionCount} صوت
                          </span>
                          <span
                            className={`font-bold min-w-[34px] text-end ${
                              isMyChoice
                                ? "text-[#1E40AF] dark:text-[#3B82F6]"
                                : "text-[#0F172A] dark:text-[#F8FAFC]"
                            }`}
                          >
                            {percent}%
                          </span>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#475569] dark:text-[#94A3B8] pt-1">
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  <span>إجمالي الأصوات: {totalVotes}</span>
                </span>
                {myVote && (
                  <span className="text-[#1E40AF] dark:text-[#3B82F6] font-semibold">
                    تم تسجيل صوتك (يمكنك التغيير قبل الإغلاق)
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
