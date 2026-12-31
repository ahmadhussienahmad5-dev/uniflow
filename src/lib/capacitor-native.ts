"use client";

import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { isStaffMode } from "@/lib/app-mode";

export function isNativePlatform(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isNativePlatform()) {
    try {
      await Browser.open({ url });
      return;
    } catch {
      // التراجع لفتح المتصفح القياسي في حال فشل الإضافة
    }
  }
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

const DEFAULT_STUDENT_API_BASE = "https://uniflow-blond.vercel.app";
const DEFAULT_STAFF_API_BASE = "https://uniflow-staff.vercel.app";

export function resolveApiEndpoint(path: string): string {
  if (!path.startsWith("/")) return path;
  if (!isNativePlatform()) return path;
  const fallbackBase = isStaffMode()
    ? DEFAULT_STAFF_API_BASE
    : DEFAULT_STUDENT_API_BASE;
  const configuredBase = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    fallbackBase
  )
    .trim()
    .replace(/\/+$/, "");
  return `${configuredBase}${path}`;
}
