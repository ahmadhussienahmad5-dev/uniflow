import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { normalizeGeminiModel } from "@/lib/ai-config";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  SHARED_KEY_RATE_LIMIT_MESSAGE,
  isGeminiRateLimitError,
  resolveAiServerApiKey,
} from "@/lib/gemini-server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ScheduleGroup, StudentNotificationType } from "@/types/uniflow";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

const BROADCAST_JSON_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    body: { type: "string" },
    type: {
      type: "string",
      enum: ["assignment", "announcement", "exam", "lecture"],
    },
    target_group: {
      type: "string",
      enum: ["all", "A", "B"],
    },
    course_name: { type: "string" },
    doctor_name: { type: "string" },
    due_date: { type: "string" },
  },
  required: [
    "title",
    "body",
    "type",
    "target_group",
    "course_name",
    "doctor_name",
    "due_date",
  ],
};

interface CourseHint {
  name: string;
  code?: string;
  instructor?: string;
}

interface BroadcastDraft {
  title: string;
  body: string;
  type: StudentNotificationType;
  target_group: ScheduleGroup;
  course_name: string;
  doctor_name: string;
  due_date: string;
}

function parseDraftJson(rawText: string, fallbackMessage: string): BroadcastDraft {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as Partial<BroadcastDraft>;

  const validType: StudentNotificationType =
    parsed.type === "assignment" ||
    parsed.type === "exam" ||
    parsed.type === "lecture"
      ? parsed.type
      : "announcement";

  const validGroup: ScheduleGroup =
    parsed.target_group === "A" || parsed.target_group === "B"
      ? parsed.target_group
      : "all";

  return {
    title: String(parsed.title || "تنبيه دراسي جديد").trim(),
    body: String(parsed.body || fallbackMessage).trim(),
    type: validType,
    target_group: validGroup,
    course_name: String(parsed.course_name ?? "").trim(),
    doctor_name: String(parsed.doctor_name ?? "").trim(),
    due_date: String(parsed.due_date ?? "").trim(),
  };
}

export async function POST(request: NextRequest) {
  let isSharedKey = false;
  try {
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
          { error: "يجب تسجيل الدخول كمسؤول لاستخدام المذيع الذكي." },
          { status: 401 }
        );
      }

      if (supabase) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();

        const primaryAdmin =
          (user.email ?? "").toLowerCase() === "ahmadhussienahmad5@gmail.com";
        if (!primaryAdmin && profile?.role !== "admin") {
          return jsonWithCors(
            request,
            { error: "هذه الميزة مخصصة لمسؤول الدفعة فقط." },
            { status: 403 }
          );
        }
      }
    }

    const body = (await request.json()) as {
      message?: string;
      courses?: CourseHint[];
      apiKey?: string;
      model?: string;
    };

    const rawMessage = (body.message ?? "").trim();
    if (!rawMessage) {
      return jsonWithCors(
        request,
        { error: "أدخل نص الرسالة أو التنبيه المختصر أولاً." },
        { status: 400 }
      );
    }

    const resolvedKey = resolveAiServerApiKey({
      headerKey: request.headers.get("x-gemini-api-key"),
      bodyKey: body.apiKey,
      provider: "gemini",
    });
    const apiKey = resolvedKey.apiKey;
    isSharedKey = resolvedKey.isSharedKey;

    if (!apiKey) {
      return jsonWithCors(
        request,
        {
          error:
            "لم يتم ضبط مفتاح Gemini API. أدخل المفتاح من الإعدادات أو عبر متغير GEMINI_API_KEY في الخادم.",
        },
        { status: 400 }
      );
    }

    const coursesList = Array.isArray(body.courses) ? body.courses : [];
    const coursesContext =
      coursesList.length > 0
        ? coursesList
            .map(
              (c) =>
                `- ${c.name}${c.code ? ` (${c.code})` : ""}${
                  c.instructor ? ` — ${c.instructor}` : ""
                }`
            )
            .join("\n")
        : "تصميم الويب، التصميم المنطقي الرقمي، برمجة الحاسوب (2)، الإحصاء والاحتمالات، الرياضيات (2)، أساسيات تقنية المعلومات، مهارات اللغة العربية (2)، مهارات اللغة الإنجليزية (2)";

    const todayIso = new Date().toISOString().slice(0, 10);
    const weekdayName = new Intl.DateTimeFormat("ar-SA", {
      weekday: "long",
    }).format(new Date());

    const systemInstruction = `أنت «المذيع الذكي» لمنصة UniFlow الجامعية لطلاب تقنية المعلومات.
مهمتك تحويل رسالة قصيرة أو غير رسمية يكتبها مسؤول الدفعة إلى إشعار طلابي احترافي وواضح ومباشر باللغة العربية الفصحى، مع استخراج البيانات المهيكلة بدقة بصيغة JSON فقط.

قواعد الاستخراج:
1. "title": عنوان قصير وجذاب ومناسب للإشعار (مثال: "تكليف جديد في برمجة الحاسوب (2)").
2. "body": صياغة احترافية وواضحة ومهذبة للطلاب تتضمن كل التفاصيل المذكورة (المادة، الدكتور، المطلوب، الموعد، القاعة أو المجموعة إن وجدت).
3. "type": اختر واحداً فقط من:
   - "assignment": إذا كان تكليفاً أو واجباً أو مشروعاً أو تسليماً.
   - "exam": إذا كان اختباراً أو كويزاً أو امتحاناً عملياً/نصفياً/نهائياً.
   - "lecture": إذا كان متعلقاً بتغيير موعد/قاعة/إلغاء/تعويض محاضرة.
   - "announcement": للإعلانات والتنبيهات العامة الأخرى.
4. "target_group": اختر "A" إذا ذُكرت مجموعة A أو أ، أو "B" إذا ذُكرت مجموعة B أو ب، وإلا "all".
5. "course_name": طابق اسم المادة من قائمة مواد الدفعة أدناه إذا أمكن، أو اكتب اسم المادة كما ذُكر، أو "" إذا لم يُذكر.
6. "doctor_name": اسم الدكتور/المحاضر المذكور (أو المطابق للمادة)، أو "" إذا لم يُذكر.
7. "due_date": إذا ذُكر موعد أو يوم تسليم/اختبار، حوّله إلى صيغة تاريخ واضحة مثل "YYYY-MM-DD" (تاريخ اليوم هو ${todayIso} الموافق ${weekdayName})، أو اتركه "" إذا لم يُذكر أي موعد.

مواد الدفعة المعروفة:
${coursesContext}`;

    const targetModel = normalizeGeminiModel(body.model);
    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });

    const interaction = await ai.interactions.create({
      model: targetModel,
      input: `رسالة المسؤول المختصرة:\n"""\n${rawMessage}\n"""`,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: BROADCAST_JSON_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error("لم يتم استلام رد من Gemini API.");
    }

    const draft = parseDraftJson(rawText, rawMessage);
    return jsonWithCors(request, { draft, model: targetModel });
  } catch (error) {
    if (isGeminiRateLimitError(error)) {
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
      error instanceof Error
        ? error.message
        : "تعذّرت صياغة الإشعار عبر الذكاء الاصطناعي.";
    return jsonWithCors(request, { error: message }, { status: 500 });
  }
}
