"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  FileText,
  HelpCircle,
  Loader2,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { normalizeGeminiModel } from "@/lib/ai-config";
import type { AiSettings, Course, Note, QuizQuestion } from "@/types/uniflow";

interface AssistantQuickQuizProps {
  courses: Course[];
  notes: Note[];
  aiSettings: AiSettings;
  isOfflineActive: boolean;
  onOpenConnectModal: () => void;
}

const OPTION_LETTERS = ["أ", "ب", "ج", "د"] as const;

export function AssistantQuickQuiz({
  courses,
  notes,
  aiSettings,
  isOfflineActive,
  onOpenConnectModal,
}: AssistantQuickQuizProps) {
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedNoteId, setSelectedNoteId] = useState("");
  const [topic, setTopic] = useState("");
  const [selectedModel, setSelectedModel] = useState<string>(
    normalizeGeminiModel(aiSettings.model)
  );

  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [showSummary, setShowSummary] = useState(false);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? null,
    [courses, selectedCourseId]
  );

  const filteredNotes = useMemo(
    () =>
      notes.filter((n) => !selectedCourseId || n.course_id === selectedCourseId),
    [notes, selectedCourseId]
  );

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? null,
    [notes, selectedNoteId]
  );

  const score = useMemo(() => {
    return questions.reduce((acc, q, idx) => {
      return answers[idx] === q.correctIndex ? acc + 1 : acc;
    }, 0);
  }, [answers, questions]);

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isOfflineActive) {
      setErrorMsg("توليد الاختبار التفاعلي يتطلب اتصالاً بالإنترنت.");
      return;
    }

    if (!selectedCourse && !selectedNote && !topic.trim()) {
      setErrorMsg(
        "اختر مادة دراسية، أو حدّد إحدى ملاحظاتك، أو اكتب موضوعاً لتوليد الأسئلة."
      );
      return;
    }

    setGenerating(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (aiSettings.apiKey?.trim()) {
        headers["x-gemini-api-key"] = aiSettings.apiKey.trim();
      }

      const res = await fetch(resolveApiEndpoint("/api/assistant/quiz"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider: aiSettings.provider,
          apiKey: aiSettings.apiKey?.trim() || undefined,
          model:
            aiSettings.provider === "gemini"
              ? selectedModel
              : aiSettings.model,
          courseName: selectedCourse
            ? `${selectedCourse.name} (${selectedCourse.code})`
            : undefined,
          topic: topic.trim() || undefined,
          noteTitle: selectedNote?.title || undefined,
          noteContent: selectedNote?.content || undefined,
        }),
      });

      const data = (await res.json()) as {
        questions?: QuizQuestion[];
        error?: string;
      };

      if (!res.ok || !data.questions?.length) {
        throw new Error(data.error || "تعذّر توليد أسئلة الاختبار.");
      }

      setQuestions(data.questions.slice(0, 5));
      setCurrentIdx(0);
      setAnswers({});
      setShowSummary(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "حدث خطأ أثناء توليد الاختبار."
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleResetQuiz = () => {
    setQuestions([]);
    setCurrentIdx(0);
    setAnswers({});
    setShowSummary(false);
    setErrorMsg(null);
  };

  if (questions.length > 0 && showSummary) {
    const pct = Math.round((score / questions.length) * 100);
    return (
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 sm:p-8 max-w-2xl mx-auto text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
          <Award className="w-8 h-8" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-xl font-extrabold">النتيجة النهائية</h2>
          <p className="text-3xl font-black text-[#1E40AF] dark:text-[#3B82F6]" dir="ltr">
            {score} / {questions.length}
          </p>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            نسبة الإتقان: {pct}% —{" "}
            {score >= 4
              ? "ممتاز جداً! استيعابك للمادة قوي."
              : score >= 3
                ? "أداء جيد! راجع النقاط التي أخطأت فيها."
                : "بداية جيدة — يُنصح بمراجعة الملاحظات ثم المحاولة مجدداً."}
          </p>
        </div>

        <div className="text-start space-y-2.5 pt-2">
          {questions.map((q, idx) => {
            const isCorrect = answers[idx] === q.correctIndex;
            return (
              <div
                key={idx}
                className={`rounded-xl border p-3 text-xs space-y-1 ${
                  isCorrect
                    ? "border-emerald-500/35 bg-emerald-500/10"
                    : "border-rose-500/35 bg-rose-500/10"
                }`}
              >
                <div className="flex items-start justify-between gap-2 font-bold">
                  <span>
                    {idx + 1}. {q.question}
                  </span>
                  {isCorrect ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  )}
                </div>
                <p className="text-zinc-600 dark:text-zinc-300">
                  الإجابة الصحيحة: <strong>{q.options[q.correctIndex]}</strong>
                </p>
                <p className="text-zinc-500 dark:text-zinc-400">
                  {q.explanation}
                </p>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleResetQuiz}
            className="px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>اختبار جديد</span>
          </button>
        </div>
      </div>
    );
  }

  if (questions.length > 0) {
    const currentQ = questions[currentIdx];
    const chosen = answers[currentIdx];
    const isAnswered = chosen !== undefined;
    const isLast = currentIdx === questions.length - 1;

    return (
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 sm:p-6 max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]">
              السؤال {currentIdx + 1} من {questions.length}
            </span>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              النتيجة الحالية: {score} / {questions.length}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetQuiz}
            className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>اختبار جديد</span>
          </button>
        </div>

        <div className="w-full h-2 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
          <div
            className="h-full bg-[#1E40AF] dark:bg-[#3B82F6] transition-all duration-300"
            style={{
              width: `${((currentIdx + 1) / questions.length) * 100}%`,
            }}
          />
        </div>

        <h2 className="text-base sm:text-lg font-bold leading-relaxed">
          {currentQ.question}
        </h2>

        <div className="space-y-2.5">
          {currentQ.options.map((opt, optIdx) => {
            const isCorrectOpt = optIdx === currentQ.correctIndex;
            const isChosen = chosen === optIdx;

            let styleClass =
              "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]";
            if (isAnswered) {
              if (isCorrectOpt) {
                styleClass =
                  "border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200";
              } else if (isChosen) {
                styleClass =
                  "border-rose-500/60 bg-rose-500/15 text-rose-700 dark:text-rose-200";
              } else {
                styleClass =
                  "border-zinc-200 dark:border-zinc-800/60 opacity-60";
              }
            }

            return (
              <button
                key={optIdx}
                type="button"
                disabled={isAnswered}
                onClick={() =>
                  setAnswers((prev) => ({ ...prev, [currentIdx]: optIdx }))
                }
                className={`w-full p-3.5 rounded-xl border text-start text-sm flex items-center justify-between gap-3 transition-all ${styleClass}`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-white/80 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-bold flex items-center justify-center shrink-0">
                    {OPTION_LETTERS[optIdx] ?? optIdx + 1}
                  </span>
                  <span className="leading-snug">{opt}</span>
                </span>
                {isAnswered && isCorrectOpt && (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                )}
                {isAnswered && isChosen && !isCorrectOpt && (
                  <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {isAnswered && (
          <div
            className={`p-4 rounded-xl border text-xs sm:text-sm leading-relaxed space-y-1 ${
              chosen === currentQ.correctIndex
                ? "border-emerald-500/35 bg-emerald-500/10"
                : "border-rose-500/35 bg-rose-500/10"
            }`}
          >
            <p className="font-bold">
              {chosen === currentQ.correctIndex
                ? "إجابة صحيحة!"
                : "إجابة غير صحيحة — الشرح:"}
            </p>
            <p className="text-zinc-700 dark:text-zinc-200">
              {currentQ.explanation}
            </p>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            disabled={!isAnswered}
            onClick={() => {
              if (isLast) {
                setShowSummary(true);
              } else {
                setCurrentIdx((i) => i + 1);
              }
            }}
            className="px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <span>{isLast ? "عرض النتيجة النهائية" : "السؤال التالي"}</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleGenerateQuiz(e)}
      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 sm:p-6 max-w-2xl mx-auto space-y-4"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center shrink-0">
          <HelpCircle className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-bold">اختبار سريع تفاعلي (5 أسئلة)</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            اختر مادة أو ملاحظة أو اكتب موضوعاً ليولّد Gemini 5 أسئلة اختيار من متعدد مع التصحيح الفوري والشرح.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={onOpenConnectModal}
            className="underline font-bold shrink-0"
          >
            إعداد Gemini
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label className="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>المادة الدراسية</span>
          </label>
          <select
            value={selectedCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setSelectedNoteId("");
            }}
            className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          >
            <option value="">بدون تحديد مادة</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} - {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-emerald-500" />
            <span>إحدى ملاحظاتك (اختياري)</span>
          </label>
          <select
            value={selectedNoteId}
            onChange={(e) => setSelectedNoteId(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          >
            <option value="">بدون ملاحظة محددة</option>
            {filteredNotes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1.5">
          أو اكتب موضوعاً محدداً للاختبار
        </label>
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="مثال: البوابات المنطقية وخرائط كارنوف، أو التوزيع الطبيعي في الإحصاء..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
        />
      </div>

      {aiSettings.provider === "gemini" && (
        <div>
          <label className="block text-xs font-semibold mb-1.5">
            نموذج Gemini
          </label>
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="w-full sm:w-72 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="gemini-2.5-flash">Gemini 2.5 Flash (سريع)</option>
            <option value="gemini-2.5-pro">Gemini 2.5 Pro (تحليل أعمق)</option>
          </select>
        </div>
      )}

      <div className="flex justify-end pt-1">
        <button
          type="submit"
          disabled={generating || isOfflineActive}
          className="px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
        >
          {generating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <HelpCircle className="w-4 h-4" />
          )}
          <span>
            {generating ? "جارٍ توليد 5 أسئلة..." : "توليد الاختبار السريع (5 أسئلة)"}
          </span>
        </button>
      </div>
    </form>
  );
}
