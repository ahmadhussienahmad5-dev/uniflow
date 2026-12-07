"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Wifi,
  X,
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
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] border border-[#BFDBFE] dark:border-[#3B82F6]/30">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              الربط مع Gemini
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              اختر الربط المباشر عبر API داخل التطبيق أو الفتح الفوري في تطبيق Gemini مجاناً
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1.5 text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* الخيار 1: الربط المباشر عبر Gemini API */}
      <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            <KeyRound className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
            الخيار الأول: الربط المباشر عبر Gemini API Key
          </span>
          <a
            href={GOOGLE_AI_STUDIO_KEY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-2.5 py-1 text-xs font-semibold text-[#1E40AF] dark:text-[#3B82F6] hover:opacity-90"
          >
            <span>الحصول على مفتاح من Google AI Studio</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <ol className="list-decimal list-inside space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
          <li>افتح Google AI Studio وسجّل الدخول بحساب Google الخاص بك.</li>
          <li>اضغط على «Create API Key» وانسخ المفتاح.</li>
          <li>الصق المفتاح هنا واضغط «اختبار الاتصال» ثم «حفظ».</li>
        </ol>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5">
              مفتاح Gemini API
            </label>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                dir="ltr"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] pl-9 pr-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? "إخفاء المفتاح" : "إظهار المفتاح"}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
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
            <label className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5">
              نموذج Gemini المفضّل
            </label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60"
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
      <div className="rounded-xl border border-[#BFDBFE] dark:border-[#3B82F6]/30 bg-[#EFF6FF]/60 dark:bg-[rgba(59,130,246,0.08)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            الخيار الثاني: فتح في تطبيق Gemini (مجاناً بدون مفتاح)
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            ينسخ السؤال أو الملاحظة تلقائياً بتنسيق منسّق ويفتح لك صفحة Gemini الرسمية لتكمل المحادثة بحسابك.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenGeminiWeb}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors shrink-0"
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">{content}</div>
    </div>
  );
}
