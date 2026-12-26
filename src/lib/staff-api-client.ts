"use client";

import { createClient } from "@/lib/supabase/client";
import { resolveApiEndpoint } from "@/lib/capacitor-native";

export interface StaffApiResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  code?: string;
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
    const token = data.session?.access_token;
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
      body:
        options?.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });

    const parsed = (await response.json().catch(() => null)) as
      | (T & { error?: string; code?: string })
      | null;

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data: null,
        error: parsed?.error ?? `فشل الطلب (${response.status}).`,
        code: parsed?.code,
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
