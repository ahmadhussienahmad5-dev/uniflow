"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Sparkles,
  Wifi,
  X,
  AlertCircle,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import {
  GOOGLE_AI_STUDIO_KEY_URL,
  buildNoteGeminiPrompt,
  openInGeminiWithPrompt,
} from "@/lib/gemini-connect";
import { normalizeGeminiModel } from "@/lib/ai-config";

interface GeminiConnectCardProps {
  onClose?: () => void;
  isModal?: boolean;
  samplePromptText?: string;
}

const GEMINI_CONNECT_MODELS = [
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (الافتراضي السريع والوسائط)" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro (للاستدلال والشرح العميق)" },
];

export function GeminiConnectCard({
  onClose,
  isModal = false,
  samplePromptText,
}: GeminiConnectCardProps) {
  const { aiSettings, saveUserAiSettings } = useUniFlow();

  const [apiKey, setApiKey] = useState(
    aiSettings.provider === "gemini" ? aiSettings.apiKey : ""
  );
  const [model, setModel] = useState(normalizeGeminiModel(aiSettings.model));
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [openToast, setOpenToast] = useState<string | null>(null);

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(resolveApiEndpoint("/api/assistant/test"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: apiKey.trim(), model }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setTestResult({
          ok: false,
          message: data.error || "فشل اختبار الاتصال بـ Gemini API.",
        });
      } else {
        setTestResult({
          ok: true,
          message: data.message || "تم الاتصال بنجاح!",
        });
      }
    } catch {
      setTestResult({
        ok: false,
        message: "تعذّر الوصول إلى الخادم لاختبار المفتاح.",
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setTestResult(null);
    try {
      await saveUserAiSettings({
        provider: "gemini",
        apiKey: apiKey.trim(),
        model: normalizeGeminiModel(model),
      });
      setTestResult({
        ok: true,
        message: "تم حفظ إعدادات الربط مع Gemini بنجاح.",
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message:
          err instanceof Error ? err.message : "تعذّر حفظ الإعدادات.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenGeminiWeb = async () => {
    const prompt =
      samplePromptText ||
      buildNoteGeminiPrompt({
        customPrompt:
          "لخّص لي مفاهيم المحاضرة القادمة واشرحها بأسلوب أكاديمي منظم.",
      });
    await openInGeminiWithPrompt(prompt);
    setOpenToast("تم نسخ المحتوى — الصقه مباشرة في Gemini");
    window.setTimeout(() => setOpenToast(null), 3500);
  };

  const content = (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              الربط مع Gemini
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              اختر الربط المباشر عبر API داخل التطبيق أو الفتح الفوري في تطبيق Gemini مجاناً
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* الخيار 1: الربط المباشر عبر Gemini API */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100">
            <KeyRound className="w-4 h-4 text-indigo-400" />
            الخيار الأول: الربط المباشر عبر Gemini API Key
          </span>
          <a
            href={GOOGLE_AI_STUDIO_KEY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20"
          >
            <span>الحصول على مفتاح من Google AI Studio</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <ol className="list-decimal list-inside space-y-1 text-xs text-zinc-600 dark:text-zinc-400">
          <li>افتح Google AI Studio وسجّل الدخول بحساب Google الخاص بك.</li>
          <li>اضغط على «Create API Key» وانسخ المفتاح.</li>
          <li>الصق المفتاح هنا واضغط «اختبار الاتصال» ثم «حفظ».</li>
        </ol>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              مفتاح Gemini API
            </label>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                dir="ltr"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 pl-9 pr-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? "إخفاء المفتاح" : "إظهار المفتاح"}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
              >
                {showKey ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              نموذج Gemini المفضّل
            </label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {GEMINI_CONNECT_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={isTesting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-60"
          >
            {isTesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wifi className="w-3.5 h-3.5" />
            )}
            اختبار الاتصال
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60"
          >
            {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            حفظ الإعدادات
          </button>
        </div>

        {testResult && (
          <div
            className={
              testResult.ok
                ? "flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
                : "flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
            }
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}
      </div>

      {/* الخيار 2: الفتح في تطبيق وموقع Gemini الرسمي */}
      <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            الخيار الثاني: فتح في تطبيق Gemini (مجاناً بدون مفتاح)
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            ينسخ السؤال أو الملاحظة تلقائياً بتنسيق منسّق ويفتح لك صفحة Gemini الرسمية لتكمل المحادثة بحسابك.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenGeminiWeb}
          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 px-4 py-2 text-xs font-semibold text-white transition-colors shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          فتح في تطبيق Gemini
        </button>
      </div>

      {openToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-600 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{openToast}</span>
        </div>
      )}
    </div>
  );

  if (!isModal) return content;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">{content}</div>
    </div>
  );
}
