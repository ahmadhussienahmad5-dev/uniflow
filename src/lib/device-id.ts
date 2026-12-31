"use client";

import { Capacitor } from "@capacitor/core";
import { Device } from "@capacitor/device";
import { Preferences } from "@capacitor/preferences";

export const DEVICE_ID_STORAGE_KEY = "uniflow_device_id";
export const DEVICE_LOCK_NOTICE_KEY = "uniflow_device_lock_notice_v1";

let cachedDeviceId: string | null = null;
let cachedDeviceLabel: string | null = null;

function isValidDeviceId(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return (
    trimmed.length >= 8 &&
    trimmed.length <= 128 &&
    /^[A-Za-z0-9._:-]+$/.test(trimmed)
  );
}

function generateFallbackDeviceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `uf-${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `uf-${hex}`;
}

function isNativePlatformSafe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function safeWebReadDeviceId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    return isValidDeviceId(stored) ? stored.trim() : null;
  } catch {
    return null;
  }
}

function safeWebWriteDeviceId(value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, value);
  } catch {
    // Ignore localStorage quota or private-mode errors
  }
}

/**
 * Generates and persists a stable device identifier (`uniflow_device_id`).
 * - On Android / iOS: reads/stores in `@capacitor/preferences`, prefers
 *   hardware-backed `Device.getId()`, and mirrors to `localStorage` as backup
 *   so the ID stays stable across app restarts and updates.
 * - On Web: reads/stores in `window.localStorage`.
 */
export async function getOrCreateDeviceId(): Promise<string> {
  if (isValidDeviceId(cachedDeviceId)) {
    return cachedDeviceId;
  }

  const native = isNativePlatformSafe();

  if (native) {
    try {
      const existing = await Preferences.get({ key: DEVICE_ID_STORAGE_KEY });
      if (isValidDeviceId(existing.value)) {
        cachedDeviceId = existing.value.trim();
        safeWebWriteDeviceId(cachedDeviceId);
        return cachedDeviceId;
      }
    } catch {
      // Continue to hardware ID / fallback generation
    }

    let resolvedId = "";
    try {
      const hardware = await Device.getId();
      if (hardware?.identifier) {
        const sanitized = hardware.identifier
          .trim()
          .replace(/[^A-Za-z0-9._:-]/g, "");
        if (sanitized.length >= 6) {
          resolvedId = `cap-${sanitized}`.slice(0, 128);
        }
      }
    } catch {
      // Fall back to backup/generated UUID
    }

    if (!isValidDeviceId(resolvedId)) {
      resolvedId = safeWebReadDeviceId() ?? generateFallbackDeviceId();
    }

    try {
      await Preferences.set({ key: DEVICE_ID_STORAGE_KEY, value: resolvedId });
    } catch {
      // Ignore write failures
    }
    safeWebWriteDeviceId(resolvedId);

    cachedDeviceId = resolvedId;
    return resolvedId;
  }

  if (typeof window !== "undefined") {
    const stored = safeWebReadDeviceId();
    if (stored) {
      cachedDeviceId = stored;
      return stored;
    }

    const generated = generateFallbackDeviceId();
    safeWebWriteDeviceId(generated);
    cachedDeviceId = generated;
    return generated;
  }

  return generateFallbackDeviceId();
}

function parseWebDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Web Browser";
  const ua = navigator.userAgent || "";
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("OPR/") || ua.includes("Opera")
      ? "Opera"
      : ua.includes("Firefox/")
        ? "Firefox"
        : ua.includes("Chrome/") || ua.includes("CriOS/")
          ? "Chrome"
          : ua.includes("Safari/")
            ? "Safari"
            : "Browser";
  const os = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "iOS"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Macintosh|Mac OS X/i.test(ua)
          ? "macOS"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Web";
  return `${browser} • ${os}`;
}

/**
 * Returns a concise, human-readable label for the current device (used in audit logs
 * so coordinators can recognize what kind of device bound the student's account).
 */
export async function getDeviceLabel(): Promise<string> {
  if (cachedDeviceLabel) return cachedDeviceLabel;

  if (isNativePlatformSafe()) {
    try {
      const info = await Device.getInfo();
      const parts = [
        info.manufacturer?.trim(),
        info.model?.trim(),
        info.operatingSystem
          ? `${info.operatingSystem}${info.osVersion ? ` ${info.osVersion}` : ""}`
          : "",
      ].filter(Boolean);
      if (parts.length > 0) {
        cachedDeviceLabel = parts.join(" • ").slice(0, 100);
        return cachedDeviceLabel;
      }
    } catch {
      // Fall back to user-agent label
    }
  }

  cachedDeviceLabel = parseWebDeviceLabel().slice(0, 100);
  return cachedDeviceLabel;
}

export function setDeviceLockNotice(message: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DEVICE_LOCK_NOTICE_KEY, message);
  } catch {
    // Ignore storage errors
  }
}

export function consumeDeviceLockNotice(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const msg = window.sessionStorage.getItem(DEVICE_LOCK_NOTICE_KEY);
    if (msg) {
      window.sessionStorage.removeItem(DEVICE_LOCK_NOTICE_KEY);
      return msg;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}
