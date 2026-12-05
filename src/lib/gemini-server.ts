import type { AiProvider } from "@/types/uniflow";

export const SHARED_KEY_RATE_LIMIT_MESSAGE =
  "المفتاح المشترك للدفعة مزدحم حالياً، انتظر دقيقة وأعد المحاولة أو أضف مفتاحك الخاص من زر الربط مع Gemini";

export function resolveAiServerApiKey(params: {
  headerKey?: string | null;
  bodyKey?: string | null;
  provider?: AiProvider;
}): { apiKey: string; isSharedKey: boolean } {
  const provider = params.provider ?? "gemini";
  const studentKey = params.headerKey?.trim() || params.bodyKey?.trim() || "";
  if (studentKey) {
    return { apiKey: studentKey, isSharedKey: false };
  }

  if (provider === "gemini") {
    const sharedKey = process.env.GEMINI_API_KEY?.trim() || "";
    if (sharedKey) {
      return { apiKey: sharedKey, isSharedKey: true };
    }
  }

  return { apiKey: "", isSharedKey: false };
}

export function isGeminiRateLimitError(error: unknown): boolean {
  if (!error) return false;

  if (typeof error === "object") {
    const errObj = error as {
      status?: number;
      code?: number | string;
      message?: string;
    };
    if (
      errObj.status === 429 ||
      errObj.code === 429 ||
      errObj.code === "RESOURCE_EXHAUSTED"
    ) {
      return true;
    }
  }

  const rawText =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : JSON.stringify(error);

  const lower = rawText.toLowerCase();
  return (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("too many requests") ||
    lower.includes("quota exceeded")
  );
}
