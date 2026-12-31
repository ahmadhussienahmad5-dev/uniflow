import { NextRequest } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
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

async function findAuthUserByEmail(
  adminClient: SupabaseClient,
  email: string
): Promise<User | null> {
  const target = email.trim().toLowerCase();
  const perPage = 1000;

  for (let page = 1; page <= 20; page++) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error || !data?.users) {
      console.error("[activate-with-code] listUsers failed:", error?.message);
      return null;
    }

    const match = data.users.find(
      (user) => (user.email ?? "").trim().toLowerCase() === target
    );
    if (match) return match;

    if (data.users.length < perPage) {
      break;
    }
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
  const baseUserMetadata: Record<string, unknown> = {
    full_name: roster.full_name,
    academic_id: academicId,
    student_group: studentGroup,
    ...(recoveryEmail ? { recovery_email: recoveryEmail } : {}),
  };

  let authUserId: string | null = roster.user_id ?? null;
  let effectiveEmail = universityEmail;
  let recoveredExistingAuthUser = false;

  const updateExistingAuthUser = async (
    userId: string,
    existingMetadata?: Record<string, unknown>
  ) => {
    return adminClient.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      user_metadata: {
        ...(existingMetadata ?? {}),
        ...baseUserMetadata,
      },
    });
  };

  if (authUserId) {
    const { data: updatedUser, error: updateErr } =
      await updateExistingAuthUser(authUserId);
    if (!updateErr && updatedUser.user) {
      effectiveEmail = updatedUser.user.email ?? universityEmail;
    } else {
      const errMsg = (updateErr?.message ?? "").toLowerCase();
      const isNotFound =
        updateErr?.status === 404 || errMsg.includes("not found");
      if (!isNotFound) {
        console.error(
          "[activate-with-code] updateUserById (linked) failed:",
          updateErr?.message
        );
        return jsonWithCors(
          request,
          {
            error:
              "تعذر تحديث كلمة المرور وتأكيد حساب المصادقة. يرجى المحاولة مرة أخرى.",
          },
          { status: 500 }
        );
      }
      // Stale roster.user_id pointing to a deleted auth user; recover via email lookup or fresh creation
      authUserId = null;
    }
  }

  if (!authUserId) {
    // 1) Check if an unactivated/incomplete auth.users record already exists for <academic_id>@student.ust.edu.ye
    // (e.g., student clicked "Send OTP" or tried signUp earlier before switching to coordinator code)
    const existingByEmail = await findAuthUserByEmail(
      adminClient,
      universityEmail
    );

    if (existingByEmail) {
      const { data: conflictingRoster } = await adminClient
        .from("students_roster")
        .select("academic_id")
        .eq("user_id", existingByEmail.id)
        .neq("academic_id", academicId)
        .maybeSingle();

      if (conflictingRoster) {
        return jsonWithCors(
          request,
          {
            error:
              "هذا البريد الجامعي مرتبط بالفعل برقم أكاديمي آخر. يرجى مراجعة منسق التخصص.",
          },
          { status: 409 }
        );
      }

      const { data: updatedExisting, error: updateExistingErr } =
        await updateExistingAuthUser(
          existingByEmail.id,
          (existingByEmail.user_metadata as Record<string, unknown> | undefined) ??
            {}
        );

      if (updateExistingErr || !updatedExisting.user) {
        console.error(
          "[activate-with-code] updateUserById (existing by email) failed:",
          updateExistingErr?.message
        );
        return jsonWithCors(
          request,
          {
            error:
              "وُجد حساب غير مكتمل لهذا الرقم الأكاديمي، لكن تعذر تحديث كلمة المرور وتفعيله. حاول مرة أخرى.",
          },
          { status: 500 }
        );
      }

      authUserId = updatedExisting.user.id;
      effectiveEmail = updatedExisting.user.email ?? universityEmail;
      recoveredExistingAuthUser = true;
    } else {
      // 2) Create a new confirmed auth user without triggering Supabase SMTP confirmation emails
      const { data: created, error: createErr } =
        await adminClient.auth.admin.createUser({
          email: universityEmail,
          password,
          email_confirm: true,
          user_metadata: baseUserMetadata,
        });

      if (!createErr && created.user) {
        authUserId = created.user.id;
        effectiveEmail = created.user.email ?? universityEmail;
      } else {
        const createMsg = (createErr?.message ?? "").toLowerCase();
        const isAlreadyExists =
          createErr?.status === 422 ||
          createMsg.includes("already") ||
          createMsg.includes("exists") ||
          createMsg.includes("registered");

        if (isAlreadyExists) {
          // Race-condition recovery: re-lookup the user and update password + confirm email
          const raceExisting = await findAuthUserByEmail(
            adminClient,
            universityEmail
          );
          if (raceExisting) {
            const { data: raceUpdated, error: raceUpdateErr } =
              await updateExistingAuthUser(
                raceExisting.id,
                (raceExisting.user_metadata as Record<string, unknown> | undefined) ??
                  {}
              );
            if (!raceUpdateErr && raceUpdated.user) {
              authUserId = raceUpdated.user.id;
              effectiveEmail = raceUpdated.user.email ?? universityEmail;
              recoveredExistingAuthUser = true;
            }
          }
        }

        if (!authUserId) {
          console.error(
            "[activate-with-code] createUser failed:",
            createErr?.status,
            createErr?.message
          );
          return jsonWithCors(
            request,
            {
              error: createErr?.message
                ? `تعذر إنشاء حساب المصادقة (${createErr.message}). يرجى المحاولة مجدداً أو إبلاغ منسق التخصص.`
                : "تعذر إنشاء حساب المصادقة لهذا الرقم الأكاديمي. يرجى المحاولة مجدداً.",
            },
            { status: 500 }
          );
        }
      }
    }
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
      recovered_existing_auth_user: recoveredExistingAuthUser,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    email: effectiveEmail,
    message: "تم تفعيل حسابك وربط جهازك بنجاح!",
  });
}
