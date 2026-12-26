import { NextRequest } from "next/server";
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
import {
  normalizeActivationCode,
  verifyActivationCodeHash,
} from "@/lib/activation-code";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

interface ActivatePayload {
  academicId?: string;
  activationCode?: string;
  password?: string;
  recoveryEmail?: string;
  deviceId?: string;
}

function validateStrongPassword(password: string): string | null {
  if (password.length < 8) {
    return "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "يجب أن تحتوي كلمة المرور على حروف إنجليزية وأرقام معاً.";
  }
  return null;
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  let body: ActivatePayload;
  try {
    body = (await request.json()) as ActivatePayload;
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
      { error: "الرقم الأكاديمي يجب أن يتكون من 12 رقماً بالضبط." },
      { status: 400 }
    );
  }

  // Strict Rate Limiting: max 5 attempts per IP and per academicId within 15 minutes
  const rateCheck = checkRateLimit(
    [
      `activate-code:ip:${ip}`,
      `activate-code:academic:${academicId}`,
    ],
    MAX_ATTEMPTS,
    FIFTEEN_MINUTES_MS
  );
  if (!rateCheck.allowed) {
    return jsonWithCors(
      request,
      {
        error:
          "تم تجاوز الحد الأقصى لمحاولات التفعيل (5 محاولات خلال 15 دقيقة). يرجى الانتظار قبل المحاولة مجدداً.",
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateCheck.retryAfterSeconds) },
      }
    );
  }

  const activationCode = normalizeActivationCode(body.activationCode ?? "");
  if (activationCode.length !== 6) {
    return jsonWithCors(
      request,
      { error: "كود التفعيل المؤقت يجب أن يتكون من 6 خانات." },
      { status: 400 }
    );
  }

  const password = (body.password ?? "").trim();
  const passwordError = validateStrongPassword(password);
  if (passwordError) {
    return jsonWithCors(request, { error: passwordError }, { status: 400 });
  }

  const recoveryEmail = (body.recoveryEmail ?? "").trim().toLowerCase();
  if (recoveryEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryEmail)) {
    return jsonWithCors(
      request,
      { error: "صيغة بريد الاسترداد الإلكتروني غير صحيحة." },
      { status: 400 }
    );
  }

  const deviceId = (body.deviceId ?? "").trim();
  if (deviceId.length < 8 || deviceId.length > 128) {
    return jsonWithCors(
      request,
      { error: "تعذر قراءة معرّف الجهاز. يرجى إعادة المحاولة." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return jsonWithCors(
      request,
      { error: "إعدادات خادم التفعيل غير مكتملة." },
      { status: 503 }
    );
  }

  const { data: roster, error: rosterErr } = await adminClient
    .from("students_roster")
    .select(
      "academic_id, full_name, program_id, practical_group, user_id, is_activated, activation_code_hash"
    )
    .eq("academic_id", academicId)
    .maybeSingle();

  if (rosterErr) {
    return jsonWithCors(
      request,
      { error: "حدث خطأ أثناء التحقق من سجل الطالب." },
      { status: 500 }
    );
  }

  if (!roster) {
    return jsonWithCors(
      request,
      { error: "الرقم الأكاديمي غير مسجّل في كشوفات الطلبة." },
      { status: 404 }
    );
  }

  if (roster.is_activated) {
    return jsonWithCors(
      request,
      {
        error:
          "هذا الحساب مفعّل مسبقاً. يمكنك تسجيل الدخول مباشرة من صفحة الدخول.",
      },
      { status: 409 }
    );
  }

  if (!verifyActivationCodeHash(activationCode, roster.activation_code_hash)) {
    return jsonWithCors(
      request,
      {
        error:
          "كود التفعيل غير صحيح أو منتهي الصلاحية. راجع منسق التخصص للحصول على كود صالح.",
      },
      { status: 401 }
    );
  }

  const universityEmail = buildUniversityEmail(academicId);
  const studentGroup = roster.practical_group === "B" ? "B" : "A";
  let authUserId: string | null = roster.user_id ?? null;
  let effectiveEmail = universityEmail;

  if (authUserId) {
    const { data: updatedUser, error: updateErr } =
      await adminClient.auth.admin.updateUserById(authUserId, {
        password,
        email_confirm: true,
        user_metadata: {
          full_name: roster.full_name,
          academic_id: academicId,
          student_group: studentGroup,
          ...(recoveryEmail ? { recovery_email: recoveryEmail } : {}),
        },
      });
    if (updateErr || !updatedUser.user) {
      return jsonWithCors(
        request,
        { error: "تعذر تحديث بيانات حساب المصادقة. حاول مرة أخرى." },
        { status: 500 }
      );
    }
    effectiveEmail = updatedUser.user.email ?? universityEmail;
  } else {
    const { data: created, error: createErr } =
      await adminClient.auth.admin.createUser({
        email: universityEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: roster.full_name,
          academic_id: academicId,
          student_group: studentGroup,
          ...(recoveryEmail ? { recovery_email: recoveryEmail } : {}),
        },
      });

    if (createErr || !created.user) {
      return jsonWithCors(
        request,
        {
          error:
            "تعذر إنشاء حساب المصادقة لهذا الرقم الأكاديمي. قد يكون البريد مرتبطاً بحساب قائم مسبقاً.",
        },
        { status: 409 }
      );
    }
    authUserId = created.user.id;
    effectiveEmail = created.user.email ?? universityEmail;
  }

  // Update students_roster: link user_id, bind device, mark activated, clear used code
  const { error: rosterUpdateErr } = await adminClient
    .from("students_roster")
    .update({
      user_id: authUserId,
      bound_device_id: deviceId,
      is_activated: true,
      activation_code_hash: null,
    })
    .eq("academic_id", academicId);

  if (rosterUpdateErr) {
    return jsonWithCors(
      request,
      { error: "تم إنشاء الحساب ولكن تعذر ربط سجل الطالب. تواصل مع المنسق." },
      { status: 500 }
    );
  }

  // Assign student role in user_roles (never downgrade an existing elevated role)
  const { error: roleErr } = await adminClient.from("user_roles").upsert(
    {
      user_id: authUserId,
      role: "student",
      program_id: roster.program_id ?? null,
    },
    { onConflict: "user_id", ignoreDuplicates: true }
  );

  if (roleErr) {
    console.error("[activate-with-code] Failed to assign user_roles:", roleErr.message);
  }

  await writeAuditLog(adminClient, {
    actor_user_id: authUserId,
    actor_role: "student",
    action: "student_activated_with_code",
    target_table: "students_roster",
    target_id: academicId,
    old_data: {
      is_activated: false,
      program_id: roster.program_id ?? null,
    },
    new_data: {
      user_id: authUserId,
      is_activated: true,
      bound_device_id: deviceId,
      program_id: roster.program_id ?? null,
      recovery_email_set: Boolean(recoveryEmail),
    },
  });

  return jsonWithCors(request, {
    ok: true,
    email: effectiveEmail,
    message: "تم تفعيل حسابك وربط جهازك بنجاح!",
  });
}
