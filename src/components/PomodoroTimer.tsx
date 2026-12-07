"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Pause, Play, RotateCcw, Save, Timer } from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";

const PRESETS = [
  { label: "25 / 5 د", focus: 25, breakMin: 5 },
  { label: "50 / 10 د", focus: 50, breakMin: 10 },
  { label: "15 / 3 د", focus: 15, breakMin: 3 },
];

export function PomodoroTimer() {
  const { courses, assignments, addStudySession } = useUniFlow();

  const [presetIdx, setPresetIdx] = useState(0);
  const [phase, setPhase] = useState<"focus" | "break">("focus");
  const [secondsLeft, setSecondsLeft] = useState(PRESETS[0].focus * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>("");
  const [sessionStartIso, setSessionStartIso] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const currentPreset = PRESETS[presetIdx];
  const totalPhaseSeconds =
    (phase === "focus" ? currentPreset.focus : currentPreset.breakMin) * 60;

  const filteredAssignments = useMemo(() => {
    const active = assignments.filter((a) => a.status !== "completed");
    if (!selectedCourseId) return active;
    return active.filter((a) => a.course_id === selectedCourseId);
  }, [assignments, selectedCourseId]);

  const recordFocusSession = async (minutes: number) => {
    if (minutes < 1) return;
    const endedIso = new Date().toISOString();
    const startedIso =
      sessionStartIso ?? new Date(Date.now() - minutes * 60 * 1000).toISOString();
    await addStudySession({
      course_id: selectedCourseId || null,
      assignment_id: selectedAssignmentId || null,
      duration_minutes: minutes,
      session_type: "pomodoro",
      started_at: startedIso,
      ended_at: endedIso,
    });
    setSavedFeedback(`تم تسجيل ${minutes} دقيقة مذاكرة بنجاح!`);
    window.setTimeout(() => setSavedFeedback(null), 4000);
  };

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          if (phase === "focus") {
            void recordFocusSession(currentPreset.focus);
            setPhase("break");
            return currentPreset.breakMin * 60;
          } else {
            setPhase("focus");
            return currentPreset.focus * 60;
          }
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, phase, currentPreset, selectedCourseId, selectedAssignmentId]);

  const handleSelectPreset = (idx: number) => {
    setIsRunning(false);
    setPresetIdx(idx);
    setPhase("focus");
    setSecondsLeft(PRESETS[idx].focus * 60);
    setSessionStartIso(null);
  };

  const handleToggleRun = () => {
    if (!isRunning && !sessionStartIso && phase === "focus") {
      setSessionStartIso(new Date().toISOString());
    }
    setIsRunning((r) => !r);
  };

  const handleReset = () => {
    setIsRunning(false);
    setSessionStartIso(null);
    setSecondsLeft(
      (phase === "focus" ? currentPreset.focus : currentPreset.breakMin) * 60
    );
  };

  const handleSaveElapsed = async () => {
    const elapsedMinutes = Math.max(
      1,
      Math.round((totalPhaseSeconds - secondsLeft) / 60)
    );
    await recordFocusSession(elapsedMinutes);
    handleReset();
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const progress = Math.max(
    0,
    Math.min(100, ((totalPhaseSeconds - secondsLeft) / totalPhaseSeconds) * 100)
  );

  return (
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 flex flex-col justify-between gap-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
            <Timer className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold">مؤقت المذاكرة (Pomodoro)</h3>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              {phase === "focus" ? "جلسة تركيز نشطة" : "استراحة قصيرة"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-[#F5F7FA] dark:bg-[#0B1120] p-1 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
          {PRESETS.map((p, i) => (
            <button
              key={p.label}
              type="button"
              onClick={() => handleSelectPreset(i)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                presetIdx === i
                  ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                  : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* الساعة وشريط التقدم */}
      <div className="text-center py-2">
        <div
          dir="ltr"
          className="text-4xl sm:text-5xl font-extrabold tracking-tight font-mono tabular-nums text-[#0F172A] dark:text-[#F8FAFC]"
        >
          {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
        </div>
        <div className="w-full h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] mt-3 overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${
              phase === "focus"
                ? "bg-[#1E40AF] dark:bg-[#3B82F6]"
                : "bg-emerald-500"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* ربط المادة والتكليف */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <select
          value={selectedCourseId}
          onChange={(e) => {
            setSelectedCourseId(e.target.value);
            setSelectedAssignmentId("");
          }}
          className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          aria-label="ربط الجلسة بمادة"
        >
          <option value="">كل المواد (جلسة عامة)</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} - {c.name}
            </option>
          ))}
        </select>

        <select
          value={selectedAssignmentId}
          onChange={(e) => setSelectedAssignmentId(e.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          aria-label="ربط الجلسة بتكليف"
        >
          <option value="">بدون ربط بتكليف محدد</option>
          {filteredAssignments.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
      </div>

      {savedFeedback && (
        <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedFeedback}</span>
        </div>
      )}

      {/* أزرار التحكم */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggleRun}
          className="flex-1 py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
        >
          {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          <span>{isRunning ? "إيقاف مؤقت" : "بدء التركيز"}</span>
        </button>

        {phase === "focus" && secondsLeft < totalPhaseSeconds && (
          <button
            type="button"
            onClick={() => void handleSaveElapsed()}
            className="py-2.5 px-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="حفظ المدة المنجزة الآن"
          >
            <Save className="w-4 h-4" />
            <span>حفظ</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleReset}
          className="p-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] transition-colors"
          title="إعادة ضبط"
          aria-label="إعادة ضبط المؤقت"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
