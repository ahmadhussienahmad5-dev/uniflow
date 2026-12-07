"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Save, Smartphone } from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { APP_VERSION } from "@/lib/version";
import type { AndroidUpdateConfig } from "@/types/uniflow";

export function AdminAppUpdateCard({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const { isDemoMode } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();
  const supabase = useMemo(() => createClient(), []);

  const [latestVersion, setLatestVersion] = useState(APP_VERSION);
  const [apkUrl, setApkUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseReady || !supabase || isDemoMode) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const loadConfig = async () => {
      try {
        const { data, error } = await supabase
          .from("app_config")
          .select("value")
          .eq("key", "android_update")
          .maybeSingle();

        if (cancelled) return;
        if (!error && data?.value) {
          const val = data.value as Partial<AndroidUpdateConfig>;
          setLatestVersion(String(val.latest_version ?? APP_VERSION));
          setApkUrl(String(val.apk_url ?? ""));
          setNotes(String(val.notes ?? ""));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadConfig();
    return () => {
      cancelled = true;
    };
  }, [isDemoMode, supabase, supabaseReady]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanVersion = latestVersion.trim().replace(/^v/i, "");
    const cleanUrl = apkUrl.trim();
    const cleanNotes = notes.trim();

    if (!cleanVersion) {
      setErrorMsg("أدخل رقم الإصدار الأحدث.");
      return;
    }

    setSaving(true);
    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        onNotice("تم حفظ إعدادات التحديث في وضع المعاينة.");
        return;
      }

      const payload: AndroidUpdateConfig = {
        latest_version: cleanVersion,
        apk_url: cleanUrl,
        notes: cleanNotes,
      };

      const { error } = await supabase.from("app_config").upsert(
        {
          key: "android_update",
          value: payload,
        },
        { onConflict: "key" }
      );

      if (error) throw error;
      setLatestVersion(cleanVersion);
      onNotice("تم تحديث إعدادات إصدار التطبيق بنجاح.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر حفظ إعدادات التحديث."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold">
              إدارة تحديثات التطبيق (Android APK / In-App Update)
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              حدّث رقم الإصدار الأحدث ورابط التحميل ليظهر شريط التنبيه للطلاب تلقائياً عند توفر نسخة جديدة.
            </p>
          </div>
        </div>
        <span
          className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] self-start sm:self-center"
          dir="ltr"
        >
          APP_VERSION: v{APP_VERSION}
        </span>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="py-4 text-xs text-[#475569] dark:text-[#94A3B8] flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>جارٍ تحميل إعدادات الإصدار...</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                رقم الإصدار الأحدث
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={latestVersion}
                onChange={(e) => setLatestVersion(e.target.value)}
                placeholder="1.3.0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">
                رابط تحميل التحديث (APK URL)
              </label>
              <input
                type="url"
                dir="ltr"
                value={apkUrl}
                onChange={(e) => setApkUrl(e.target.value)}
                placeholder="https://github.com/.../releases/download/v1.3.0/uniflow.apk"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">
              ملاحظات التحديث (اختياري)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: إضافة التصويتات السريعة وملخص الدردشة اليومي وتحسينات الأداء"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{saving ? "جارٍ الحفظ..." : "حفظ إعدادات التحديث"}</span>
            </button>
          </div>
        </>
      )}
    </form>
  );
}
