import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { normalizeGeminiModel } from "@/lib/ai-config";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      apiKey?: string;
      model?: string;
    };

    const apiKey =
      body.apiKey?.trim() ||
      req.headers.get("x-gemini-api-key")?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      "";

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
      message: `تم الاتصال بنجاح عبر النموذج ${targetModel}.`,
    });
  } catch (error) {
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
