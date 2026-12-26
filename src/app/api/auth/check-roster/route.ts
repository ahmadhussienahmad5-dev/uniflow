import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { cleanAcademicId, ACADEMIC_ID_REGEX } from "@/lib/attendance-auth";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_CHECKS_PER_WINDOW = 20;

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(
    [`check-roster:ip:${ip}`],
    MAX_CHECKS_PER_WINDOW,
    WINDOW_MS
  );
  if (!limit.allowed) {
    return jsonWithCors(
      request,
      {
        error:
          "تم تجاوز عدد محاولات التحقق المسموحة. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.",
        retryAfterSeconds: limit.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  let body: { academicId?: string };
  try {
    body = (await request.json()) as { academicId?: string };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const academicId = cleanAcademicId(body.academicId ?? "");
  if (!ACADEMIC_ID_REGEX.test(academicId)) {
    return jsonWithCors(
      request,
      { error: "يجب إدخال رقم أكاديمي صحيح مكوّن من 12 رقماً." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return jsonWithCors(
      request,
      { error: "إعدادات خادم التحقق غير مكتملة." },
      { status: 503 }
    );
  }

  const { data: rosterRow, error } = await adminClient
    .from("students_roster")
    .select("academic_id, is_activated, activation_code_hash")
    .eq("academic_id", academicId)
    .maybeSingle();

  if (error) {
    return jsonWithCors(
      request,
      { error: "تعذر التحقق من سجل الطالب حالياً. حاول لاحقاً." },
      { status: 500 }
    );
  }

  // Zero-Trust: never expose sensitive PII (name, group, email, device_id, hash)
  if (!rosterRow) {
    return jsonWithCors(request, {
      eligible: false,
      isActivated: false,
      hasCoordinatorCode: false,
    });
  }

  return jsonWithCors(request, {
    eligible: true,
    isActivated: Boolean(rosterRow.is_activated),
    hasCoordinatorCode: Boolean(rosterRow.activation_code_hash),
  });
}
