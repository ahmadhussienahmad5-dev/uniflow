"use client";

import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import type { SupportedStorage } from "@supabase/supabase-js";

const EXPLICIT_SIGNOUT_KEY = "uniflow_explicit_signout_v1";

function isNativeRuntime(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function safeWebGetItem(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWebSetItem(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function safeWebRemoveItem(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Custom Supabase Auth storage adapter:
 * - On Android / iOS (Capacitor native): persists session tokens inside native
 *   SharedPreferences / UserDefaults via @capacitor/preferences so sessions
 *   survive WebView eviction and OS process kills.
 * - On Web: falls back cleanly to window.localStorage.
 */
export const supabaseStorageAdapter: SupportedStorage = {
  async getItem(key: string): Promise<string | null> {
    if (isNativeRuntime()) {
      try {
        const { value } = await Preferences.get({ key });
        if (value !== null && value !== undefined) {
          return value;
        }
      } catch {
        // Fall through to web storage fallback
      }
    }
    return safeWebGetItem(key);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (isNativeRuntime()) {
      try {
        await Preferences.set({ key, value });
        return;
      } catch {
        // Fall through to web storage fallback
      }
    }
    safeWebSetItem(key, value);
  },

  async removeItem(key: string): Promise<void> {
    if (isNativeRuntime()) {
      try {
        await Preferences.remove({ key });
      } catch {
        // Continue to also clear any fallback web key
      }
    }
    safeWebRemoveItem(key);
  },
};

export function createSupabaseStorageAdapter(): SupportedStorage {
  return supabaseStorageAdapter;
}

/**
 * Safely clears only Supabase authentication keys from storage without touching
 * offline IndexedDB caches, theme preferences, or the stable uniflow_device_id.
 */
export async function clearSupabaseAuthStorage(): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (
          k &&
          (k.startsWith("sb-") || k.includes("supabase.auth.token"))
        ) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
    } catch {
      // Ignore localStorage access failures
    }
  }

  if (isNativeRuntime()) {
    try {
      const { keys } = await Preferences.keys();
      const authKeys = keys.filter(
        (k) => k.startsWith("sb-") || k.includes("supabase.auth.token")
      );
      await Promise.all(
        authKeys.map((key) => Preferences.remove({ key }).catch(() => undefined))
      );
    } catch {
      // Ignore native Preferences errors
    }
  }
}

export async function setExplicitSignOutFlag(signedOut: boolean): Promise<void> {
  if (signedOut) {
    await supabaseStorageAdapter.setItem(EXPLICIT_SIGNOUT_KEY, "1");
  } else {
    await supabaseStorageAdapter.removeItem(EXPLICIT_SIGNOUT_KEY);
  }
}

export async function isExplicitlySignedOut(): Promise<boolean> {
  const val = await supabaseStorageAdapter.getItem(EXPLICIT_SIGNOUT_KEY);
  return val === "1";
}
