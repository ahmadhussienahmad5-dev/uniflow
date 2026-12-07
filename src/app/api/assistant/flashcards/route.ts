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
export const maxDuration = 60;

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

const MAX_SOURCE_CHARS = 45_000;

interface RawFlashcard {
  question?: unknown;
  answer?: unknown;
}

const FLASHCARDS_ARRAY_SCHEMA = {
  type: "array",
  minItems: 5,
  maxItems: 10,
  items: {
    type: "object",
    properties: {
      question: { type: "string" },
      answer: { type: "string" },
    },
    required: ["question", "answer"],
  },
};

function parseFlashcardsPayload(
  rawText: string,
  maxCount: number
): { question: string; answer: string }[] {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as
    | RawFlashcard[]
    | { flashcards?: RawFlashcard[]; cards?: RawFlashcard[] };

  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.flashcards)
      ? parsed.flashcards
      : Array.isArray(parsed?.cards)
        ? parsed.cards
        : [];

  const valid = list
    .map((item) => ({
      question: String(item?.question ?? "").trim(),
      answer: String(item?.answer ?? "").trim(),
    }))
    .filter((item) => item.question.length > 0 && item.answer.length > 0)
    .slice(0, maxCount);

  if (valid.length === 0) {
    throw new Error("لم يُرجع النموذج بطاقات مراجعة صالحة.");
  }

  return valid;
}

export async function POST(req: NextRequest) {
  let isSharedKey = false;
  try {
    const body = (await req.json()) as {
      text?: string;
      courseName?: string;
      count?: number;
      model?: string;
      apiKey?: string;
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
        {
          error:
            "لم يتم ضبط مفتاح Gemini API بعد. أضف مفتاحك الخاص من الإعدادات أو فعّل المفتاح المشترك.",
        },
        { status: 400 }
      );
    }

    const sourceText = (body.text ?? "").trim();
    if (sourceText.length < 15) {
      return jsonWithCors(
        req,
        {
          error:
            "يرجى إدخال نص محاضرة أو ملخص لا يقل عن 15 حرفاً لتوليد بطاقات المراجعة.",
        },
        { status: 400 }
      );
    }

    const rawCount = typeof body.count === "number" ? Math.round(body.count) : 8;
    const targetCount = Math.min(10, Math.max(5, rawCount));
    const courseName = (body.courseName ?? "").trim();
    const targetModel = normalizeGeminiModel(body.model);

    const systemInstruction = `أنت أستاذ جامعي وخبير في التعلم النشط (Active Recall).
مهمتك تحويل نص المحاضرة أو الملاحظة إلى ${targetCount} بطاقات مراجعة سريعة (Flashcards) باللغة العربية الواضحة والمركزة.
الشروط:
1. أعد النتيجة بصيغة JSON منظم حصراً بشكل مصفوفة فقط: [{"question": "...", "answer": "..."}] بدون أي نص أو شرح خارج المصفوفة.
2. أنشئ ${targetCount} بطاقات بالضبط تغطي أهم المفاهيم والتعريفات والفروقات والتطبيقات في النص.
3. اجعل كل سؤال ذكياً ومباشراً ومختصراً، وكل إجابة دقيقة وواضحة ومناسبة للمراجعة السريعة قبل الاختبار.`;

    const userPrompt = `المادة الدراسية: ${courseName || "غير محددة"}
عدد البطاقات المطلوب: ${targetCount}

النص المرجعي:
"""
${sourceText.slice(0, MAX_SOURCE_CHARS)}
"""`;

    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
    const interaction = await ai.interactions.create({
      model: targetModel,
      input: userPrompt,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: FLASHCARDS_ARRAY_SCHEMA,
      },
    });

    const rawOutput = interaction.output_text?.trim();
    if (!rawOutput) {
      throw new Error("لم يتم استلام استجابة من نموذج Gemini.");
    }

    const flashcards = parseFlashcardsPayload(rawOutput, targetCount);
    return jsonWithCors(req, { flashcards, model: targetModel });
  } catch (error) {
    if (isGeminiRateLimitError(error)) {
      return jsonWithCors(
        req,
        {
          error: isSharedKey
            ? SHARED_KEY_RATE_LIMIT_MESSAGE
            : "تم تجاوز حد الطلبات لمفتاح Gemini الحالي (429). انتظر دقيقة وأعد المحاولة.",
        },
        { status: 429 }
      );
    }
    return jsonWithCors(
      req,
      {
        error:
          error instanceof Error
            ? error.message
            : "حدث خطأ غير متوقع أثناء توليد بطاقات المراجعة.",
      },
      { status: 500 }
    );
  }
}
