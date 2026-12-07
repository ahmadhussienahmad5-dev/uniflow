import { NextRequest } from "next/server";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { GoogleGenAI } from "@google/genai";
import { normalizeGeminiModel } from "@/lib/ai-config";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  SHARED_KEY_RATE_LIMIT_MESSAGE,
  isGeminiRateLimitError,
  resolveAiServerApiKey,
} from "@/lib/gemini-server";
import {
  PRIMARY_ADMIN_EMAIL,
  createAdminSupabaseClient,
} from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ChatRoomId } from "@/types/uniflow";

export const runtime = "nodejs";
export const maxDuration = 45;

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

const VALID_ROOM_IDS = new Set<ChatRoomId>(["general", "group_a", "group_b"]);

const ROOM_LABELS: Record<ChatRoomId, string> = {
  general: "عام للدفعة",
  group_a: "مجموعة A",
  group_b: "مجموعة B",
};

function isValidIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  return Number.isFinite(Date.parse(value));
}

async function resolveAdminContext(request: NextRequest): Promise<
  | { ok: true; dbClient: SupabaseClient; user: User }
  | { ok: false; response: ReturnType<typeof jsonWithCors> }
> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "إعدادات Supabase غير مكتملة في الخادم." },
        { status: 500 }
      ),
    };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const adminClient = createAdminSupabaseClient();
  const serverSupabase = await createServerSupabaseClient();

  let user: User | null = null;
  let userScopedClient: SupabaseClient | null = serverSupabase;

  if (bearerToken) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (url && anonKey) {
      const tokenClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { headers: { Authorization: `Bearer ${bearerToken}` } },
      });
      userScopedClient = tokenClient;
      const { data } = await tokenClient.auth.getUser(bearerToken);
      user = data.user ?? null;
    }
    if (!user && adminClient) {
      const { data } = await adminClient.auth.getUser(bearerToken);
      user = data.user ?? null;
    }
  } else if (serverSupabase) {
    const { data } = await serverSupabase.auth.getUser();
    user = data.user ?? null;
  }

  if (!user) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "يجب تسجيل الدخول كمسؤول لتوليد ملخص الدردشة." },
        { status: 401 }
      ),
    };
  }

  const dbClient = adminClient ?? userScopedClient;
  if (!dbClient) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "تعذّر تهيئة اتصال قاعدة البيانات." },
        { status: 500 }
      ),
    };
  }

  const isPrimaryAdmin =
    (user.email ?? "").toLowerCase() === PRIMARY_ADMIN_EMAIL;
  let isAdminRole = isPrimaryAdmin;

  if (!isAdminRole) {
    const { data: profile } = await dbClient
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role === "admin") {
      isAdminRole = true;
    } else if (userScopedClient) {
      const { data: rpcIsAdmin } = await userScopedClient.rpc("is_admin");
      if (rpcIsAdmin === true) {
        isAdminRole = true;
      }
    }
  }

  if (!isAdminRole) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "هذه الميزة مخصصة لمسؤول الدفعة فقط." },
        { status: 403 }
      ),
    };
  }

  return { ok: true, dbClient, user };
}

export async function POST(request: NextRequest) {
  let isSharedKey = false;

  try {
    const auth = await resolveAdminContext(request);
    if (!auth.ok) {
      return auth.response;
    }

    const body = (await request.json()) as {
      roomId?: string;
      localDate?: string;
      dayStartIso?: string;
      dayEndIso?: string;
      apiKey?: string;
      model?: string;
    };

    const roomIdRaw = (body.roomId ?? "general").trim() as ChatRoomId;
    if (!VALID_ROOM_IDS.has(roomIdRaw)) {
      return jsonWithCors(
        request,
        { error: "معرّف غرفة الدردشة غير صالح." },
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
            "لم يتم ضبط مفتاح Gemini API. أضف المفتاح من الإعدادات أو عبر متغير GEMINI_API_KEY في الخادم.",
        },
        { status: 400 }
      );
    }

    const summaryDate = isValidIsoDate(body.localDate)
      ? body.localDate.trim()
      : new Date().toISOString().slice(0, 10);

    const startIso = isValidTimestamp(body.dayStartIso)
      ? body.dayStartIso
      : `${summaryDate}T00:00:00.000Z`;
    const endIso = isValidTimestamp(body.dayEndIso)
      ? body.dayEndIso
      : `${summaryDate}T23:59:59.999Z`;

    const { data: todayMessages, error: fetchError } = await auth.dbClient
      .from("chat_messages")
      .select("sender_name, sender_group, course_tag, content, created_at")
      .eq("room_id", roomIdRaw)
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .order("created_at", { ascending: true })
      .limit(180);

    if (fetchError) {
      throw new Error(fetchError.message);
    }

    const rows = todayMessages ?? [];
    if (rows.length === 0) {
      return jsonWithCors(
        request,
        {
          error: `لا توجد رسائل مسجلة اليوم (${summaryDate}) في غرفة «${ROOM_LABELS[roomIdRaw]}» لتلخيصها بعد.`,
        },
        { status: 400 }
      );
    }

    const transcript = rows
      .map((m) => {
        const sender = (m.sender_name || "طالب").trim();
        const tag = m.course_tag ? ` [${m.course_tag}]` : "";
        const content = (m.content || "").replace(/\s+/g, " ").trim();
        return `- ${sender} (مجموعة ${m.sender_group || "A"})${tag}: ${content}`;
      })
      .join("\n")
      .slice(0, 35_000);

    const systemInstruction = `أنت مساعد أكاديمي ذكي في منصة UniFlow الجامعية.
مهمتك تلخيص رسائل اليوم في غرفة دردشة الدفعة (${ROOM_LABELS[roomIdRaw]}) في طلب واحد موجز ومفيد للطلاب.
القواعد الصارمة:
1. أعد الملخص باللغة العربية الفصحى الواضحة بصيغة نقاط مختصرة (Bullet Points) باستخدام علامة \`-\` فقط.
2. التزم بعدد **4 إلى 6 نقاط** فقط (لا أقل من 4 ولا أكثر من 6، وإذا كان النقاش قصيراً جداً فاجمع المحاور المتقاربة بوضوح).
3. ركّز على أهم النقاط الأكاديمية، القرارات أو المواعيد المتفق عليها، والأسئلة المهمة وإجاباتها.
4. لا تذكر مقدمات أو خواتيم إنشائية؛ ابدأ بالنقاط مباشرة.`;

    const userPrompt = `تاريخ اليوم: ${summaryDate}
الغرفة: ${ROOM_LABELS[roomIdRaw]}
عدد الرسائل: ${rows.length}

سجل رسائل اليوم:
"""
${transcript}
"""`;

    const targetModel = normalizeGeminiModel(body.model);
    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });

    const interaction = await ai.interactions.create({
      model: targetModel,
      input: userPrompt,
      system_instruction: systemInstruction,
      store: false,
    });

    const summaryText = interaction.output_text?.trim();
    if (!summaryText) {
      throw new Error("لم يتم استلام رد نصي من نموذج Gemini.");
    }

    const { data: savedSummary, error: upsertError } = await auth.dbClient
      .from("daily_chat_summaries")
      .upsert(
        {
          room_id: roomIdRaw,
          summary_date: summaryDate,
          summary_text: summaryText,
          messages_count: rows.length,
          created_by: auth.user.id,
        },
        { onConflict: "room_id,summary_date" }
      )
      .select()
      .single();

    if (upsertError) {
      throw new Error(upsertError.message);
    }

    return jsonWithCors(request, {
      summary: savedSummary,
      model: targetModel,
    });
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
        : "تعذّر توليد ملخص الدردشة اليومي.";
    return jsonWithCors(request, { error: message }, { status: 500 });
  }
}
