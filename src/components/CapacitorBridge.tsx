"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { useUniFlow } from "@/context/UniFlowContext";
import { openExternalUrl } from "@/lib/capacitor-native";
import { isStaffMode } from "@/lib/app-mode";
import {
  bootstrapNativeStudentNotifications,
  syncLectureNotifications,
} from "@/lib/notifications";
import { staffFetch } from "@/lib/staff-api-client";
import type { OfficialTimetablePayload } from "@/hooks/useOfficialTimetable";
import type { WeeklyScheduleItem } from "@/types/uniflow";

export function CapacitorBridge() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, isLoading, userId, studentGroup } = useUniFlow();
  const notifBootstrappedForUserRef = useRef<string | null>(null);

  // إخفاء شاشة البداية بسلاسة فور جاهزية الواجهة
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (!isLoading) {
      SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => undefined);
    }
  }, [isLoading]);

  // تهيئة قنوات الإشعارات وطلب إذن Android 13+ ومزامنة تذكيرات الجدول الرسمي عند دخول الطالب
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || isStaffMode() || !userId) return;
    if (notifBootstrappedForUserRef.current === userId) return;
    notifBootstrappedForUserRef.current = userId;

    let active = true;
    const initNotifications = async () => {
      const granted = await bootstrapNativeStudentNotifications();
      if (!active || !granted) return;

      const res = await staffFetch<OfficialTimetablePayload>(
        "/api/student/timetable"
      );
      if (!active || !res.ok || !res.data || res.data.sections.length === 0) {
        return;
      }

      const mappedSchedule: WeeklyScheduleItem[] = res.data.sections.map(
        (sec) => ({
          id: sec.id,
          day_of_week: sec.day_of_week,
          start_time: sec.start_time,
          end_time: sec.end_time,
          subject_name: sec.course_name,
          session_type: sec.session_type,
          group_name: sec.group_name,
          room: sec.room_name,
          lecturer: sec.instructor_name,
          notes: "",
          created_at: "",
        })
      );

      await syncLectureNotifications(
        mappedSchedule,
        res.data.studentGroup || studentGroup
      );
    };

    void initNotifications();
    return () => {
      active = false;
    };
  }, [studentGroup, userId]);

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
