"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    // تعطيل Service Worker داخل التطبيق الأصلي Capacitor فقط (مع إبقاء IndexedDB مفعلاً)
    if (Capacitor.isNativePlatform()) {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister())))
          .catch(() => undefined);
      }
      return;
    }

    if ("serviceWorker" in navigator) {
      let idleHandle: number | null = null;
      let timerHandle: ReturnType<typeof setTimeout> | null = null;

      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          // تأجيل التخزين المسبق لما بعد الرسم الأول حتى لا يحجب الإقلاع
          const triggerPrecache = () => {
            reg.active?.postMessage({ type: "PRECACHE_ROUTES" });
          };
          if (typeof window.requestIdleCallback === "function") {
            idleHandle = window.requestIdleCallback(triggerPrecache, {
              timeout: 3500,
            });
          } else {
            timerHandle = globalThis.setTimeout(triggerPrecache, 1800);
          }

          reg.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (
                installing.state === "installed" &&
                navigator.serviceWorker.controller
              ) {
                installing.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
        })
        .catch(() => {
          // تجاهل في حال عدم دعم بيئة التطوير الحالية
        });

      return () => {
        if (idleHandle !== null && typeof window.cancelIdleCallback === "function") {
          window.cancelIdleCallback(idleHandle);
        }
        if (timerHandle !== null) {
          globalThis.clearTimeout(timerHandle);
        }
      };
    }
  }, []);

  return null;
}
