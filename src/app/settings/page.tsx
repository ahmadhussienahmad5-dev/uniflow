"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  Bot,
  CheckCircle2,
  CloudOff,
  Database,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  LogOut,
  MessageSquareOff,
  Moon,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  User,
  Wifi,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { validateQuadrupleName } from "@/lib/validation";
import { formatBytesArabic } from "@/lib/offline-db";
import {
  clearScheduledLectureNotifications,
  getNotificationPermissionStatus,
  getNotificationPrefs,
  requestNotificationPermissions,
  saveNotificationPrefs,
  sendImmediateNotification,
  syncLectureNotifications,
  type NotificationPermissionState,
  type NotificationPrefs,
} from "@/lib/notifications";

const GeminiConnectCard = dynamic(
  () =>
    import("@/components/GeminiConnectCard").then((m) => m.GeminiConnectCard),
  {
    loading: () => (
      <div className="h-60 rounded-2xl bg-zinc-200/60 dark:bg-zinc-800/50 animate-pulse" />
    ),
  }
);

const StudentFeedbackCard = dynamic(
  () =>
    import("@/components/StudentFeedbackCard").then(
      (m) => m.StudentFeedbackCard
    ),
  {
    loading: () => (
      <div className="md:col-span-2 h-56 rounded-2xl bg-zinc-200/60 dark:bg-zinc-800/50 animate-pulse" />
    ),
  }
);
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
    userProfile,
    isDemoMode,
    isAdmin,
    studentGroup,
    updateStudentGroup,
    updateFullName,
    chatGlobalMuted,
    setChatGlobalMutedState,
    setDemoRole,
    theme,
    toggleTheme,
    courses,
    assignments,
    lectures,
    notes,
    resources,
    studySessions,
    weeklySchedule,
    aiSettings: syncedAiSettings,
    saveUserAiSettings,
    clearUserAiSettings,
    exportBackupJson,
    seedDemoData,
    signOut,
    manualOfflineMode,
    isOfflineActive,
    pendingSyncCount,
    lastSyncedAt,
    offlineStorageBytes,
    toggleManualOfflineMode,
    syncForOffline,
    flushOfflineSyncQueue,
  } = useUniFlow();

  const [seeding, setSeeding] = useState(false);
  const [seedDone, setSeedDone] = useState(false);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [offlineFeedback, setOfflineFeedback] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const [aiSettings, setAiSettings] = useState<AiSettings>(() =>
    getDefaultAiSettings()
  );
  const [showApiKey, setShowApiKey] = useState(false);
  const [aiSaved, setAiSaved] = useState(false);

  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() =>
    getNotificationPrefs()
  );
  const [notifPerm, setNotifPerm] =
    useState<NotificationPermissionState>("prompt");
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);

  const [fullNameInput, setFullNameInput] = useState<string>(
    () => userProfile?.full_name ?? ""
  );
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSuccess, setNameSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile?.full_name) {
      setFullNameInput(userProfile.full_name);
    }
  }, [userProfile?.full_name]);

  const handleSaveFullName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    setNameSuccess(null);

    const check = validateQuadrupleName(fullNameInput);
    if (!check.valid) {
      setNameError(
        check.error ?? "يرجى كتابة الاسم الرباعي كاملاً (4 أسماء على الأقل)"
      );
      return;
    }

    setSavingName(true);
    try {
      await updateFullName(check.normalized);
      setFullNameInput(check.normalized);
      setNameSuccess("تم تحديث الاسم الرباعي وحفظه بنجاح.");
      window.setTimeout(() => setNameSuccess(null), 4000);
    } catch (err) {
      setNameError(
        err instanceof Error ? err.message : "تعذر حفظ الاسم الرباعي."
      );
    } finally {
      setSavingName(false);
    }
  };

  useEffect(() => {
    void getNotificationPermissionStatus().then(setNotifPerm);
  }, []);

  const handleToggleNotifications = async () => {
    setNotifBusy(true);
    setNotifFeedback(null);
    try {
      const nextEnabled = !notifPrefs.enabled;
      if (nextEnabled) {
        const granted = await requestNotificationPermissions();
        const latestPerm = await getNotificationPermissionStatus();
        setNotifPerm(latestPerm);
        if (!granted) {
          setNotifFeedback(
            "يرجى السماح بصلاحية الإشعارات من إعدادات الجهاز أو المتصفح لتفعيل التنبيهات."
          );
          return;
        }
        const nextPrefs = { ...notifPrefs, enabled: true };
        saveNotificationPrefs(nextPrefs);
        setNotifPrefs(nextPrefs);
        const { scheduledCount } = await syncLectureNotifications(
          weeklySchedule,
          studentGroup
        );
        setNotifFeedback(
          `تم تفعيل الإشعارات بنجاح وجدولة ${scheduledCount} تنبيه لمحاضرات مجموعة ${studentGroup}.`
        );
      } else {
        const nextPrefs = { ...notifPrefs, enabled: false };
        saveNotificationPrefs(nextPrefs);
        setNotifPrefs(nextPrefs);
        await clearScheduledLectureNotifications();
        setNotifFeedback("تم إيقاف الإشعارات وإلغاء التنبيهات المجدولة.");
      }
    } finally {
      setNotifBusy(false);
    }
  };

  const handleTogglePreLectureReminder = async () => {
    const nextPrefs = {
      ...notifPrefs,
      preLectureReminder: !notifPrefs.preLectureReminder,
    };
    saveNotificationPrefs(nextPrefs);
    setNotifPrefs(nextPrefs);
    if (nextPrefs.enabled) {
      const { scheduledCount } = await syncLectureNotifications(
        weeklySchedule,
        studentGroup
      );
      setNotifFeedback(
        `تم تحديث التنبيهات (${scheduledCount} إشعار مجدول لمجموعة ${studentGroup}).`
      );
    }
  };

  const handleResyncLectureNotifications = async () => {
    setNotifBusy(true);
    setNotifFeedback(null);
    try {
      const granted =
        notifPerm === "granted" ? true : await requestNotificationPermissions();
      setNotifPerm(await getNotificationPermissionStatus());
      if (!granted) {
        setNotifFeedback("لم يتم منح إذن الإشعارات بعد.");
        return;
      }
      const { scheduledCount } = await syncLectureNotifications(
        weeklySchedule,
        studentGroup
      );
      setNotifFeedback(
        `تمت إعادة جدولة ${scheduledCount} إشعار (بدء/انتهاء${
          notifPrefs.preLectureReminder ? "/قبل 10 دقائق" : ""
        }) لمجموعة ${studentGroup}.`
      );
    } finally {
      setNotifBusy(false);
    }
  };

  const handleSendTestNotification = async () => {
    setNotifBusy(true);
    setNotifFeedback(null);
    try {
      const granted =
        notifPerm === "granted" ? true : await requestNotificationPermissions();
      setNotifPerm(await getNotificationPermissionStatus());
      if (!granted) {
        setNotifFeedback("يرجى منح إذن الإشعارات أولاً لتجربة التنبيه.");
        return;
      }
      if (!notifPrefs.enabled) {
        const nextPrefs = { ...notifPrefs, enabled: true };
        saveNotificationPrefs(nextPrefs);
        setNotifPrefs(nextPrefs);
      }
      const sent = await sendImmediateNotification({
        title: "🔔 إشعار تجريبي من UniFlow",
        body: `الإشعارات تعمل بنجاح على جهازك (مجموعة ${studentGroup}).`,
        channel: "lectures",
      });
      setNotifFeedback(
        sent
          ? "تم إرسال الإشعار التجريبي بنجاح!"
          : "تعذّر إرسال الإشعار في هذا المتصفح أو الجهاز."
      );
    } finally {
      setNotifBusy(false);
    }
  };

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
        <h1 className="text-2xl font-extrabold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          الإعدادات والنسخ الاحتياطي
        </h1>
        <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
          إدارة الحساب، المظهر، تصدير البيانات بصيغة JSON، وتجربة البيانات النموذجية.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* بطاقة وضع العمل بدون إنترنت والمزامنة المحلية */}
        <section
          id="offline"
          className="md:col-span-2 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  isOfflineActive
                    ? "bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]"
                    : "bg-emerald-500/15 text-emerald-500"
                }`}
              >
                {isOfflineActive ? (
                  <CloudOff className="w-5 h-5" />
                ) : (
                  <Wifi className="w-5 h-5" />
                )}
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  وضع بدون إنترنت والمزامنة المحلية (Offline Mode)
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  شغّل هذا الوضع للاعتماد الكامل على نسخة IndexedDB وتوفير البيانات عند ضعف الشبكة داخل القاعات.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={manualOfflineMode}
              onClick={() => void toggleManualOfflineMode(!manualOfflineMode)}
              className={`inline-flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors shrink-0 ${
                manualOfflineMode
                  ? "border-[#D97706]/40 dark:border-[#F59E0B]/40 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]"
                  : "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]"
              }`}
            >
              <span>وضع بدون إنترنت (Offline Mode)</span>
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                  manualOfflineMode ? "bg-[#D97706] dark:bg-[#F59E0B] justify-start" : "bg-[#CBD5E1] dark:bg-[#1E293B] justify-end"
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white" />
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3">
              <span className="text-[11px] text-[#475569] dark:text-[#94A3B8] block">الحالة الحالية</span>
              <strong
                className={`mt-1 block ${
                  isOfflineActive ? "text-[#92400E] dark:text-[#F59E0B]" : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {isOfflineActive
                  ? manualOfflineMode
                    ? "وضع بدون إنترنت (يدوي)"
                    : "غير متصل بالإنترنت"
                  : "متصل بالسحابة"}
              </strong>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3">
              <span className="text-[11px] text-[#475569] dark:text-[#94A3B8] block">بانتظار المزامنة</span>
              <strong className="mt-1 block text-[#0F172A] dark:text-[#F8FAFC]">
                {pendingSyncCount} عناصر
              </strong>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3">
              <span className="text-[11px] text-[#475569] dark:text-[#94A3B8] block">آخر تحديث أوفلاين</span>
              <strong className="mt-1 block text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {lastSyncedAt
                  ? new Date(lastSyncedAt).toLocaleString("ar-SA", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })
                  : "لم تتم بعد"}
              </strong>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3">
              <span className="text-[11px] text-[#475569] dark:text-[#94A3B8] flex items-center gap-1">
                <HardDrive className="w-3 h-3" />
                حجم التخزين المحلي
              </span>
              <strong className="mt-1 block text-[#0F172A] dark:text-[#F8FAFC]">
                {formatBytesArabic(offlineStorageBytes)}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={syncingOffline}
              onClick={async () => {
                setSyncingOffline(true);
                setOfflineFeedback(null);
                try {
                  const ok = await syncForOffline();
                  setOfflineFeedback(
                    ok
                      ? "تم حفظ وتحديث المواد، الجدول، الإعلانات، الاختبارات، والملاحظات في IndexedDB بنجاح."
                      : "تعذّرت المزامنة لعدم توفر اتصال بالإنترنت حالياً."
                  );
                } finally {
                  setSyncingOffline(false);
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 px-4 py-2.5 text-xs font-bold text-white transition-colors"
            >
              {syncingOffline ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>حفظ وتحديث البيانات للأوفلاين الآن (Sync for Offline)</span>
            </button>

            {pendingSyncCount > 0 && !isOfflineActive && (
              <button
                type="button"
                onClick={async () => {
                  const synced = await flushOfflineSyncQueue();
                  setOfflineFeedback(
                    synced > 0
                      ? `تمت مزامنة ${synced} عمليات معلّقة مع السحابة.`
                      : "لا توجد عمليات معلّقة للمزامنة."
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-600 dark:text-emerald-300"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>مزامنة التغييرات المعلّقة ({pendingSyncCount})</span>
              </button>
            )}
          </div>

          {offlineFeedback && (
            <div className="rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-3 py-2 text-xs font-medium text-[#1E40AF] dark:text-[#3B82F6]">
              {offlineFeedback}
            </div>
          )}
        </section>

        {/* بطاقة الإشعارات والتنبيهات التلقائية */}
        <section
          id="notifications"
          className="md:col-span-2 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  notifPrefs.enabled && notifPerm === "granted"
                    ? "bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                    : "bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                {notifPrefs.enabled && notifPerm === "granted" ? (
                  <BellRing className="w-5 h-5" />
                ) : (
                  <BellOff className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    إشعارات المحاضرات والمذيع الذكي
                  </h2>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      notifPerm === "granted"
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : notifPerm === "denied"
                          ? "bg-rose-500/15 text-rose-500"
                          : "bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]"
                    }`}
                  >
                    {notifPerm === "granted"
                      ? "الإذن ممنوح"
                      : notifPerm === "denied"
                        ? "الإذن مرفوض"
                        : notifPerm === "unsupported"
                          ? "غير مدعوم"
                          : "بانتظار الإذن"}
                  </span>
                </div>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  تنبيهات أسبوعية تلقائية عند بدء وانتهاء محاضرات مجموعة {studentGroup}، بالإضافة إلى التنبيهات الفورية من المسؤول.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={notifPrefs.enabled && notifPerm === "granted"}
              disabled={notifBusy || notifPerm === "unsupported"}
              onClick={() => void handleToggleNotifications()}
              className={`inline-flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors shrink-0 ${
                notifPrefs.enabled && notifPerm === "granted"
                  ? "border-[#1E40AF]/40 dark:border-[#3B82F6]/40 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                  : "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]"
              }`}
            >
              <span>
                {notifPrefs.enabled && notifPerm === "granted"
                  ? "الإشعارات مفعّلة"
                  : "تفعيل الإشعارات"}
              </span>
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                  notifPrefs.enabled && notifPerm === "granted"
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] justify-start"
                    : "bg-[#CBD5E1] dark:bg-[#1E293B] justify-end"
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white" />
              </span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3.5">
            <div>
              <p className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">تنبيه قبل بدء المحاضرة بـ 10 دقائق</p>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                إرسال تذكير تحضيري قبل موعد كل حصة بـ 10 دقائق إلى جانب إشعاري البدء والانتهاء.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notifPrefs.preLectureReminder}
              onClick={() => void handleTogglePreLectureReminder()}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold shrink-0 ${
                notifPrefs.preLectureReminder
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                  : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
              }`}
            >
              <span>{notifPrefs.preLectureReminder ? "مفعّل" : "معطّل"}</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3.5">
            <div className="flex items-start gap-2.5">
              <MessageSquareOff className="w-4 h-4 text-rose-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">كتم إشعارات دردشة الدفعة بالكامل</p>
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  عند التفعيل لن تصلك إشعارات أو عدّاد رسائل جديدة من أي غرفة دردشة.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={chatGlobalMuted}
              onClick={() => setChatGlobalMutedState(!chatGlobalMuted)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold shrink-0 transition-colors ${
                chatGlobalMuted
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300"
                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
              }`}
            >
              <span>{chatGlobalMuted ? "مكتومة (Mute)" : "مفعّلة"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {notifPerm !== "granted" && notifPerm !== "unsupported" && (
              <button
                type="button"
                disabled={notifBusy}
                onClick={() => void handleToggleNotifications()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 px-4 py-2 text-xs font-bold text-white transition-colors"
              >
                <Bell className="w-4 h-4" />
                <span>طلب إذن الإشعارات وتفعيلها</span>
              </button>
            )}

            <button
              type="button"
              disabled={notifBusy || notifPerm === "unsupported"}
              onClick={() => void handleResyncLectureNotifications()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6] transition-opacity"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث جدولة محاضرات مجموعة {studentGroup}</span>
            </button>

            <button
              type="button"
              disabled={notifBusy || notifPerm === "unsupported"}
              onClick={() => void handleSendTestNotification()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] transition-colors"
            >
              <BellRing className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F59E0B]" />
              <span>إرسال إشعار تجريبي</span>
            </button>
          </div>

          {notifFeedback && (
            <div className="rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-3 py-2 text-xs font-medium text-[#1E40AF] dark:text-[#3B82F6]">
              {notifFeedback}
            </div>
          )}
        </section>

        {/* بطاقة الحساب والأمان */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">الحساب والأمان</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                {isDemoMode
                  ? "وضع المعاينة المحلي (Demo)"
                  : isSupabaseConfigured()
                    ? "متصل بـ Supabase Auth & RLS"
                    : "غير متصل بقاعدة بيانات سحابية"}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#475569] dark:text-[#94A3B8]">البريد المسجل:</span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  isAdmin
                    ? "bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                    : "bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                {isAdmin ? "مسؤول (Admin)" : "طالب"}
              </span>
            </div>
            <p className="font-bold text-[#0F172A] dark:text-[#F8FAFC]" dir="ltr">
              {userEmail ?? "student@uniflow.demo"}
            </p>
          </div>

          {/* تعديل الاسم الرباعي */}
          <form onSubmit={handleSaveFullName} className="space-y-2">
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
              الاسم الرباعي الكامل
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <User className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  placeholder="مثال: أحمد محمد عبد الله الحسن"
                  className="w-full ps-9 pe-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                />
              </div>
              <button
                type="submit"
                disabled={savingName}
                className="px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                {savingName ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>حفظ الاسم</span>
              </button>
            </div>
            {nameError && (
              <p className="text-[11px] text-rose-500 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{nameError}</span>
              </p>
            )}
            {nameSuccess && (
              <p className="text-[11px] text-emerald-500 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{nameSuccess}</span>
              </p>
            )}
          </form>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
              المجموعة الدراسية
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void updateStudentGroup("A")}
                className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                  studentGroup === "A"
                    ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                    : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                مجموعة A
              </button>
              <button
                type="button"
                onClick={() => void updateStudentGroup("B")}
                className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                  studentGroup === "B"
                    ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                    : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                مجموعة B
              </button>
            </div>
          </div>

          {isDemoMode && (
            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#475569] dark:text-[#94A3B8]">
                معاينة الصلاحية (وضع التجربة المحلي):
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDemoRole("admin")}
                  className={`py-1.5 rounded-xl border text-[11px] font-bold ${
                    isAdmin
                      ? "border-[#D97706]/40 dark:border-[#F59E0B]/40 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]"
                      : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                  }`}
                >
                  معاينة كمسؤول
                </button>
                <button
                  type="button"
                  onClick={() => setDemoRole("student")}
                  className={`py-1.5 rounded-xl border text-[11px] font-bold ${
                    !isAdmin
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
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
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
              {theme === "dark" ? (
                <Moon className="w-5 h-5" />
              ) : (
                <Sun className="w-5 h-5 text-[#D97706]" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">المظهر وتطبيق الجوال (PWA)</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                تبديل الوضع الليلي/النهاري أو التثبيت كتطبيق مستقل
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="w-full py-2.5 px-4 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            {theme === "dark" ? (
              <>
                <Sun className="w-4 h-4 text-[#F59E0B]" />
                <span>التبديل إلى الوضع الفاتح</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#1E40AF]" />
                <span>التبديل إلى الوضع الداكن (#0B1120)</span>
              </>
            )}
          </button>

          {installPrompt ? (
            <button
              type="button"
              onClick={() => void handleInstallPwa()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center gap-2"
            >
              <Smartphone className="w-4 h-4" />
              <span>تثبيت UniFlow كتطبيق على الجهاز</span>
            </button>
          ) : (
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              لتثبيت التطبيق على ويندوز أو الجوال: افتح قائمة المتصفح واختر{" "}
              <strong>«تثبيت التطبيق / Add to Home Screen»</strong>.
            </p>
          )}
        </div>

        {/* بطاقة النسخ الاحتياطي JSON */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">النسخة الاحتياطية (JSON)</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                تحميل نسخة كاملة من المواد والمحاضرات والتكاليف والملاحظات
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-[#475569] dark:text-[#94A3B8]">
            <div className="p-2 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
              <p className="font-bold text-sm text-[#0F172A] dark:text-[#F8FAFC]">
                {courses.length}
              </p>
              <span>مواد</span>
            </div>
            <div className="p-2 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
              <p className="font-bold text-sm text-[#0F172A] dark:text-[#F8FAFC]">
                {assignments.length}
              </p>
              <span>تكاليف</span>
            </div>
            <div className="p-2 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
              <p className="font-bold text-sm text-[#0F172A] dark:text-[#F8FAFC]">
                {notes.length + lectures.length + resources.length + studySessions.length}
              </p>
              <span>سجلات أخرى</span>
            </div>
          </div>

          <button
            type="button"
            onClick={exportBackupJson}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>تحميل نسخة احتياطية JSON</span>
          </button>
        </div>

        {/* بطاقة البيانات التجريبية */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">بيانات تجريبية سريعة</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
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
            className="w-full py-2.5 px-4 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 text-[#1E40AF] dark:text-[#3B82F6] text-xs font-bold flex items-center justify-center gap-2 transition-opacity"
          >
            <Database className="w-4 h-4" />
            <span>
              {seeding ? "جارٍ إضافة البيانات..." : "إضافة بيانات تجريبية (3 مواد)"}
            </span>
          </button>
        </div>

        {/* بطاقة إعدادات المساعد الذكي للمراجع */}
        <form
          onSubmit={handleSaveAiSettings}
          className="md:col-span-2 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  المساعد الذكي للمراجع (توليد الملخصات والاختبارات)
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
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
              <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                مزوّد الخدمة (Provider)
              </label>
              <select
                value={aiSettings.provider}
                onChange={(e) =>
                  handleProviderChange(e.target.value as AiProvider)
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
              >
                <option value="gemini">Gemini API (Google)</option>
                <option value="openrouter">OpenRouter</option>
                <option value="groq">Groq</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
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
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left font-mono"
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
                          ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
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
            <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
              مفتاح API (API Key)
            </label>
            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <KeyRound className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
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
                  className="w-full ps-10 pe-10 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((s) => !s)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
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
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-1.5">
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
              className="px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold transition-colors"
            >
              حفظ إعدادات المساعد الذكي
            </button>
          </div>
        </form>

        {/* قسم الإبلاغ عن مشكلة أو اقتراح ميزة */}
        <StudentFeedbackCard />
      </div>

      {/* بطاقة الربط المباشر مع Gemini */}
      <GeminiConnectCard />
    </div>
  );
}
