"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { useUniFlow } from "@/context/UniFlowContext";
import { openExternalUrl } from "@/lib/capacitor-native";

export function CapacitorBridge() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, isLoading } = useUniFlow();

  // إخفاء شاشة البداية بسلاسة فور جاهزية الواجهة
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (!isLoading) {
      SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => undefined);
    }
  }, [isLoading]);

  // مزامنة شريط الحالة مع الوضع الليلي والنهاري للتطبيق (Android + PWA)
  useEffect(() => {
    const targetColor = theme === "dark" ? "#0B1120" : "#F5F7FA";
    if (typeof document !== "undefined") {
      let meta = document.querySelector(
        'meta[name="theme-color"]:not([media])'
      ) as HTMLMetaElement | null;
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.appendChild(meta);
      }
      meta.content = targetColor;
    }

    if (!Capacitor.isNativePlatform()) return;
    const applyStatusBar = async () => {
      try {
        await StatusBar.setOverlaysWebView({ overlay: false });
        if (theme === "dark") {
          await StatusBar.setStyle({ style: Style.Dark });
          await StatusBar.setBackgroundColor({ color: "#0B1120" });
        } else {
          await StatusBar.setStyle({ style: Style.Light });
          await StatusBar.setBackgroundColor({ color: "#F5F7FA" });
        }
      } catch {
        // تجاهل على المنصات التي لا تدعم تغيير اللون
      }
    };
    void applyStatusBar();
  }, [theme]);

  // معالجة زر الرجوع الفيزيائي في أندرويد
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listenerPromise = CapacitorApp.addListener(
      "backButton",
      ({ canGoBack }) => {
        if (pathname === "/" || pathname === "/login") {
          void CapacitorApp.exitApp();
          return;
        }
        if (canGoBack && window.history.length > 1) {
          window.history.back();
        } else {
          router.push("/");
        }
      }
    );

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [pathname, router]);

  // فتح جميع الروابط الخارجية (Google Drive, YouTube, Gemini, AI Studio) بالمتصفح الخارجي
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const onDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      const rawHref = anchor.getAttribute("href") || "";
      if (!rawHref.startsWith("http://") && !rawHref.startsWith("https://")) {
        return;
      }

      try {
        const parsed = new URL(rawHref);
        const isExternalOrigin = parsed.origin !== window.location.origin;
        const isTargetBlank = anchor.getAttribute("target") === "_blank";
        if (isExternalOrigin || isTargetBlank) {
          e.preventDefault();
          void openExternalUrl(rawHref);
        }
      } catch {
        // تجاهل الروابط غير الصالحة
      }
    };

    document.addEventListener("click", onDocumentClick, true);
    return () => document.removeEventListener("click", onDocumentClick, true);
  }, []);

  return null;
}
