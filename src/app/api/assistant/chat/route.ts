import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { normalizeGeminiModel } from "@/lib/ai-config";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  SHARED_KEY_RATE_LIMIT_MESSAGE,
  isGeminiRateLimitError,
  resolveAiServerApiKey,
} from "@/lib/gemini-server";
import type { AiProvider } from "@/types/uniflow";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

interface IncomingMediaPart {
  type: "image" | "audio";
  mimeType: string;
  data: string; // raw base64 without data URL prefix
  name?: string;
}

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export async function POST(req: NextRequest) {
  let isSharedKey = false;
  try {
    const body = (await req.json()) as {
      provider?: AiProvider;
      apiKey?: string;
      model?: string;
      prompt?: string;
      history?: ChatTurn[];
      courseContext?: string;
      noteContext?: string;
      attachments?: IncomingMediaPart[];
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
            "لم يتم ضبط مفتاح API بعد. افتح «الربط مع Gemini» لإدخال المفتاح أو استخدم خيار «فتح في تطبيق Gemini» مجاناً.",
        },
        { status: 400 }
      );
    }

    const userPrompt = (body.prompt || "").trim();
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    if (!userPrompt && attachments.length === 0) {
      return jsonWithCors(
        req,
        { error: "أدخل سؤالك أو أرفق صورة / تسجيلاً صوتياً قبل الإرسال." },
        { status: 400 }
      );
    }

    const systemLines = [
      "أنت المساعد الذكي الشخصي داخل منصة UniFlow لطلاب تقنية المعلومات (المستوى الأول - الفصل الثاني).",
      "أجب دائماً باللغة العربية الواضحة والمنظمة بصيغة Markdown مع استخدام العناوين والنقاط والجداول وكتل الكود البرمجية عند الحاجة.",
      "احرص على الدقة الأكاديمية، وتبسيط المفاهيم بأمثلة عملية.",
    ];

    if (body.courseContext?.trim()) {
      systemLines.push(`\nسياق المادة المختارة:\n${body.courseContext.trim()}`);
    }
    if (body.noteContext?.trim()) {
      systemLines.push(`\nسياق الملاحظة المرجعية:\n${body.noteContext.trim()}`);
    }

    const systemInstruction = systemLines.join("\n");

    const historyLines = (body.history || [])
      .slice(-10)
      .map((turn) =>
        `${turn.role === "user" ? "الطالب" : "المساعد"}: ${turn.content}`
      )
      .join("\n\n");

    const combinedText = [
      historyLines ? `سجل المحادثة السابق:\n${historyLines}` : "",
      userPrompt
        ? `طلب الطالب الحالي:\n${userPrompt}`
        : "حلّل الملفات المرفقة (الصور أو الصوتيات) واشرح ما فيها بوضوح ولخّص النقاط الأساسية باللغة العربية.",
    ]
      .filter(Boolean)
      .join("\n\n");

    if (provider === "gemini") {
      const targetModel = normalizeGeminiModel(body.model);
      const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });

      type InteractionInputPart =
        | { type: "text"; text: string }
        | { type: "image"; mime_type: string; data: string }
        | { type: "audio"; mime_type: string; data: string };

      const inputParts: InteractionInputPart[] = [
        { type: "text", text: combinedText },
      ];

      for (const att of attachments.slice(0, 6)) {
        if (!att.data) continue;
        if (att.type === "image") {
          inputParts.push({
            type: "image",
            mime_type: att.mimeType || "image/jpeg",
            data: att.data,
          });
        } else if (att.type === "audio") {
          inputParts.push({
            type: "audio",
            mime_type: att.mimeType || "audio/webm",
            data: att.data,
          });
        }
      }

      const interaction = await ai.interactions.create({
        model: targetModel,
        input: inputParts.length === 1 ? combinedText : inputParts,
        system_instruction: systemInstruction,
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        throw new Error("لم يتم استلام رد نصي من نموذج Gemini.");
      }

      return jsonWithCors(req, { reply, model: targetModel });
    }

    // مزودا OpenRouter / Groq (دعم نصي)
    if (attachments.length > 0) {
      return jsonWithCors(
        req,
        {
          error:
            "تحليل الصور والتسجيلات الصوتية مباشرة متاح عبر مزوّد Gemini API. يرجى التبديل إلى Gemini في «الربط مع Gemini».",
        },
        { status: 400 }
      );
    }

    const endpoint =
      provider === "openrouter"
        ? "https://openrouter.ai/api/v1/chat/completions"
        : "https://api.groq.com/openai/v1/chat/completions";

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = "https://uniflow.app";
      headers["X-Title"] = "UniFlow";
    }

    const messagesPayload = [
      { role: "system", content: systemInstruction },
      ...(body.history || []).slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user", content: userPrompt },
    ];

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: body.model || (provider === "groq" ? "llama-3.3-70b-versatile" : "openai/gpt-4o-mini"),
        temperature: 0.4,
        messages: messagesPayload,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`فشل الاتصال بمزوّد ${provider}: ${errText.slice(0, 180)}`);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const reply = data.choices?.[0]?.message?.content?.trim();
    if (!reply) {
      throw new Error("لم يرجع النموذج أي نص.");
    }

    return jsonWithCors(req, { reply, model: body.model });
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
          error instanceof Error ? error.message : "حدث خطأ غير متوقع في المساعد الذكي.",
      },
      { status: 500 }
    );
  }
}
