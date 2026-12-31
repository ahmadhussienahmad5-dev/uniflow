import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  ACADEMIC_ID_REGEX,
  buildUniversityEmail,
  cleanAcademicId,
} from "@/lib/attendance-auth";
import {
  createSupabaseAdminClient,
  writeAuditLog,
} from "@/lib/supabase-admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 12;

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * Authenticates a student by 12-digit academic ID.
 * Supports BOTH:
 * - Newly activated students (`<academic_id>@student.ust.edu.ye`)
 * - Legacy Gmail-linked accounts (e.g. developer Super Admin linked via students_roster.user_id -> auth.users.email)
 * Without ever exposing the private linked email address to unauthenticated callers.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  let body: { academicId?: string; password?: string; deviceId?: string };
  try {
    body = (await request.json()) as {
      academicId?: string;
      password?: string;
      deviceId?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const academicId = cleanAcademicId(body.academicId ?? "");
  const password = body.password ?? "";
  const deviceId = (body.deviceId ?? "").trim();

  if (!ACADEMIC_ID_REGEX.test(academicId) || !password) {
    return jsonWithCors(
      request,
      { error: "يرجى إدخال الرقم الأكاديمي (12 رقماً) وكلمة المرور." },
      { status: 400 }
    );
  }

  const limit = checkRateLimit(
    [`academic-login:ip:${ip}`, `academic-login:id:${academicId}`],
    MAX_ATTEMPTS,
    WINDOW_MS
  );
  if (!limit.allowed) {
    return jsonWithCors(
      request,
      {
        code: "RATE_LIMITED",
        error:
          "تم تجاوز عدد محاولات تسجيل الدخول. يرجى الانتظار بضع دقائق ثم المحاولة مرة أخرى.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const adminClient = createSupabaseAdminClient();

  if (!supabaseUrl || !anonKey || !adminClient) {
    return jsonWithCors(
      request,
      { code: "SERVER_UNCONFIGURED", error: "إعدادات خادم المصادقة غير مكتملة." },
      { status: 503 }
    );
  }

  let resolvedEmail = buildUniversityEmail(academicId);
  let rosterFound = false;
  let rosterBoundDeviceId: string | null = null;
  let rosterProgramId: string | null = null;

  const { data: roster } = await adminClient
    .from("students_roster")
    .select("academic_id, user_id, is_activated, bound_device_id, program_id")
    .eq("academic_id", academicId)
    .maybeSingle();

  if (roster) {
    rosterFound = true;
    rosterBoundDeviceId = roster.bound_device_id ?? null;
    rosterProgramId = roster.program_id ?? null;

    if (!roster.is_activated) {
      return jsonWithCors(
        request,
        {
          code: "ACCOUNT_NOT_ACTIVATED",
          error:
            "حسابك غير مفعّل بعد. يرجى الضغط على «تفعيل الحساب لأول مرة» وإدخال كود المنسق المؤقت.",
        },
        { status: 403 }
      );
    }

    if (roster.user_id) {
      const { data: authUserData } = await adminClient.auth.admin.getUserById(
        roster.user_id
      );
      if (authUserData?.user?.email) {
        resolvedEmail = authUserData.user.email;
      }
    }
  }

  const ephemeralClient = createClient(supabaseUrl, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data: signInData, error: signInError } =
    await ephemeralClient.auth.signInWithPassword({
      email: resolvedEmail,
      password,
    });

  if (signInError || !signInData.session) {
    const msg = (signInError?.message ?? "").toLowerCase();
    if (msg.includes("email not confirmed")) {
      return jsonWithCors(
        request,
        {
          code: "ACCOUNT_NOT_ACTIVATED",
          error:
            "حسابك غير مفعّل بعد. يرجى إكمال التفعيل عبر رمز التحقق أو كود المنسق.",
        },
        { status: 403 }
      );
    }

    return jsonWithCors(
      request,
      {
        code: "INVALID_CREDENTIALS",
        error: rosterFound
          ? "كلمة المرور غير صحيحة. تأكد من إدخالها بشكل صحيح وحاول مجدداً."
          : "الرقم الأكاديمي غير مسجّل أو كلمة المرور غير صحيحة. تأكد من الرقم الأكاديمي (12 رقماً) أو راجع منسق التخصص.",
      },
      { status: 401 }
    );
  }

  // Bind device_id on first login if roster record has no bound device yet
  if (rosterFound && !rosterBoundDeviceId && deviceId.length >= 8) {
    await adminClient
      .from("students_roster")
      .update({ bound_device_id: deviceId })
      .eq("academic_id", academicId);

    await writeAuditLog(adminClient, {
      actor_user_id: signInData.user?.id ?? null,
      actor_role: "student",
      action: "student_device_bound_on_login",
      target_table: "students_roster",
      target_id: academicId,
      old_data: { bound_device_id: null, program_id: rosterProgramId },
      new_data: { bound_device_id: deviceId, program_id: rosterProgramId },
    });
  }

  return jsonWithCors(request, {
    ok: true,
    session: {
      access_token: signInData.session.access_token,
      refresh_token: signInData.session.refresh_token,
    },
  });
}
