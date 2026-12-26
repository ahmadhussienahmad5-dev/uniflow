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

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * Finalizes Option 1 (University Email OTP) activation after the student has
 * verified their OTP with Supabase Auth. Server verifies the JWT matches
 * `<academicId>@student.ust.edu.ye`, links students_roster, binds device_id,
 * assigns `student` role in user_roles, and writes an audit_logs entry.
 */
export async function POST(request: NextRequest) {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return jsonWithCors(
      request,
      { error: "إعدادات خادم التفعيل غير مكتملة." },
      { status: 503 }
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!bearerToken) {
    return jsonWithCors(
      request,
      { error: "جلسة التحقق مفقودة. يرجى إعادة التحقق برمز البريد الجامعي." },
      { status: 401 }
    );
  }

  const { data: userData, error: userErr } =
    await adminClient.auth.getUser(bearerToken);
  if (userErr || !userData.user) {
    return jsonWithCors(
      request,
      { error: "انتهت صلاحية جلسة التحقق. يرجى طلب رمز جديد." },
      { status: 401 }
    );
  }

  let body: { academicId?: string; deviceId?: string };
  try {
    body = (await request.json()) as { academicId?: string; deviceId?: string };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const academicId = cleanAcademicId(body.academicId ?? "");
  const deviceId = (body.deviceId ?? "").trim();

  if (!ACADEMIC_ID_REGEX.test(academicId)) {
    return jsonWithCors(
      request,
      { error: "الرقم الأكاديمي غير صالح." },
      { status: 400 }
    );
  }

  if (deviceId.length < 8 || deviceId.length > 128) {
    return jsonWithCors(
      request,
      { error: "تعذر قراءة معرّف الجهاز. يرجى إعادة المحاولة." },
      { status: 400 }
    );
  }

  const expectedEmail = buildUniversityEmail(academicId).toLowerCase();
  const actualEmail = (userData.user.email ?? "").toLowerCase();
  if (actualEmail !== expectedEmail) {
    return jsonWithCors(
      request,
      { error: "البريد الإلكتروني الموثّق لا يطابق الرقم الأكاديمي المدخل." },
      { status: 403 }
    );
  }

  const { data: roster } = await adminClient
    .from("students_roster")
    .select("academic_id, full_name, program_id, is_activated, user_id")
    .eq("academic_id", academicId)
    .maybeSingle();

  if (!roster) {
    return jsonWithCors(
      request,
      { error: "الرقم الأكاديمي غير موجود في كشوفات الطلبة." },
      { status: 404 }
    );
  }

  if (roster.user_id && roster.user_id !== userData.user.id) {
    return jsonWithCors(
      request,
      { error: "هذا الرقم الأكاديمي مرتبط بالفعل بحساب آخر." },
      { status: 409 }
    );
  }

  const { error: updateErr } = await adminClient
    .from("students_roster")
    .update({
      user_id: userData.user.id,
      bound_device_id: deviceId || null,
      is_activated: true,
      activation_code_hash: null,
    })
    .eq("academic_id", academicId);

  if (updateErr) {
    return jsonWithCors(
      request,
      { error: "تعذر تحديث سجل التفعيل في قاعدة البيانات." },
      { status: 500 }
    );
  }

  await adminClient.from("user_roles").upsert(
    {
      user_id: userData.user.id,
      role: "student",
      program_id: roster.program_id ?? null,
    },
    { onConflict: "user_id", ignoreDuplicates: true }
  );

  await writeAuditLog(adminClient, {
    actor_user_id: userData.user.id,
    actor_role: "student",
    action: "student_activated_with_otp",
    target_table: "students_roster",
    target_id: academicId,
    old_data: {
      is_activated: Boolean(roster.is_activated),
      program_id: roster.program_id ?? null,
    },
    new_data: {
      user_id: userData.user.id,
      is_activated: true,
      bound_device_id: deviceId || null,
      program_id: roster.program_id ?? null,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    message: "تم تفعيل حسابك الجامعي بنجاح!",
  });
}
