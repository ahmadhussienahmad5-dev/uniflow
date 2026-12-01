"use client";

import React, { useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Moon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { GeminiConnectCard } from "@/components/GeminiConnectCard";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  AI_PROVIDER_META,
  getDefaultAiSettings,
  loadAiSettings,
} from "@/lib/ai-config";
import type { AiProvider, AiSettings } from "@/types/uniflow";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function SettingsPage() {
  const {
    userEmail,
    isDemoMode,
    isAdmin,
    studentGroup,
    updateStudentGroup,
    setDemoRole,
    theme,
    toggleTheme,
    courses,
    assignments,
    lectures,
    notes,
    resources,
    studySessions,
    aiSettings: syncedAiSettings,
    saveUserAiSettings,
    clearUserAiSettings,
    exportBackupJson,
    seedDemoData,
    signOut,
  } = useUniFlow();

  const [seeding, setSeeding] = useState(false);
  const [seedDone, setSeedDone] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const [aiSettings, setAiSettings] = useState<AiSettings>(() =>
    getDefaultAiSettings()
  );
  const [showApiKey, setShowApiKey] = useState(false);
  const [aiSaved, setAiSaved] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      setAiSettings(syncedAiSettings.apiKey ? syncedAiSettings : loadAiSettings());
    });
  }, [syncedAiSettings]);

  const handleProviderChange = (provider: AiProvider) => {
    setAiSettings((prev) => ({
      ...prev,
      provider,
      model: AI_PROVIDER_META[provider].defaultModel,
    }));
  };

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: AiSettings = {
      provider: aiSettings.provider,
      apiKey: aiSettings.apiKey.trim(),
      model:
        aiSettings.model.trim() ||
        AI_PROVIDER_META[aiSettings.provider].defaultModel,
    };
    await saveUserAiSettings(cleaned);
    setAiSettings(cleaned);
    setAiSaved(true);
    window.setTimeout(() => setAiSaved(false), 3500);
  };

  const handleClearAiKey = async () => {
    await clearUserAiSettings();
    setAiSettings(getDefaultAiSettings(aiSettings.provider));
  };

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleSeed = async () => {
    setSeeding(true);
    setSeedDone(false);
    try {
      await seedDemoData();
      setSeedDone(true);
      window.setTimeout(() => setSeedDone(false), 4000);
    } finally {
      setSeeding(false);
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">
          الإعدادات والنسخ الاحتياطي
        </h1>
        <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
          إدارة الحساب، المظهر، تصدير البيانات بصيغة JSON، وتجربة البيانات النموذجية.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* بطاقة الحساب والأمان */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">الحساب والأمان</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {isDemoMode
                  ? "وضع المعاينة المحلي (Demo)"
                  : isSupabaseConfigured()
                    ? "متصل بـ Supabase Auth & RLS"
                    : "غير متصل بقاعدة بيانات سحابية"}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">البريد المسجل:</span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  isAdmin
                    ? "bg-indigo-500/15 text-indigo-500"
                    : "bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                }`}
              >
                {isAdmin ? "مسؤول (Admin)" : "طالب"}
              </span>
            </div>
            <p className="font-bold" dir="ltr">
              {userEmail ?? "student@uniflow.demo"}
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              المجموعة الدراسية
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void updateStudentGroup("A")}
                className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                  studentGroup === "A"
                    ? "border-indigo-500 bg-indigo-500/15 text-indigo-500"
                    : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                }`}
              >
                مجموعة A
              </button>
              <button
                type="button"
                onClick={() => void updateStudentGroup("B")}
                className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                  studentGroup === "B"
                    ? "border-indigo-500 bg-indigo-500/15 text-indigo-500"
                    : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                }`}
              >
                مجموعة B
              </button>
            </div>
          </div>

          {isDemoMode && (
            <div className="space-y-1.5">
              <span className="block text-[11px] text-zinc-500">
                معاينة الصلاحية (وضع التجربة المحلي):
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDemoRole("admin")}
                  className={`py-1.5 rounded-xl border text-[11px] font-bold ${
                    isAdmin
                      ? "border-amber-500/50 bg-amber-500/15 text-amber-500"
                      : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                  }`}
                >
                  معاينة كمسؤول
                </button>
                <button
                  type="button"
                  onClick={() => setDemoRole("student")}
                  className={`py-1.5 rounded-xl border text-[11px] font-bold ${
                    !isAdmin
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-500"
                      : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                  }`}
                >
                  معاينة كطالب
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full py-2.5 px-4 rounded-xl border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-500 dark:text-red-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>

        {/* بطاقة المظهر وتثبيت التطبيق PWA */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
              {theme === "dark" ? (
                <Moon className="w-5 h-5" />
              ) : (
                <Sun className="w-5 h-5 text-amber-400" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold">المظهر وتطبيق الجوال (PWA)</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                تبديل الوضع الليلي/النهاري أو التثبيت كتطبيق مستقل
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="w-full py-2.5 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:border-indigo-500/40 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            {theme === "dark" ? (
              <>
                <Sun className="w-4 h-4 text-amber-400" />
                <span>التبديل إلى الوضع الفاتح</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-indigo-500" />
                <span>التبديل إلى الوضع الداكن (#09090B)</span>
              </>
            )}
          </button>

          {installPrompt ? (
            <button
              type="button"
              onClick={() => void handleInstallPwa()}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2"
            >
              <Smartphone className="w-4 h-4" />
              <span>تثبيت UniFlow كتطبيق على الجهاز</span>
            </button>
          ) : (
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              لتثبيت التطبيق على ويندوز أو الجوال: افتح قائمة المتصفح واختر{" "}
              <strong>«تثبيت التطبيق / Add to Home Screen»</strong>.
            </p>
          )}
        </div>

        {/* بطاقة النسخ الاحتياطي JSON */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">النسخة الاحتياطية (JSON)</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                تحميل نسخة كاملة من المواد والمحاضرات والتكاليف والملاحظات
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
            <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                {courses.length}
              </p>
              <span>مواد</span>
            </div>
            <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                {assignments.length}
              </p>
              <span>تكاليف</span>
            </div>
            <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                {notes.length + lectures.length + resources.length + studySessions.length}
              </p>
              <span>سجلات أخرى</span>
            </div>
          </div>

          <button
            type="button"
            onClick={exportBackupJson}
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>تحميل نسخة احتياطية JSON</span>
          </button>
        </div>

        {/* بطاقة البيانات التجريبية */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">بيانات تجريبية سريعة</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                إضافة 3 مواد وتكاليف ومحاضرات وملاحظات لتجربة النظام فوراً
              </p>
            </div>
          </div>

          {seedDone && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تمت إضافة البيانات التجريبية بنجاح!</span>
            </div>
          )}

          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="w-full py-2.5 px-4 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {seeding ? "جارٍ إضافة البيانات..." : "إضافة بيانات تجريبية (3 مواد)"}
            </span>
          </button>
        </div>

        {/* بطاقة إعدادات المساعد الذكي للمراجع */}
        <form
          onSubmit={handleSaveAiSettings}
          className="md:col-span-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-400 flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">
                  المساعد الذكي للمراجع (توليد الملخصات والاختبارات)
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  اختر مزوّد الذكاء الاصطناعي واسم النموذج وأدخل مفتاح API الخاص بك بأمان.
                </p>
              </div>
            </div>

            {aiSettings.apiKey && (
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/25 self-start sm:self-center">
                مفتاح API محفوظ محلياً
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                مزوّد الخدمة (Provider)
              </label>
              <select
                value={aiSettings.provider}
                onChange={(e) =>
                  handleProviderChange(e.target.value as AiProvider)
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
              >
                <option value="gemini">Gemini API (Google)</option>
                <option value="openrouter">OpenRouter</option>
                <option value="groq">Groq</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">
                اسم النموذج (Model Name)
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={aiSettings.model}
                onChange={(e) =>
                  setAiSettings((prev) => ({ ...prev, model: e.target.value }))
                }
                placeholder={AI_PROVIDER_META[aiSettings.provider].defaultModel}
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500 text-left font-mono"
              />
              <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                {AI_PROVIDER_META[aiSettings.provider].suggestedModels.map(
                  (m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setAiSettings((prev) => ({ ...prev, model: m }))
                      }
                      className={`text-[10px] px-2 py-0.5 rounded-md border transition-colors font-mono ${
                        aiSettings.model === m
                          ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-400"
                          : "border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                      }`}
                    >
                      {m}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">
              مفتاح API (API Key)
            </label>
            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <KeyRound className="w-4 h-4 text-zinc-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showApiKey ? "text" : "password"}
                  dir="ltr"
                  autoComplete="off"
                  value={aiSettings.apiKey}
                  onChange={(e) =>
                    setAiSettings((prev) => ({ ...prev, apiKey: e.target.value }))
                  }
                  placeholder={
                    AI_PROVIDER_META[aiSettings.provider].placeholderKey
                  }
                  className="w-full ps-10 pe-10 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500 text-left font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((s) => !s)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                  aria-label={showApiKey ? "إخفاء المفتاح" : "إظهار المفتاح"}
                >
                  {showApiKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              {aiSettings.apiKey && (
                <button
                  type="button"
                  onClick={() => void handleClearAiKey()}
                  className="p-2.5 rounded-xl border border-red-500/30 text-red-500 hover:bg-red-500/10"
                  title="مسح المفتاح"
                  aria-label="مسح مفتاح API"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1.5">
              يُحفظ المفتاح محلياً على جهازك فقط ويُمرَّر عبر مسار الخادم الآمن عند طلب التلخيص أو توليد الاختبار، ولا يُخزَّن في قاعدة البيانات.
            </p>
          </div>

          {aiSaved && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تم حفظ إعدادات الذكاء الاصطناعي بنجاح!</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
            >
              حفظ إعدادات المساعد الذكي
            </button>
          </div>
        </form>
      </div>

      {/* بطاقة الربط المباشر مع Gemini */}
      <GeminiConnectCard />
    </div>
  );
}
