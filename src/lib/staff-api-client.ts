"use client";

import { createClient } from "@/lib/supabase/client";
import { resolveApiEndpoint } from "@/lib/capacitor-native";

export interface StaffApiResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  code?: string;
  reason?: string;
  details?: Record<string, unknown> | null;
}

function formatDiagnosticError(parsed: {
  error?: string;
  code?: string;
  reason?: string;
  details?: Record<string, unknown>;
} | null, status: number): string {
  const base = parsed?.error ?? `فشل الطلب (${status}).`;
  const parts: string[] = [];
  if (parsed?.reason) parts.push(`reason: ${parsed.reason}`);
  if (parsed?.code && parsed.code !== parsed.reason) {
    parts.push(`code: ${parsed.code}`);
  }
  if (parsed?.details && Object.keys(parsed.details).length > 0) {
    const compactDetails = Object.entries(parsed.details)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) =>
        `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`
      )
      .join(", ");
    if (compactDetails) parts.push(compactDetails);
  }
  return parts.length > 0 ? `${base} [${parts.join(" | ")}]` : base;
}

export async function staffFetch<T>(
  path: string,
  options?: {
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
  }
): Promise<StaffApiResponse<T>> {
  const supabase = createClient();
  const headers: Record<string, string> = {};

  if (supabase) {
    const { data } = await supabase.auth.getSession();
    let token = data.session?.access_token ?? null;
    const expiresAt = data.session?.expires_at ?? 0;
    const nowSec = Math.floor(Date.now() / 1000);

    // إذا كان التوكن مفقوداً أو أوشك على الانتهاء، جدّد الجلسة للحصول على access_token صالح ومحدّث بـ AAL2
    if (!token || (expiresAt > 0 && expiresAt - nowSec < 30)) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed.session?.access_token) {
        token = refreshed.session.access_token;
      }
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const isFormData =
    typeof FormData !== "undefined" && options?.body instanceof FormData;
  if (!isFormData && options?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const response = await fetch(resolveApiEndpoint(path), {
      method: options?.method ?? "GET",
      headers,
      credentials: "include",
      body:
        options?.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });

    const parsed = (await response.json().catch(() => null)) as
      | (T & {
          error?: string;
          code?: string;
          reason?: string;
          details?: Record<string, unknown>;
        })
      | null;

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data: null,
        error: formatDiagnosticError(parsed, response.status),
        code: parsed?.code,
        reason: parsed?.reason,
        details: parsed?.details ?? null,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: parsed as T,
      error: null,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.",
    };
  }
}
