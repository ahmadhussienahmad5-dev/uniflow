import type { AiProvider, AiSettings } from "@/types/uniflow";

const AI_SETTINGS_KEY = "uniflow_ai_settings_v1";

export const AI_PROVIDER_META: Record<
  AiProvider,
  {
    label: string;
    defaultModel: string;
    suggestedModels: string[];
    placeholderKey: string;
  }
> = {
  gemini: {
    label: "Gemini API",
    defaultModel: "gemini-4-hydrogen",
    suggestedModels: [
      "gemini-4-hydrogen",
      "gemini-4-carbon",
      "gemini-4-neon",
      "gemini-3.5-flash-lite",
    ],
    placeholderKey: "AIzaSy...",
  },
  openrouter: {
    label: "OpenRouter",
    defaultModel: "openai/gpt-4o-mini",
    suggestedModels: [
      "openai/gpt-4o-mini",
      "anthropic/claude-3.5-sonnet",
      "meta-llama/llama-3.3-70b-instruct",
    ],
    placeholderKey: "sk-or-v1-...",
  },
  groq: {
    label: "Groq",
    defaultModel: "llama-3.3-70b-versatile",
    suggestedModels: [
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "mixtral-8x7b-32768",
    ],
    placeholderKey: "gsk_...",
  },
};

export function normalizeGeminiModel(model?: string | null): string {
  const clean = (model || "").trim();
  if (!clean) return AI_PROVIDER_META.gemini.defaultModel;
  const lower = clean.toLowerCase();
  // ترقية النماذج القديمة المتوقفة تلقائياً إلى عائلة Gemini 4 الحالية
  if (lower.includes("pro") && (lower.includes("2.5") || lower.includes("2.0") || lower.includes("1.5"))) {
    return "gemini-4-carbon";
  }
  if (
    lower.includes("gemini-2.5") ||
    lower.includes("gemini-2.0") ||
    lower.includes("gemini-1.5")
  ) {
    return "gemini-4-hydrogen";
  }
  return clean;
}

export function getDefaultAiSettings(provider: AiProvider = "gemini"): AiSettings {
  return {
    provider,
    apiKey: "",
    model: AI_PROVIDER_META[provider].defaultModel,
  };
}

export function loadAiSettings(): AiSettings {
  if (typeof window === "undefined") {
    return getDefaultAiSettings();
  }
  try {
    const raw = window.localStorage.getItem(AI_SETTINGS_KEY);
    if (!raw) return getDefaultAiSettings();
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    const provider: AiProvider =
      parsed.provider === "openrouter" || parsed.provider === "groq"
        ? parsed.provider
        : "gemini";
    const resolvedModel =
      typeof parsed.model === "string" && parsed.model.trim()
        ? provider === "gemini"
          ? normalizeGeminiModel(parsed.model)
          : parsed.model.trim()
        : AI_PROVIDER_META[provider].defaultModel;
    return {
      provider,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model: resolvedModel,
    };
  } catch {
    return getDefaultAiSettings();
  }
}

export function saveAiSettings(settings: AiSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
}

export function clearAiSettings(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(AI_SETTINGS_KEY);
}
