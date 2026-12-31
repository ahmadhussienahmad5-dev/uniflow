import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { cleanAcademicId } from "@/lib/attendance-auth";
import {
  createSupabaseAdminClient,
  writeAuditLog,
} from "@/lib/supabase-admin";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * POST /api/auth/change-password
 * Updates the signed-in student's password, clears `must_change_password = false`,
 * writes an append-only audit log entry, and returns a refreshed session so the JWT
 * immediately reflects `must_change_password = false` on Web and Capacitor Android.
 */
export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const adminClient = createSupabaseAdminClient();

  if (!supabaseUrl || !anonKey || !adminClient) {
    return jsonWithCors(
      request,
      { error: "إعدادات خادم المصادقة غير مكتملة." },
      { status: 503 }
    );
  }

  let body: { newPassword?: string; confirmPassword?: string };
  try {
    body = (await request.json()) as {
      newPassword?: string;
      confirmPassword?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const newPassword = (body.newPassword ?? "").trim();
  const confirmPassword = (body.confirmPassword ?? "").trim();

  if (newPassword.length < 6) {
    return jsonWithCors(
      request,
      { error: "يجب أن لا تقل كلمة المرور الجديدة عن 6 خانات." },
      { status: 400 }
    );
  }

  if (newPassword !== confirmPassword) {
    return jsonWithCors(
      request,
      { error: "كلمتا المرور غير متطابقتين." },
      { status: 400 }
    );
  }

  // Authenticate caller: Authorization Bearer token first, cookie fallback second
  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  let user: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, unknown>;
  } | null = null;

  if (bearerToken) {
    const { data, error } = await adminClient.auth.getUser(bearerToken);
    if (!error && data.user) {
      user = {
        id: data.user.id,
        email: data.user.email,
        user_metadata:
          (data.user.user_metadata as Record<string, unknown> | undefined) ?? {},
      };
    }
  }

  if (!user) {
    const cookieClient = createServerClient(supabaseUrl, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll() {
          // Read-only in API route
        },
      },
    });
    const { data } = await cookieClient.auth.getUser();
    if (data.user) {
      user = {
        id: data.user.id,
        email: data.user.email,
        user_metadata:
          (data.user.user_metadata as Record<string, unknown> | undefined) ?? {},
      };
    }
  }

  if (!user) {
    return jsonWithCors(
      request,
      { error: "انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى." },
      { status: 401 }
    );
  }

  const { data: rosterRow } = await adminClient
    .from("students_roster")
    .select("academic_id, program_id")
    .eq("user_id", user.id)
    .maybeSingle();

  const metaAcademicId =
    typeof user.user_metadata?.academic_id === "string"
      ? cleanAcademicId(user.user_metadata.academic_id)
      : "";
  const emailPrefixId =
    user.email && user.email.toLowerCase().endsWith("@student.ust.edu.ye")
      ? cleanAcademicId(user.email.split("@")[0] ?? "")
      : "";
  const resolvedAcademicId =
    (rosterRow?.academic_id as string | undefined) ||
    metaAcademicId ||
    emailPrefixId ||
    null;

  if (
    resolvedAcademicId &&
    (newPassword === resolvedAcademicId ||
      cleanAcademicId(newPassword) === resolvedAcademicId)
  ) {
    return jsonWithCors(
      request,
      {
        error:
          "يُمنع أن تطابق كلمة المرور الجديدة رقمك الأكاديمي. يرجى اختيار كلمة مرور مختلفة.",
      },
      { status: 400 }
    );
  }

  const previousMustChange = Boolean(
    user.user_metadata?.must_change_password === true
  );

  const { data: updated, error: updateErr } =
    await adminClient.auth.admin.updateUserById(user.id, {
      password: newPassword,
      email_confirm: true,
      user_metadata: {
        ...(user.user_metadata ?? {}),
        must_change_password: false,
      },
    });

  if (updateErr || !updated.user) {
    console.error("[change-password] updateUserById failed:", updateErr?.message);
    return jsonWithCors(
      request,
      {
        error: updateErr?.message
          ? `تعذر تحديث كلمة المرور (${updateErr.message}).`
          : "تعذر تحديث كلمة المرور. يرجى المحاولة مجدداً.",
      },
      { status: 500 }
    );
  }

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: "student",
    action: "student_password_changed",
    target_table: "students_roster",
    target_id: resolvedAcademicId ?? user.id,
    old_data: {
      must_change_password: previousMustChange,
      program_id: rosterRow?.program_id ?? null,
    },
    new_data: {
      must_change_password: false,
      program_id: rosterRow?.program_id ?? null,
      changed_at: new Date().toISOString(),
    },
  });

  // Issue a fresh session immediately so the client JWT has must_change_password = false
  let refreshedSession: { access_token: string; refresh_token: string } | null =
    null;
  const effectiveEmail = updated.user.email ?? user.email;
  if (effectiveEmail) {
    const ephemeralClient = createClient(supabaseUrl, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    const { data: signInData } = await ephemeralClient.auth.signInWithPassword({
      email: effectiveEmail,
      password: newPassword,
    });
    if (signInData?.session) {
      refreshedSession = {
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
      };
    }
  }

  return jsonWithCors(request, {
    ok: true,
    message: "تم تحديث كلمة المرور بنجاح!",
    session: refreshedSession,
  });
}
