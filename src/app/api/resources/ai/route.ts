import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { extractText } from "unpdf";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  SHARED_KEY_RATE_LIMIT_MESSAGE,
  isGeminiRateLimitError,
  resolveAiServerApiKey,
} from "@/lib/gemini-server";
import type { AiProvider, QuizQuestion } from "@/types/uniflow";
import { normalizeGeminiModel } from "@/lib/ai-config";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

const MAX_CONTEXT_CHARS = 75_000;

const QUIZ_JSON_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      minItems: 10,
      maxItems: 10,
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

function resolveTargetModel(model: string): string {
  return normalizeGeminiModel(model);
}

function isAllowedSupabaseUrl(candidateUrl: string): boolean {
  const supabaseBase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseBase) return false;
  try {
    const target = new URL(candidateUrl);
    const allowed = new URL(supabaseBase);
    return target.origin === allowed.origin && target.protocol === allowed.protocol;
  } catch {
    return false;
  }
}

function parseQuizPayload(rawText: string): QuizQuestion[] {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as { questions?: unknown };
  const list = Array.isArray(parsed) ? parsed : parsed?.questions;

  if (!Array.isArray(list) || list.length === 0) {
    throw new Error("لم يُرجع النموذج مصفوفة أسئلة صالحة.");
  }

  return list.slice(0, 10).map((item, idx) => {
    const q = item as Partial<QuizQuestion>;
    const options = Array.isArray(q.options)
      ? q.options.slice(0, 4).map((o) => String(o))
      : [];
    while (options.length < 4) {
      options.push(`خيار ${options.length + 1}`);
    }
    const rawIdx = typeof q.correctIndex === "number" ? q.correctIndex : 0;
    const correctIndex = Math.min(3, Math.max(0, Math.round(rawIdx)));

    return {
      question: String(q.question || `السؤال ${idx + 1}`),
      options,
      correctIndex,
      explanation: String(
        q.explanation || "راجع الفقرة المرتبطة بهذا المفهوم داخل المرجع."
      ),
    };
  });
}

async function callGeminiProvider(params: {
  apiKey: string;
  model: string;
  action: "summarize" | "quiz";
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey, apiVersion: "v1beta" });
  const targetModel = resolveTargetModel(params.model);

  const interaction = await ai.interactions.create({
    model: targetModel,
    input: params.userPrompt,
    system_instruction: params.systemPrompt,
    store: false,
    ...(params.action === "quiz"
      ? {
          response_format: {
            type: "text" as const,
            mime_type: "application/json" as const,
            schema: QUIZ_JSON_SCHEMA,
          },
        }
      : {}),
  });

  const text = interaction.output_text;
  if (!text) {
    throw new Error("لم يتم استلام استجابة نصية من Gemini API.");
  }
  return text;
}

async function callOpenAICompatibleProvider(params: {
  provider: "openrouter" | "groq";
  apiKey: string;
  model: string;
  action: "summarize" | "quiz";
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const endpoint =
    params.provider === "openrouter"
      ? "https://openrouter.ai/api/v1/chat/completions"
      : "https://api.groq.com/openai/v1/chat/completions";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${params.apiKey}`,
  };

  if (params.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://uniflow.app";
    headers["X-Title"] = "UniFlow";
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: params.model,
      temperature: params.action === "quiz" ? 0.3 : 0.4,
      messages: [
        { role: "system", content: params.systemPrompt },
        { role: "user", content: params.userPrompt },
      ],
      ...(params.action === "quiz"
        ? { response_format: { type: "json_object" } }
        : {}),
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `فشل الاتصال بمزوّد ${params.provider} (${res.status}): ${errText.slice(0, 180)}`
    );
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("استجابة فارغة من النموذج.");
  }
  return content;
}

export async function POST(request: NextRequest) {
  let isSharedKey = false;
  try {
    // حماية المسار عند تفعيل Supabase (يدعم كوكيز الويب أو Bearer token من تطبيق أندرويد)
    if (isSupabaseConfigured()) {
      const supabase = await createServerSupabaseClient();
      const authHeader = request.headers.get("authorization") ?? "";
      const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
        ? authHeader.slice(7).trim()
        : "";
      const {
        data: { user },
      } = bearerToken
        ? (await supabase?.auth.getUser(bearerToken)) ?? { data: { user: null } }
        : (await supabase?.auth.getUser()) ?? { data: { user: null } };
      if (!user) {
        return jsonWithCors(
          request,
          { error: "يجب تسجيل الدخول أولاً لاستخدام المساعد الذكي." },
          { status: 401 }
        );
      }
    }

    const formData = await request.formData();
    const actionRaw = String(formData.get("action") ?? "");
    const action = actionRaw === "quiz" ? "quiz" : actionRaw === "summarize" ? "summarize" : null;
    if (!action) {
      return jsonWithCors(
        request,
        { error: "نوع العملية غير صالح." },
        { status: 400 }
      );
    }

    const providerRaw = String(formData.get("provider") ?? "gemini");
    const provider: AiProvider =
      providerRaw === "openrouter" || providerRaw === "groq"
        ? providerRaw
        : "gemini";
    const resolvedKey = resolveAiServerApiKey({
      headerKey: request.headers.get("x-gemini-api-key"),
      bodyKey: String(formData.get("apiKey") ?? ""),
      provider,
    });
    const apiKey = resolvedKey.apiKey;
    isSharedKey = resolvedKey.isSharedKey;
    const model = String(formData.get("model") ?? "").trim();
    const title = String(formData.get("title") ?? "مرجع دراسي").trim();
    const courseName = String(formData.get("courseName") ?? "").trim();

    if (!apiKey) {
      return jsonWithCors(
        request,
        {
          error:
            "لم يتم ضبط مفتاح API بعد. يرجى إدخال المفتاح من صفحة الإعدادات.",
        },
        { status: 400 }
      );
    }

    // قراءة ملف PDF إما مباشرة من الطلب أو عبر رابط Supabase الموقع المسموح به
    let pdfBuffer: ArrayBuffer | null = null;
    const uploadedFile = formData.get("file");
    const pdfUrl = String(formData.get("pdfUrl") ?? "").trim();

    if (uploadedFile instanceof File && uploadedFile.size > 0) {
      pdfBuffer = await uploadedFile.arrayBuffer();
    } else if (pdfUrl) {
      if (!isAllowedSupabaseUrl(pdfUrl)) {
        return jsonWithCors(
          request,
          { error: "رابط الملف غير مصرح به." },
          { status: 403 }
        );
      }
      const fileRes = await fetch(pdfUrl);
      if (!fileRes.ok) {
        return jsonWithCors(
          request,
          { error: "تعذر تنزيل ملف PDF من التخزين السحابي." },
          { status: 400 }
        );
      }
      pdfBuffer = await fileRes.arrayBuffer();
    }

    if (!pdfBuffer) {
      return jsonWithCors(
        request,
        { error: "لم يتم العثور على ملف PDF لتحليله." },
        { status: 400 }
      );
    }

    const { totalPages, text } = await extractText(new Uint8Array(pdfBuffer), {
      mergePages: true,
    });

    const extractedText = (text ?? "").replace(/\s+\n/g, "\n").trim();
    if (extractedText.length < 20) {
      return jsonWithCors(
        request,
        {
          error:
            "لم يُعثر على نص قابل للاستخراج داخل ملف PDF (قد يكون الملف عبارة عن صور ممسوحة ضوئياً).",
        },
        { status: 422 }
      );
    }

    const clippedText = extractedText.slice(0, MAX_CONTEXT_CHARS);

    const systemPrompt =
      action === "summarize"
        ? `أنت مساعد أكاديمي جامعي خبير. مهمتك تلخيص المراجع الجامعية باللغة العربية الفصحى بأسلوب منظم وواضح بصيغة Markdown.
- ابدأ بعنوان رئيسي وملخص تنفيذي قصير.
- نظّم المحتوى إلى محاور واضحة ونقاط مركّزة (Bullet Points).
- أبرز المفاهيم والمصطلحات الأساسية (مع إبقاء المصطلحات الإنجليزية العلمية بين قوسين عند الحاجة).
- إذا وردت معادلات رياضية أو أكواد برمجية فاكتبها بصيغة LaTeX ($...$ أو $$...$$) أو كتل كود مناسبة.`
        : `أنت أستاذ جامعي محترف. مهمتك إنشاء اختبار تدريبي تفاعلي من 10 أسئلة اختيار من متعدد باللغة العربية اعتماداً فقط على محتوى المرجع المرفق.
أعد النتيجة بصيغة JSON فقط مطابقة تماماً للبنية التالية بدون أي نص خارجي:
{
  "questions": [
    {
      "question": "نص السؤال واضحاً؟",
      "options": ["الخيار أ", "الخيار ب", "الخيار ج", "الخيار د"],
      "correctIndex": 0,
      "explanation": "شرح موجز وواضح لسبب صحة الإجابة."
    }
  ]
}
تأكد أن عدد الأسئلة 10 بالضبط، وأن لكل سؤال 4 خيارات، وأن correctIndex رقم صحيح من 0 إلى 3.`;

    const userPrompt = `اسم المادة: ${courseName || "غير محدد"}
عنوان المرجع: ${title}
عدد الصفحات: ${totalPages}

نص المرجع المستخرج:
"""
${clippedText}
"""`;

    const rawOutput =
      provider === "gemini"
        ? await callGeminiProvider({
            apiKey,
            model: model || "gemini-2.5-flash",
            action,
            systemPrompt,
            userPrompt,
          })
        : await callOpenAICompatibleProvider({
            provider,
            apiKey,
            model:
              model ||
              (provider === "groq"
                ? "llama-3.3-70b-versatile"
                : "openai/gpt-4o-mini"),
            action,
            systemPrompt,
            userPrompt,
          });

    if (action === "summarize") {
      return jsonWithCors(request, {
        summary: rawOutput.trim(),
        totalPages,
      });
    }

    const questions = parseQuizPayload(rawOutput);
    return jsonWithCors(request, {
      questions,
      totalPages,
    });
  } catch (err) {
    if (isGeminiRateLimitError(err)) {
      return jsonWithCors(
        request,
        {
          error: isSharedKey
            ? SHARED_KEY_RATE_LIMIT_MESSAGE
            : "تم تجاوز حد الطلبات لمفتاح Gemini الحالي (429). انتظر دقيقة وأعد المحاولة.",
        },
        { status: 429 }
      );
    }
    const message =
      err instanceof Error
        ? err.message
        : "حدث خطأ غير متوقع أثناء معالجة الملف بالذكاء الاصطناعي.";
    return jsonWithCors(request, { error: message }, { status: 500 });
  }
}
