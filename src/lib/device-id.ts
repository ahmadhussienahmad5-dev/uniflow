"use client";

import { Capacitor } from "@capacitor/core";
import { Device } from "@capacitor/device";
import { Preferences } from "@capacitor/preferences";

export const DEVICE_ID_STORAGE_KEY = "uniflow_device_id";

let cachedDeviceId: string | null = null;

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

/**
 * Generates and persists a stable device identifier (`uniflow_device_id`).
 * - On Android / iOS: reads/stores in `@capacitor/preferences` and prefers
 *   hardware-backed `Device.getId()` when available.
 * - On Web: reads/stores in `window.localStorage`.
 */
export async function getOrCreateDeviceId(): Promise<string> {
  if (cachedDeviceId) {
    return cachedDeviceId;
  }

  const native = isNativePlatformSafe();

  if (native) {
    try {
      const existing = await Preferences.get({ key: DEVICE_ID_STORAGE_KEY });
      if (existing.value && existing.value.trim().length >= 8) {
        cachedDeviceId = existing.value.trim();
        return cachedDeviceId;
      }
    } catch {
      // Continue to hardware ID / fallback generation
    }

    let resolvedId = "";
    try {
      const hardware = await Device.getId();
      if (hardware?.identifier && hardware.identifier.trim().length >= 8) {
        resolvedId = `cap-${hardware.identifier.trim()}`;
      }
    } catch {
      // Fall back to generated UUID
    }

    if (!resolvedId) {
      resolvedId = generateFallbackDeviceId();
    }

    try {
      await Preferences.set({ key: DEVICE_ID_STORAGE_KEY, value: resolvedId });
    } catch {
      // Ignore write failures
    }

    cachedDeviceId = resolvedId;
    return resolvedId;
  }

  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (stored && stored.trim().length >= 8) {
        cachedDeviceId = stored.trim();
        return cachedDeviceId;
      }
    } catch {
      // Ignore localStorage read errors
    }

    const generated = generateFallbackDeviceId();
    try {
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    } catch {
      // Ignore localStorage write errors
    }
    cachedDeviceId = generated;
    return generated;
  }

  return generateFallbackDeviceId();
}
