import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { normalizeGeminiModel } from "@/lib/ai-config";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  SHARED_KEY_RATE_LIMIT_MESSAGE,
  isGeminiRateLimitError,
  resolveAiServerApiKey,
} from "@/lib/gemini-server";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

export async function POST(req: NextRequest) {
  let isSharedKey = false;
  try {
    const body = (await req.json().catch(() => ({}))) as {
      apiKey?: string;
      model?: string;
    };

    const resolvedKey = resolveAiServerApiKey({
      headerKey: req.headers.get("x-gemini-api-key"),
      bodyKey: body.apiKey,
      provider: "gemini",
    });
    const apiKey = resolvedKey.apiKey;
    isSharedKey = resolvedKey.isSharedKey;

    if (!apiKey) {
      return jsonWithCors(
        req,
        { ok: false, error: "يرجى إدخال مفتاح Gemini API أولاً." },
        { status: 400 }
      );
    }

    const targetModel = normalizeGeminiModel(body.model);
    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });

    const interaction = await ai.interactions.create({
      model: targetModel,
      input: "أجب بكلمة واحدة فقط بالعربية: متصل",
      store: false,
    });

    const text = interaction.output_text?.trim() || "متصل";

    return jsonWithCors(req, {
      ok: true,
      model: targetModel,
      reply: text,
      message: isSharedKey
        ? `تم الاتصال بنجاح عبر المفتاح المشترك للدفعة (${targetModel}).`
        : `تم الاتصال بنجاح عبر النموذج ${targetModel}.`,
    });
  } catch (error) {
    if (isGeminiRateLimitError(error)) {
      return jsonWithCors(
        req,
        {
          ok: false,
          error: isSharedKey
            ? SHARED_KEY_RATE_LIMIT_MESSAGE
            : "تم تجاوز حد الطلبات لمفتاح Gemini الحالي (429). انتظر دقيقة وأعد المحاولة.",
        },
        { status: 429 }
      );
    }
    const raw =
      error instanceof Error ? error.message : "تعذّر الاتصال بـ Gemini API.";
    const friendly =
      raw.toLowerCase().includes("api_key") ||
      raw.includes("401") ||
      raw.includes("403")
        ? "مفتاح Gemini API غير صالح أو لا يملك صلاحية الوصول."
        : raw;

    return jsonWithCors(req, { ok: false, error: friendly }, { status: 400 });
  }
}
