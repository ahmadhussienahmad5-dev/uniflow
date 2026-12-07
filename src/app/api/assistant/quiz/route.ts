import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { normalizeGeminiModel } from "@/lib/ai-config";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  SHARED_KEY_RATE_LIMIT_MESSAGE,
  isGeminiRateLimitError,
  resolveAiServerApiKey,
} from "@/lib/gemini-server";
import type { AiProvider, QuizQuestion } from "@/types/uniflow";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

const QUICK_QUIZ_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      minItems: 5,
      maxItems: 5,
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          options: {
            type: "array",
            minItems: 4,
            maxItems: 4,
            items: { type: "string" },
          },
          correctIndex: { type: "integer", minimum: 0, maximum: 3 },
          explanation: { type: "string" },
        },
        required: ["question", "options", "correctIndex", "explanation"],
      },
    },
  },
  required: ["questions"],
};

function parseQuizPayload(rawText: string): QuizQuestion[] {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as
    | QuizQuestion[]
    | { questions?: unknown };
  const list = Array.isArray(parsed) ? parsed : parsed?.questions;

  if (!Array.isArray(list) || list.length === 0) {
    throw new Error("لم يُرجع النموذج أسئلة صالحة.");
  }

  return list.slice(0, 5).map((item, idx) => {
    const q = item as Partial<QuizQuestion>;
    const options = Array.isArray(q.options)
      ? q.options.slice(0, 4).map((o) => String(o).trim())
      : [];
    while (options.length < 4) {
      options.push(`الخيار ${options.length + 1}`);
    }
    const rawIdx = typeof q.correctIndex === "number" ? q.correctIndex : 0;
    const correctIndex = Math.min(3, Math.max(0, Math.round(rawIdx)));

    return {
      question: String(q.question || `السؤال ${idx + 1}`).trim(),
      options,
      correctIndex,
      explanation: String(
        q.explanation || "راجع هذا المفهوم ضمن موضوع المادة."
      ).trim(),
    };
  });
}

export async function POST(req: NextRequest) {
  let isSharedKey = false;
  try {
    const body = (await req.json()) as {
      provider?: AiProvider;
      apiKey?: string;
      model?: string;
      courseName?: string;
      topic?: string;
      noteTitle?: string;
      noteContent?: string;
    };

    const provider: AiProvider =
      body.provider === "openrouter" || body.provider === "groq"
        ? body.provider
        : "gemini";

    const resolvedKey = resolveAiServerApiKey({
      headerKey: req.headers.get("x-gemini-api-key"),
      bodyKey: body.apiKey,
      provider,
    });
    const apiKey = resolvedKey.apiKey;
    isSharedKey = resolvedKey.isSharedKey;

    if (!apiKey) {
      return jsonWithCors(
        req,
        {
          error:
            "لم يتم ضبط مفتاح API بعد. أضف مفتاحك الخاص من «الربط مع Gemini» أو فعّل المفتاح المشترك.",
        },
        { status: 400 }
      );
    }

    const courseName = (body.courseName ?? "").trim();
    const topic = (body.topic ?? "").trim();
    const noteTitle = (body.noteTitle ?? "").trim();
    const noteContent = (body.noteContent ?? "").trim();

    if (!courseName && !topic && !noteContent) {
      return jsonWithCors(
        req,
        {
          error:
            "اختر مادة دراسية، أو حدّد إحدى ملاحظاتك، أو اكتب موضوعاً لتوليد الاختبار.",
        },
        { status: 400 }
      );
    }

    const systemInstruction = `أنت أستاذ جامعي خبير في تخصص تقنية المعلومات وإعداد الاختبارات التفاعلية.
مهمتك توليد **5 أسئلة اختيار من متعدد بالضبط** باللغة العربية الفصحى الواضحة بناءً على المادة أو الموضوع أو الملاحظة المحددة.
أعد النتيجة بصيغة JSON منظّمة حصراً مطابقة تماماً للبنية التالية بدون أي نص خارجي:
{
  "questions": [
    {
      "question": "نص السؤال بوضوح؟",
      "options": ["الخيار الأول", "الخيار الثاني", "الخيار الثالث", "الخيار الرابع"],
      "correctIndex": 0,
      "explanation": "شرح مختصر ومباشر يوضح سبب صحة الإجابة."
    }
  ]
}
تأكد من:
1. عدد الأسئلة 5 بالضبط.
2. لكل سؤال 4 خيارات منطقية ومميزة بدون تكرار.
3. correctIndex عدد صحيح من 0 إلى 3 يطابق الإجابة الصحيحة فعلاً.
4. تنويع مستوى الأسئلة بين الفهم والتطبيق والتحليل.`;

    const promptParts = [
      courseName ? `المادة الدراسية: ${courseName}` : "",
      topic ? `الموضوع المطلوب: ${topic}` : "",
      noteTitle ? `عنوان الملاحظة: ${noteTitle}` : "",
      noteContent
        ? `محتوى الملاحظة:\n"""\n${noteContent.slice(0, 30_000)}\n"""`
        : "",
    ].filter(Boolean);

    const userPrompt = promptParts.join("\n\n");

    let rawOutput = "";
    let usedModel = body.model || "";

    if (provider === "gemini") {
      const targetModel = normalizeGeminiModel(body.model);
      usedModel = targetModel;
      const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
      const interaction = await ai.interactions.create({
        model: targetModel,
        input: userPrompt,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: QUICK_QUIZ_SCHEMA,
        },
      });
      rawOutput = interaction.output_text?.trim() ?? "";
    } else {
      const endpoint =
        provider === "openrouter"
          ? "https://openrouter.ai/api/v1/chat/completions"
          : "https://api.groq.com/openai/v1/chat/completions";
      const fallbackModel =
        provider === "groq" ? "llama-3.3-70b-versatile" : "openai/gpt-4o-mini";
      usedModel = body.model || fallbackModel;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      };
      if (provider === "openrouter") {
        headers["HTTP-Referer"] = "https://uniflow.app";
        headers["X-Title"] = "UniFlow";
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: usedModel,
          temperature: 0.3,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: userPrompt },
          ],
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`فشل الاتصال بمزوّد ${provider}: ${errText.slice(0, 180)}`);
      }

      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      rawOutput = data.choices?.[0]?.message?.content?.trim() ?? "";
    }

    if (!rawOutput) {
      throw new Error("لم يتم استلام استجابة من النموذج.");
    }

    const questions = parseQuizPayload(rawOutput);
    return jsonWithCors(req, { questions, model: usedModel });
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
            : "تعذّر توليد الاختبار التفاعلي.",
      },
      { status: 500 }
    );
  }
}
