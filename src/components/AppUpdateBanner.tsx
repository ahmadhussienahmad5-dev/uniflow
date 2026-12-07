"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowUpCircle, Download, X } from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { openExternalUrl } from "@/lib/capacitor-native";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { APP_VERSION, isNewerVersion } from "@/lib/version";
import type { AndroidUpdateConfig } from "@/types/uniflow";

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function AppUpdateBanner() {
  const { isDemoMode, isOfflineActive } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();
  const supabase = useMemo(() => createClient(), []);

  const [updateInfo, setUpdateInfo] = useState<AndroidUpdateConfig | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!supabaseReady || !supabase || isDemoMode || isOfflineActive) {
      return;
    }

    let cancelled = false;
    const checkUpdate = async () => {
      try {
        const { data, error } = await supabase
          .from("app_config")
          .select("value")
          .eq("key", "android_update")
          .maybeSingle();

        if (cancelled || error || !data?.value) return;

        const val = data.value as Partial<AndroidUpdateConfig>;
        const latestVersion = String(val.latest_version ?? "").trim();
        const apkUrl = String(val.apk_url ?? "").trim();
        const notes = String(val.notes ?? "").trim();

        if (
          latestVersion &&
          apkUrl &&
          isSafeHttpUrl(apkUrl) &&
          isNewerVersion(latestVersion, APP_VERSION)
        ) {
          setUpdateInfo({
            latest_version: latestVersion.replace(/^v/i, ""),
            apk_url: apkUrl,
            notes,
          });
        } else {
          setUpdateInfo(null);
        }
      } catch {
        // تجاهل الأخطاء الصامتة عند التحقق من التحديث
      }
    };

    void checkUpdate();
    return () => {
      cancelled = true;
    };
  }, [isDemoMode, isOfflineActive, supabase, supabaseReady]);

  if (!updateInfo || dismissed) return null;

  return (
    <div className="print:hidden mb-4 rounded-2xl border border-emerald-500/40 bg-white dark:bg-[#131C31] px-4 py-2.5 flex items-center justify-between gap-3">
      <button
        type="button"
        onClick={() => void openExternalUrl(updateInfo.apk_url)}
        className="flex items-center gap-2.5 text-start min-w-0 flex-1 group"
      >
        <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
          <Download className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 flex-wrap">
            <ArrowUpCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              يتوفر تحديث جديد (v{updateInfo.latest_version}) — اضغط للتحميل
            </span>
          </p>
          {updateInfo.notes && (
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate mt-0.5">
              {updateInfo.notes}
            </p>
          )}
        </div>
      </button>

      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="إخفاء إشعار التحديث"
        className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
