"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Shuffle,
  Trash2,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { loadAiSettings } from "@/lib/ai-config";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import {
  consumeFlashcardDraft,
  loadFlashcardDecks,
  saveFlashcardDecks,
} from "@/lib/flashcards";
import { SEMESTER_8_COURSES } from "@/lib/semester-courses";
import { generateId } from "@/lib/utils";
import type { FlashcardDeck, FlashcardItem } from "@/types/uniflow";

export default function FlashcardsPage() {
  const { courses, isOfflineActive } = useUniFlow();

  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [reviewOnlyMode, setReviewOnlyMode] = useState(false);

  // نموذج التوليد
  const [titleInput, setTitleInput] = useState("");
  const [courseInput, setCourseInput] = useState("");
  const [textInput, setTextInput] = useState("");
  const [cardCount, setCardCount] = useState<number>(8);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>("all");

  const autoTriggeredRef = useRef(false);

  const courseOptions = useMemo(() => {
    const source = courses.length > 0 ? courses : SEMESTER_8_COURSES;
    return source.map((c) => (c.code ? `${c.code} - ${c.name}` : c.name));
  }, [courses]);

  // تحميل المجموعات المحفوظة أوفلاين من localStorage
  useEffect(() => {
    const saved = loadFlashcardDecks();
    setDecks(saved);
    if (saved.length > 0) {
      setActiveDeckId(saved[0].id);
    }
  }, []);

  const persistDecks = useCallback((next: FlashcardDeck[]) => {
    setDecks(next);
    saveFlashcardDecks(next);
  }, []);

  const runGenerate = useCallback(
    async (params: {
      title: string;
      courseName: string;
      text: string;
      count: number;
    }) => {
      const cleanText = params.text.trim();
      if (cleanText.length < 15) {
        setErrorMsg("أدخل نص محاضرة أو ملخص لا يقل عن 15 حرفاً لتوليد البطاقات.");
        return;
      }

      if (isOfflineActive) {
        setErrorMsg(
          "لا يمكن توليد بطاقات جديدة أثناء وضع الأوفلاين، لكن يمكنك مراجعة جميع البطاقات المحفوظة أدناه بدون إنترنت."
        );
        return;
      }

      setGenerating(true);
      setErrorMsg(null);
      try {
        const ai = loadAiSettings();
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (ai.provider === "gemini" && ai.apiKey.trim()) {
          headers["x-gemini-api-key"] = ai.apiKey.trim();
        }

        const res = await fetch(resolveApiEndpoint("/api/assistant/flashcards"), {
          method: "POST",
          headers,
          body: JSON.stringify({
            text: cleanText,
            courseName: params.courseName.trim() || "مادة عامة",
            count: params.count,
            model: ai.provider === "gemini" ? ai.model : undefined,
          }),
        });

        const payload = (await res.json()) as {
          error?: string;
          flashcards?: { question: string; answer: string }[];
        };

        if (!res.ok || !Array.isArray(payload.flashcards)) {
          throw new Error(
            payload.error || "تعذّر توليد بطاقات المراجعة بالذكاء الاصطناعي."
          );
        }

        const nowIso = new Date().toISOString();
        const cards: FlashcardItem[] = payload.flashcards.map((c) => ({
          id: generateId(),
          question: c.question,
          answer: c.answer,
        }));

        const newDeck: FlashcardDeck = {
          id: generateId(),
          title:
            params.title.trim() ||
            `مراجعة ${params.courseName.trim() || "سريعة"}`,
          course_name: params.courseName.trim() || "مادة عامة",
          cards,
          known_ids: [],
          review_ids: [],
          created_at: nowIso,
          updated_at: nowIso,
        };

        const current = loadFlashcardDecks();
        const nextDecks = [newDeck, ...current];
        persistDecks(nextDecks);
        setActiveDeckId(newDeck.id);
        setCurrentIndex(0);
        setIsFlipped(false);
        setReviewOnlyMode(false);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "حدث خطأ أثناء توليد بطاقات المراجعة."
        );
      } finally {
        setGenerating(false);
      }
    },
    [isOfflineActive, persistDecks]
  );

  // قراءة المسودة القادمة من ملاحظة أو ملخص دفعة
  useEffect(() => {
    if (typeof window === "undefined" || autoTriggeredRef.current) return;
    const draft = consumeFlashcardDraft();
    const params = new URLSearchParams(window.location.search);
    const queryText = params.get("text");
    const queryCourse = params.get("course");
    const queryTitle = params.get("title");

    if (draft) {
      autoTriggeredRef.current = true;
      setTitleInput(draft.title);
      setCourseInput(draft.courseName);
      setTextInput(draft.text);
      if (draft.autoGenerate && !isOfflineActive) {
        void runGenerate({
          title: draft.title,
          courseName: draft.courseName,
          text: draft.text,
          count: 8,
        });
      }
    } else if (queryText) {
      autoTriggeredRef.current = true;
      setTitleInput(queryTitle || "");
      setCourseInput(queryCourse || "");
      setTextInput(queryText);
    }
  }, [isOfflineActive, runGenerate]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) ?? null,
    [activeDeckId, decks]
  );

  const visibleCards = useMemo(() => {
    if (!activeDeck) return [];
    if (!reviewOnlyMode) return activeDeck.cards;
    const reviewSet = new Set(activeDeck.review_ids);
    const filtered = activeDeck.cards.filter((c) => reviewSet.has(c.id));
    return filtered.length > 0 ? filtered : activeDeck.cards;
  }, [activeDeck, reviewOnlyMode]);

  const safeIndex =
    visibleCards.length > 0 ? Math.min(currentIndex, visibleCards.length - 1) : 0;
  const currentCard = visibleCards[safeIndex] ?? null;

  const knownCount = activeDeck ? activeDeck.known_ids.length : 0;
  const totalCount = activeDeck ? activeDeck.cards.length : 0;
  const progressPct =
    totalCount > 0 ? Math.round((knownCount / totalCount) * 100) : 0;

  const handleMarkCard = (status: "known" | "review") => {
    if (!activeDeck || !currentCard) return;
    const nextDecks = decks.map((d) => {
      if (d.id !== activeDeck.id) return d;
      const knownSet = new Set(d.known_ids);
      const reviewSet = new Set(d.review_ids);
      if (status === "known") {
        knownSet.add(currentCard.id);
        reviewSet.delete(currentCard.id);
      } else {
        reviewSet.add(currentCard.id);
        knownSet.delete(currentCard.id);
      }
      return {
        ...d,
        known_ids: Array.from(knownSet),
        review_ids: Array.from(reviewSet),
        updated_at: new Date().toISOString(),
      };
    });
    persistDecks(nextDecks);
    setIsFlipped(false);
    setCurrentIndex((idx) =>
      visibleCards.length > 1 ? (idx + 1) % visibleCards.length : 0
    );
  };

  const handleShuffleDeck = () => {
    if (!activeDeck) return;
    const shuffled = [...activeDeck.cards].sort(() => Math.random() - 0.5);
    const nextDecks = decks.map((d) =>
      d.id === activeDeck.id
        ? { ...d, cards: shuffled, updated_at: new Date().toISOString() }
        : d
    );
    persistDecks(nextDecks);
    setCurrentIndex(0);
    setIsFlipped(false);
  };

  const handleResetProgress = () => {
    if (!activeDeck) return;
    const nextDecks = decks.map((d) =>
      d.id === activeDeck.id
        ? {
            ...d,
            known_ids: [],
            review_ids: [],
            updated_at: new Date().toISOString(),
          }
        : d
    );
    persistDecks(nextDecks);
    setReviewOnlyMode(false);
    setCurrentIndex(0);
    setIsFlipped(false);
  };

  const handleDeleteDeck = (deckId: string) => {
    const next = decks.filter((d) => d.id !== deckId);
    persistDecks(next);
    if (activeDeckId === deckId) {
      setActiveDeckId(next[0]?.id ?? null);
      setCurrentIndex(0);
      setIsFlipped(false);
    }
  };

  const deckCourseGroups = useMemo(() => {
    const set = new Set<string>();
    decks.forEach((d) => set.add(d.course_name || "مادة عامة"));
    return Array.from(set);
  }, [decks]);

  const filteredDecks = useMemo(() => {
    const sorted = [...decks].sort((a, b) =>
      a.course_name.localeCompare(b.course_name, "ar")
    );
    if (selectedCourseFilter === "all") return sorted;
    return sorted.filter(
      (d) => (d.course_name || "مادة عامة") === selectedCourseFilter
    );
  }, [decks, selectedCourseFilter]);

  return (
    <div className="space-y-6">
      {/* الترويسة */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2 text-[#0F172A] dark:text-[#F8FAFC]">
            <Layers className="w-6 h-6 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>بطاقات المراجعة السريعة (AI Flashcards)</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
            ولّد بطاقات مراجعة ذكية من محاضراتك أو ملخصات الدفعة وراجعها لاحقاً بدون إنترنت تماماً.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 text-xs font-bold self-start sm:self-auto">
          <Check className="w-3.5 h-3.5" />
          <span>محفوظة أوفلاين ({decks.length} مجموعات)</span>
        </span>
      </div>

      {isOfflineActive && (
        <div className="rounded-2xl border border-[#D97706]/30 dark:border-[#F59E0B]/30 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] px-4 py-2.5 text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] flex items-center gap-2">
          <CloudOff className="w-4 h-4 shrink-0" />
          <span>
            أنت في وضع الأوفلاين: يمكنك تصفح ومراجعة جميع مجموعات البطاقات المحفوظة أدناه بحرية تامة!
          </span>
        </div>
      )}

      {/* قسم التوليد بالذكاء الاصطناعي */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runGenerate({
            title: titleInput,
            courseName: courseInput,
            text: textInput,
            count: cardCount,
          });
        }}
        className="rounded-2xl border glass-card p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold flex items-center gap-2 text-[#0F172A] dark:text-[#F8FAFC]">
            <Layers className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>توليد مجموعة بطاقات جديدة من نص المحاضرة أو الملخص</span>
          </h2>
          <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
            تُحفظ تلقائياً في جهازك للمراجعة أوفلاين
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="عنوان المجموعة (مثال: الفصل الثالث - الشبكات)"
            className="px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          />

          <select
            value={courseInput}
            onChange={(e) => setCourseInput(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          >
            <option value="">اختر المادة (أو اتركها عامة)</option>
            {courseOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>

          <select
            value={cardCount}
            onChange={(e) => setCardCount(Number(e.target.value))}
            className="px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          >
            {[5, 6, 7, 8, 9, 10].map((num) => (
              <option key={num} value={num}>
                عدد البطاقات: {num} بطاقات
              </option>
            ))}
          </select>
        </div>

        <textarea
          rows={4}
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder="الصق هنا نص المحاضرة أو الملخص ليقوم Gemini باستخراج أهم الأسئلة والإجابات كبطاقات مراجعة..."
          className="w-full p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs sm:text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] resize-y"
        />

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={generating || isOfflineActive}
            className="px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>
              {generating ? "جارٍ توليد البطاقات..." : "توليد بطاقات مراجعة"}
            </span>
          </button>
        </div>
      </form>

      {/* منطقة المراجعة التفاعلية + قائمة المجموعات المحفوظة */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* قائمة المجموعات المرتبة حسب المادة */}
        <div className="lg:col-span-1 rounded-2xl border glass-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">المجموعات المحفوظة ({decks.length})</h2>
          </div>

          {deckCourseGroups.length > 0 && (
            <select
              value={selectedCourseFilter}
              onChange={(e) => setSelectedCourseFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
            >
              <option value="all">جميع المواد ({decks.length})</option>
              {deckCourseGroups.map((cg) => (
                <option key={cg} value={cg}>
                  {cg}
                </option>
              ))}
            </select>
          )}

          {filteredDecks.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] text-center py-6">
              لا توجد مجموعات بطاقات محفوظة بعد. ولّد أول مجموعة بالأعلى!
            </p>
          ) : (
            <div className="space-y-2 max-h-[460px] overflow-y-auto">
              {filteredDecks.map((deck) => {
                const active = deck.id === activeDeckId;
                const pct =
                  deck.cards.length > 0
                    ? Math.round((deck.known_ids.length / deck.cards.length) * 100)
                    : 0;
                return (
                  <div
                    key={deck.id}
                    onClick={() => {
                      setActiveDeckId(deck.id);
                      setCurrentIndex(0);
                      setIsFlipped(false);
                      setReviewOnlyMode(false);
                    }}
                    className={`p-3 rounded-xl border cursor-pointer transition-colors space-y-1.5 ${
                      active
                        ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)]"
                        : "border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF]/40 dark:hover:border-[#3B82F6]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] truncate max-w-[190px]">
                        <BookOpen className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{deck.course_name}</span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteDeck(deck.id);
                        }}
                        className="p-1 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-rose-500 hover:bg-rose-500/10"
                        aria-label="حذف المجموعة"
                        title="حذف المجموعة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs font-bold truncate text-[#0F172A] dark:text-[#F8FAFC]">{deck.title}</p>
                    <div className="flex items-center justify-between text-[10px] text-[#475569] dark:text-[#94A3B8]">
                      <span>{deck.cards.length} بطاقة</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {pct}% مكتمل
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* عارض Flip Card 3D */}
        <div className="lg:col-span-2 rounded-2xl border glass-card p-5 space-y-5">
          {!activeDeck || !currentCard ? (
            <div className="py-16 text-center space-y-3">
              <Layers className="w-12 h-12 text-slate-400 mx-auto" />
              <p className="text-sm font-bold">اختر مجموعة بطاقات أو ولّد مجموعة جديدة</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                اضغط على أي بطاقة لتقليبها بين السؤال والإجابة، وحدد البطاقات التي أتقنتها أو التي تحتاج مراجعة لاحقاً.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-[#1E40AF] dark:text-[#3B82F6]">
                    {activeDeck.course_name}
                  </span>
                  <h3 className="text-base font-bold truncate text-[#0F172A] dark:text-[#F8FAFC]">{activeDeck.title}</h3>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {activeDeck.review_ids.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewOnlyMode((v) => !v);
                        setCurrentIndex(0);
                        setIsFlipped(false);
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                        reviewOnlyMode
                          ? "border-[#D97706]/40 dark:border-[#F59E0B]/40 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                      }`}
                    >
                      للمراجعة فقط ({activeDeck.review_ids.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleShuffleDeck}
                    className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                    title="خلط البطاقات"
                    aria-label="خلط البطاقات"
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetProgress}
                    className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                    title="إعادة ضبط التقدم"
                    aria-label="إعادة ضبط التقدم"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* شريط التقدم */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">
                    البطاقة {safeIndex + 1} من {visibleCards.length}
                  </span>
                  <span className="font-bold text-emerald-500">
                    تم إتقان {knownCount} / {totalCount} ({progressPct}%)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                  <div
                    className="h-full bg-[#1E40AF] dark:bg-[#3B82F6] transition-all duration-300 rounded-full"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* البطاقة ثلاثية الأبعاد (Flip Card 3D) */}
              <div
                onClick={() => setIsFlipped((f) => !f)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    setIsFlipped((f) => !f);
                  }
                }}
                aria-label="اضغط لقلب البطاقة بين السؤال والإجابة"
                className="perspective-1000 w-full h-64 sm:h-72 cursor-pointer select-none"
              >
                <div
                  className={`relative w-full h-full preserve-3d transition-transform duration-500 ${
                    isFlipped ? "rotate-y-180" : ""
                  }`}
                >
                  {/* الوجه الأمامي: السؤال */}
                  <div className="absolute inset-0 backface-hidden rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 sm:p-8 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                        السؤال
                      </span>
                      <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                        اضغط لعرض الإجابة
                      </span>
                    </div>

                    <p className="text-base sm:text-xl font-bold text-center leading-relaxed px-2 text-[#0F172A] dark:text-[#F8FAFC]">
                      {currentCard.question}
                    </p>

                    <div className="flex items-center justify-center gap-2 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                      {activeDeck.known_ids.includes(currentCard.id) && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold">
                          عرفتها ✓
                        </span>
                      )}
                      {activeDeck.review_ids.includes(currentCard.id) && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] font-bold">
                          للمراجعة لاحقاً ↻
                        </span>
                      )}
                    </div>
                  </div>

                  {/* الوجه الخلفي: الإجابة */}
                  <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-2xl border border-emerald-500/40 bg-[#F5F7FA] dark:bg-[#0B1120] p-6 sm:p-8 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                        الإجابة
                      </span>
                      <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                        اضغط للعودة للسؤال
                      </span>
                    </div>

                    <p className="text-sm sm:text-lg font-semibold text-center leading-relaxed px-2 text-[#0F172A] dark:text-[#F8FAFC]">
                      {currentCard.answer}
                    </p>

                    <div className="text-center text-[11px] text-[#475569] dark:text-[#94A3B8]">
                      اختر تقييمك بالأسفل للانتقال للبطاقة التالية
                    </div>
                  </div>
                </div>
              </div>

              {/* أزرار التقييم والتنقل */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleMarkCard("known")}
                    className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                  >
                    <span>عرفتها ✓</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkCard("review")}
                    className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl border border-[#D97706]/35 dark:border-[#F59E0B]/35 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] hover:opacity-90 text-[#92400E] dark:text-[#F59E0B] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-opacity"
                  >
                    <span>راجعها لاحقاً ↻</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsFlipped(false);
                      setCurrentIndex((idx) =>
                        visibleCards.length > 0
                          ? (idx - 1 + visibleCards.length) % visibleCards.length
                          : 0
                      );
                    }}
                    className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-bold inline-flex items-center gap-1 hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                  >
                    <ChevronRight className="w-4 h-4" />
                    <span>السابق</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsFlipped(false);
                      setCurrentIndex((idx) =>
                        visibleCards.length > 0 ? (idx + 1) % visibleCards.length : 0
                      );
                    }}
                    className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-bold inline-flex items-center gap-1 hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                  >
                    <span>التالي</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
