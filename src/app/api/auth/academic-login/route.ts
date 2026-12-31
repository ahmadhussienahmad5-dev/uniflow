import { NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  ACADEMIC_ID_REGEX,
  buildUniversityEmail,
  cleanAcademicId,
} from "@/lib/attendance-auth";
import {
  createSupabaseAdminClient,
  findAuthUserByEmail,
  writeAuditLog,
} from "@/lib/supabase-admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 12;
const DEVICE_ID_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

interface DeviceLockCheckResult {
  ok: true;
  needsBind: boolean;
}

interface DeviceLockCheckFailure {
  ok: false;
  code: "DEVICE_OWNED_BY_OTHER_STUDENT" | "ACCOUNT_BOUND_TO_OTHER_DEVICE";
  error: string;
}

/**
 * Enforces Strict Bidirectional Single-Device Lock on `students_roster.bound_device_id`:
 * (a) If `deviceId` is already bound to another active student -> reject HTTP 403.
 * (b) If student's `bound_device_id` is NULL -> allow & mark `needsBind = true`.
 * (c) If student's `bound_device_id` differs from `deviceId` -> reject HTTP 403.
 */
async function evaluateStrictDeviceLock(
  adminClient: SupabaseClient,
  params: {
    academicId: string;
    rosterBoundDeviceId: string | null;
    programId: string | null;
    actorUserId: string | null;
    deviceId: string;
    deviceLabel: string | null;
    ip: string;
  }
): Promise<DeviceLockCheckResult | DeviceLockCheckFailure> {
  const {
    academicId,
    rosterBoundDeviceId,
    programId,
    actorUserId,
    deviceId,
    deviceLabel,
    ip,
  } = params;

  // ج) إذا كان الحساب مرتبطاً بجهاز مختلف عن الجهاز الحالي -> رفض فوري
  if (rosterBoundDeviceId && rosterBoundDeviceId !== deviceId) {
    await writeAuditLog(adminClient, {
      actor_user_id: actorUserId,
      actor_role: "student",
      action: "student_login_device_mismatch_blocked",
      target_table: "students_roster",
      target_id: academicId,
      old_data: {
        program_id: programId,
        bound_device_preview: `••••${rosterBoundDeviceId.slice(-6)}`,
      },
      new_data: {
        program_id: programId,
        attempted_device_preview: `••••${deviceId.slice(-6)}`,
        device_label: deviceLabel,
        ip,
      },
    });
    return {
      ok: false,
      code: "ACCOUNT_BOUND_TO_OTHER_DEVICE",
      error:
        "هذا الحساب مرتبط بجهاز آخر بالفعل. لأسباب أمنية لا يمكن الدخول من جهازين؛ إذا غيّرت جهازك تواصل مع المنسق لفك الارتباط.",
    };
  }

  // أ) إذا كان الجهاز الحالي مرتبطاً بالفعل بطالب آخر نشط في students_roster -> رفض فوري
  const { data: otherOwner } = await adminClient
    .from("students_roster")
    .select("academic_id")
    .eq("bound_device_id", deviceId)
    .eq("is_activated", true)
    .neq("academic_id", academicId)
    .limit(1)
    .maybeSingle();

  if (otherOwner) {
    await writeAuditLog(adminClient, {
      actor_user_id: actorUserId,
      actor_role: "student",
      action: "student_login_device_conflict_blocked",
      target_table: "students_roster",
      target_id: academicId,
      old_data: {
        program_id: programId,
      },
      new_data: {
        program_id: programId,
        conflicting_academic_id: otherOwner.academic_id,
        attempted_device_preview: `••••${deviceId.slice(-6)}`,
        device_label: deviceLabel,
        ip,
      },
    });
    return {
      ok: false,
      code: "DEVICE_OWNED_BY_OTHER_STUDENT",
      error:
        "هذا الجهاز مرتبط بحساب طالب آخر بالفعل. لا يمكن تشغيل أكثر من حساب على نفس الجهاز.",
    };
  }

  // ب) إذا كان حساب الطالب غير مرتبط بجهاز بعد (NULL) -> ربط تلقائي
  return {
    ok: true,
    needsBind: !rosterBoundDeviceId,
  };
}

/**
 * Authenticates a student by 12-digit academic ID with:
 * - Strict Bidirectional Single-Device Login Lock (`students_roster.bound_device_id`)
 * - Seamless first-time auto-activation (`academic_id` as initial password -> `must_change_password = true`)
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  let body: {
    academicId?: string;
    password?: string;
    deviceId?: string;
    device_id?: string;
    deviceLabel?: string;
    device_label?: string;
  };
  try {
    body = (await request.json()) as {
      academicId?: string;
      password?: string;
      deviceId?: string;
      device_id?: string;
      deviceLabel?: string;
      device_label?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const academicId = cleanAcademicId(body.academicId ?? "");
  const password = (body.password ?? "").trim();
  const deviceId = (body.deviceId ?? body.device_id ?? "").trim();
  const rawLabel = (body.deviceLabel ?? body.device_label ?? "").trim();
  const deviceLabel = rawLabel ? rawLabel.slice(0, 120) : null;

  if (!ACADEMIC_ID_REGEX.test(academicId) || !password) {
    return jsonWithCors(
      request,
      { error: "يرجى إدخال الرقم الأكاديمي (12 رقماً) وكلمة المرور." },
      { status: 400 }
    );
  }

  // رفض أي طلب دخول طالب بدون معرّف جهاز صالح (حماية الجهاز الواحد)
  if (!DEVICE_ID_REGEX.test(deviceId)) {
    return jsonWithCors(
      request,
      {
        code: "DEVICE_ID_REQUIRED",
        error:
          "يرجى تحديث تطبيق UniFlow إلى آخر إصدار لتفعيل حماية الجهاز الواحد.",
      },
      { status: 426 }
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
      {
        code: "SERVER_UNCONFIGURED",
        error: "إعدادات خادم المصادقة غير مكتملة.",
      },
      { status: 503 }
    );
  }

  const { data: roster, error: rosterErr } = await adminClient
    .from("students_roster")
    .select(
      "academic_id, full_name, program_id, practical_group, user_id, is_activated, bound_device_id"
    )
    .eq("academic_id", academicId)
    .maybeSingle();

  if (rosterErr) {
    console.error(
      "[academic-login] students_roster query failed:",
      rosterErr.message
    );
    return jsonWithCors(
      request,
      { error: "حدث خطأ أثناء التحقق من كشف الطلبة. يرجى المحاولة مجدداً." },
      { status: 500 }
    );
  }

  // أ) التحقق من وجود الرقم الأكاديمي في الكشف الرسمي
  if (!roster) {
    return jsonWithCors(
      request,
      {
        code: "ROSTER_NOT_FOUND",
        error:
          "رقمك الأكاديمي غير مسجّل في الكشف الرسمي بعد، تواصل مع مسؤول الدفعة لإضافته.",
      },
      { status: 404 }
    );
  }

  const universityEmail = buildUniversityEmail(academicId);
  const studentGroup = roster.practical_group === "B" ? "B" : "A";
  let resolvedEmail = universityEmail;

  if (roster.user_id) {
    const { data: authUserData } = await adminClient.auth.admin.getUserById(
      roster.user_id
    );
    if (authUserData?.user?.email) {
      resolvedEmail = authUserData.user.email;
    }
  }

  const ephemeralClient = createClient(supabaseUrl, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // ب) محاولة تسجيل الدخول الاعتيادي عبر Supabase Auth
  const { data: initialSignInData, error: initialSignInError } =
    await ephemeralClient.auth.signInWithPassword({
      email: resolvedEmail,
      password,
    });

  if (!initialSignInError && initialSignInData.session) {
    const signedInUser = initialSignInData.user;

    // فرض قفل الجهاز الواحد ثنائي الاتجاه قبل إعادة الجلسة للطالب
    const deviceLock = await evaluateStrictDeviceLock(adminClient, {
      academicId,
      rosterBoundDeviceId: (roster.bound_device_id as string | null) ?? null,
      programId: (roster.program_id as string | null) ?? null,
      actorUserId: signedInUser?.id ?? null,
      deviceId,
      deviceLabel,
      ip,
    });

    if (!deviceLock.ok) {
      return jsonWithCors(
        request,
        { code: deviceLock.code, error: deviceLock.error },
        { status: 403 }
      );
    }

    const rosterUpdates: Record<string, unknown> = {};
    if (!roster.is_activated) {
      rosterUpdates.is_activated = true;
      rosterUpdates.activation_code_hash = null;
    }
    if (!roster.user_id && signedInUser?.id) {
      rosterUpdates.user_id = signedInUser.id;
    }
    if (deviceLock.needsBind) {
      rosterUpdates.bound_device_id = deviceId;
    }

    if (Object.keys(rosterUpdates).length > 0) {
      await adminClient
        .from("students_roster")
        .update(rosterUpdates)
        .eq("academic_id", academicId);

      if (deviceLock.needsBind) {
        await writeAuditLog(adminClient, {
          actor_user_id: signedInUser?.id ?? null,
          actor_role: "student",
          action: "student_device_bound_on_login",
          target_table: "students_roster",
          target_id: academicId,
          old_data: {
            bound_device_id: null,
            program_id: roster.program_id ?? null,
          },
          new_data: {
            bound_device_id: deviceId,
            device_label: deviceLabel,
            program_id: roster.program_id ?? null,
          },
        });
      }
    }

    if (signedInUser?.id) {
      await adminClient.from("user_roles").upsert(
        {
          user_id: signedInUser.id,
          role: "student",
          program_id: roster.program_id ?? null,
        },
        { onConflict: "user_id", ignoreDuplicates: true }
      );
    }

    const mustChangePassword = Boolean(
      signedInUser?.user_metadata?.must_change_password === true
    );

    return jsonWithCors(request, {
      ok: true,
      mustChangePassword,
      session: {
        access_token: initialSignInData.session.access_token,
        refresh_token: initialSignInData.session.refresh_token,
      },
    });
  }

  // ج) إذا لم يكن الحساب مفعّلاً بعد وكانت كلمة المرور المدخلة تطابق الرقم الأكاديمي نفسه -> تفعيل تلقائي
  const passwordMatchesAcademicId =
    password === academicId || cleanAcademicId(password) === academicId;

  if (!roster.is_activated) {
    if (!passwordMatchesAcademicId) {
      return jsonWithCors(
        request,
        {
          code: "FIRST_LOGIN_PASSWORD_MISMATCH",
          error:
            "للدخول لأول مرة: اكتب رقمك الأكاديمي في خانة الرقم الأكاديمي وفي خانة كلمة المرور معاً.",
        },
        { status: 401 }
      );
    }

    // فرض قفل الجهاز الواحد ثنائي الاتجاه قبل إنشاء أو تفعيل الحساب
    const deviceLock = await evaluateStrictDeviceLock(adminClient, {
      academicId,
      rosterBoundDeviceId: (roster.bound_device_id as string | null) ?? null,
      programId: (roster.program_id as string | null) ?? null,
      actorUserId: (roster.user_id as string | null) ?? null,
      deviceId,
      deviceLabel,
      ip,
    });

    if (!deviceLock.ok) {
      return jsonWithCors(
        request,
        { code: deviceLock.code, error: deviceLock.error },
        { status: 403 }
      );
    }

    const baseUserMetadata: Record<string, unknown> = {
      full_name: roster.full_name,
      academic_id: academicId,
      student_group: studentGroup,
      must_change_password: true,
    };

    let authUserId: string | null = roster.user_id ?? null;
    let effectiveEmail = universityEmail;
    let recoveredExistingAuthUser = false;

    const updateExistingAuthUser = async (
      userId: string,
      existingMetadata?: Record<string, unknown>
    ) => {
      return adminClient.auth.admin.updateUserById(userId, {
        password: academicId,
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
        recoveredExistingAuthUser = true;
      } else {
        const errMsg = (updateErr?.message ?? "").toLowerCase();
        const isNotFound =
          updateErr?.status === 404 || errMsg.includes("not found");
        if (!isNotFound) {
          console.error(
            "[academic-login] updateUserById (linked) failed:",
            updateErr?.message
          );
          return jsonWithCors(
            request,
            {
              error:
                "تعذر تفعيل حسابك تلقائياً حالياً. يرجى المحاولة مرة أخرى.",
            },
            { status: 500 }
          );
        }
        authUserId = null;
      }
    }

    if (!authUserId) {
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
                "هذا البريد الجامعي مرتبط بحساب آخر. يرجى مراجعة مسؤول الدفعة.",
            },
            { status: 409 }
          );
        }

        const { data: updatedExisting, error: updateExistingErr } =
          await updateExistingAuthUser(
            existingByEmail.id,
            (existingByEmail.user_metadata as
              | Record<string, unknown>
              | undefined) ?? {}
          );

        if (updateExistingErr || !updatedExisting.user) {
          console.error(
            "[academic-login] updateUserById (existing by email) failed:",
            updateExistingErr?.message
          );
          return jsonWithCors(
            request,
            {
              error:
                "تعذر تحديث الحساب القائم وإكمال التفعيل التلقائي. حاول مرة أخرى.",
            },
            { status: 500 }
          );
        }

        authUserId = updatedExisting.user.id;
        effectiveEmail = updatedExisting.user.email ?? universityEmail;
        recoveredExistingAuthUser = true;
      } else {
        const { data: created, error: createErr } =
          await adminClient.auth.admin.createUser({
            email: universityEmail,
            password: academicId,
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
            const raceExisting = await findAuthUserByEmail(
              adminClient,
              universityEmail
            );
            if (raceExisting) {
              const { data: raceUpdated, error: raceUpdateErr } =
                await updateExistingAuthUser(
                  raceExisting.id,
                  (raceExisting.user_metadata as
                    | Record<string, unknown>
                    | undefined) ?? {}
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
              "[academic-login] createUser failed:",
              createErr?.status,
              createErr?.message
            );
            return jsonWithCors(
              request,
              {
                error: createErr?.message
                  ? `تعذر إنشاء حساب الطالب تلقائياً (${createErr.message}).`
                  : "تعذر إنشاء حساب الطالب تلقائياً. يرجى المحاولة مجدداً.",
              },
              { status: 500 }
            );
          }
        }
      }
    }

    // ربط وتفعيل سجل الطالب مع حفظ device_id
    const { error: rosterUpdateErr } = await adminClient
      .from("students_roster")
      .update({
        user_id: authUserId,
        is_activated: true,
        activation_code_hash: null,
        bound_device_id: deviceLock.needsBind
          ? deviceId
          : (roster.bound_device_id as string),
      })
      .eq("academic_id", academicId);

    if (rosterUpdateErr) {
      console.error(
        "[academic-login] failed to update students_roster:",
        rosterUpdateErr.message
      );
      return jsonWithCors(
        request,
        {
          error:
            "تم تجهيز الحساب لكن تعذر ربطه بكشف الطلبة. يرجى المحاولة مرة أخرى.",
        },
        { status: 500 }
      );
    }

    // إسناد دور الطالب (دون المساس بأي دور أعلى قائم)
    await adminClient.from("user_roles").upsert(
      {
        user_id: authUserId,
        role: "student",
        program_id: roster.program_id ?? null,
      },
      { onConflict: "user_id", ignoreDuplicates: true }
    );

    await writeAuditLog(adminClient, {
      actor_user_id: authUserId,
      actor_role: "student",
      action: "student_auto_activated_first_login",
      target_table: "students_roster",
      target_id: academicId,
      old_data: {
        is_activated: false,
        program_id: roster.program_id ?? null,
      },
      new_data: {
        user_id: authUserId,
        is_activated: true,
        must_change_password: true,
        bound_device_id: deviceLock.needsBind
          ? deviceId
          : (roster.bound_device_id as string),
        device_label: deviceLabel,
        program_id: roster.program_id ?? null,
        recovered_existing_auth_user: recoveredExistingAuthUser,
      },
    });

    // تسجيل الدخول الفوري مباشرة دون أي إيميل تأكيد
    const { data: activatedSignIn, error: activatedSignInErr } =
      await ephemeralClient.auth.signInWithPassword({
        email: effectiveEmail,
        password: academicId,
      });

    if (activatedSignInErr || !activatedSignIn.session) {
      console.error(
        "[academic-login] immediate signIn after auto-activation failed:",
        activatedSignInErr?.message
      );
      return jsonWithCors(
        request,
        {
          error:
            "تم تفعيل حسابك لكن تعذر إنشاء جلسة الدخول تلقائياً. أعد الضغط على «تسجيل الدخول» الآن.",
        },
        { status: 500 }
      );
    }

    return jsonWithCors(request, {
      ok: true,
      mustChangePassword: true,
      session: {
        access_token: activatedSignIn.session.access_token,
        refresh_token: activatedSignIn.session.refresh_token,
      },
    });
  }

  // د) الحساب مفعّل مسبقاً وكلمة المرور غير صحيحة
  return jsonWithCors(
    request,
    {
      code: "INVALID_CREDENTIALS",
      error: "كلمة المرور غير صحيحة.",
    },
    { status: 401 }
  );
}
