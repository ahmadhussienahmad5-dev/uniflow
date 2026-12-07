"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import type { QuizQuestion } from "@/types/uniflow";

interface QuizModalProps {
  title: string;
  questions: QuizQuestion[];
  onClose: () => void;
}

export function QuizModal({ title, questions, onClose }: QuizModalProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});

  const currentQuestion = questions[currentIdx];
  const chosenOption = answers[currentIdx];
  const isAnswered = chosenOption !== undefined;

  const stats = useMemo(() => {
    let answeredCount = 0;
    let correctCount = 0;
    questions.forEach((q, idx) => {
      if (answers[idx] !== undefined) {
        answeredCount += 1;
        if (answers[idx] === q.correctIndex) {
          correctCount += 1;
        }
      }
    });
    return { answeredCount, correctCount };
  }, [answers, questions]);

  const handleSelectOption = (optionIdx: number) => {
    if (isAnswered) return;
    setAnswers((prev) => ({ ...prev, [currentIdx]: optionIdx }));
  };

  const handleReset = () => {
    setAnswers({});
    setCurrentIdx(0);
  };

  if (!currentQuestion) return null;

  const allCompleted = stats.answeredCount === questions.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/65"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="الاختبار التدريبي التفاعلي"
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] shadow-lg flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* الرأس */}
        <div className="px-4 sm:px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold truncate">
              اختبار تدريبي: {title}
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
              تمت الإجابة على {stats.answeredCount} من {questions.length} • النتيجة{" "}
              <span className="font-bold text-[#1E40AF] dark:text-[#3B82F6]">
                {stats.correctCount}/{questions.length}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
              title="إعادة الاختبار"
              aria-label="إعادة الاختبار"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* شريط أرقام الأسئلة */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] flex items-center gap-1.5 overflow-x-auto">
          {questions.map((q, idx) => {
            const ans = answers[idx];
            const answered = ans !== undefined;
            const correct = answered && ans === q.correctIndex;
            const active = idx === currentIdx;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={`w-8 h-8 rounded-lg text-xs font-bold shrink-0 transition-all border ${
                  active
                    ? "ring-2 ring-[#1E40AF] dark:ring-[#3B82F6] border-[#1E40AF] dark:border-[#3B82F6]"
                    : "border-[#E2E8F0] dark:border-[#1E293B]"
                } ${
                  !answered
                    ? "bg-white dark:bg-[#131C31] text-[#0F172A] dark:text-[#F8FAFC]"
                    : correct
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/40"
                      : "bg-red-500/20 text-red-500 border-red-500/40"
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        {/* محتوى السؤال الحالي */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {allCompleted && (
            <div className="p-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Award className="w-6 h-6 text-emerald-500 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-emerald-600 dark:text-emerald-300">
                    أحسنت! أنهيت الاختبار التدريبي
                  </p>
                  <p className="text-xs text-emerald-600/80 dark:text-emerald-300/80">
                    النتيجة النهائية: {stats.correctCount} من {questions.length} (
                    {Math.round((stats.correctCount / questions.length) * 100)}%)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0"
              >
                محاولة جديدة
              </button>
            </div>
          )}

          <div className="space-y-1">
            <span className="text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]">
              السؤال {currentIdx + 1} من {questions.length}
            </span>
            <h3 className="text-base sm:text-lg font-bold leading-relaxed">
              {currentQuestion.question}
            </h3>
          </div>

          <div className="space-y-2.5">
            {currentQuestion.options.map((option, optIdx) => {
              const isCorrectOption = optIdx === currentQuestion.correctIndex;
              const isChosen = chosenOption === optIdx;

              let cardClass =
                "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]";

              if (isAnswered) {
                if (isCorrectOption) {
                  cardClass =
                    "border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200";
                } else if (isChosen) {
                  cardClass =
                    "border-red-500/60 bg-red-500/15 text-red-700 dark:text-red-200";
                } else {
                  cardClass =
                    "border-zinc-200 dark:border-zinc-800/60 opacity-60";
                }
              }

              return (
                <button
                  key={optIdx}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => handleSelectOption(optIdx)}
                  className={`w-full p-3.5 rounded-xl border text-start text-sm flex items-center justify-between gap-3 transition-all ${cardClass}`}
                >
                  <span className="leading-snug">{option}</span>
                  {isAnswered && isCorrectOption && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                  )}
                  {isAnswered && isChosen && !isCorrectOption && (
                    <XCircle className="w-5 h-5 text-red-500 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {isAnswered && (
            <div
              className={`p-4 rounded-xl border text-xs sm:text-sm leading-relaxed space-y-1 ${
                chosenOption === currentQuestion.correctIndex
                  ? "border-emerald-500/35 bg-emerald-500/10"
                  : "border-amber-500/35 bg-amber-500/10"
              }`}
            >
              <p className="font-bold">
                {chosenOption === currentQuestion.correctIndex
                  ? "إجابة صحيحة!"
                  : "إجابة غير صحيحة — إليك التوضيح:"}
              </p>
              <p className="text-zinc-700 dark:text-zinc-200">
                {currentQuestion.explanation}
              </p>
            </div>
          )}
        </div>

        {/* التذييل: تنقل بين الأسئلة */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5"
          >
            <ChevronRight className="w-4 h-4" />
            <span>السابق</span>
          </button>

          <button
            type="button"
            disabled={currentIdx === questions.length - 1}
            onClick={() =>
              setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
            }
            className="px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <span>السؤال التالي</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
