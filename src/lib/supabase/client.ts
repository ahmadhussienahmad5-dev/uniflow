import { createBrowserClient } from "@supabase/ssr";
import {
  createClient as createSupabaseJsClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";
import { isSupabaseConfigured } from "./config";
import { supabaseStorageAdapter } from "@/lib/supabase-storage";

let nativeSingletonClient: SupabaseClient | null = null;

function isNativeCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function createClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  // داخل Android / iOS (Capacitor): استخدام @supabase/supabase-js مباشرة مع
  // محوّل @capacitor/preferences لضمان ثبات الجلسة وعدم مسحها عند إغلاق التطبيق
  if (isNativeCapacitor()) {
    if (!nativeSingletonClient) {
      nativeSingletonClient = createSupabaseJsClient(url, anonKey, {
        auth: {
          storage: supabaseStorageAdapter,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    }
    return nativeSingletonClient;
  }

  // على الويب: استخدام @supabase/ssr لمزامنة الكوكيز مع Next.js Route Guard / Proxy
  return createBrowserClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}
