import { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { ACADEMIC_ID_REGEX, cleanAcademicId } from "@/lib/attendance-auth";
import {
  createSupabaseAdminClient,
  writeAuditLog,
} from "@/lib/supabase-admin";
import { getClientIp } from "@/lib/rate-limit";

const DEVICE_ID_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

function extractJwtIssuedAtMs(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    ) as { iat?: number };
    return typeof payload.iat === "number" ? payload.iat * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * POST /api/auth/verify-device
 * Lightweight Zero-Trust session check for student accounts:
 * - Compares current `deviceId` against `students_roster.bound_device_id`.
 * - Rejects mismatched devices (HTTP 403) so old/unauthorized sessions are signed out automatically.
 * - Rejects pre-reset sessions when a coordinator has executed `reset_device` so an old device
 *   cannot silently re-bind before the student signs in on their new device.
 * - Ignores staff-only accounts (users without a `students_roster` row).
 */
export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const adminClient = createSupabaseAdminClient();

  if (!supabaseUrl || !anonKey || !adminClient) {
    return jsonWithCors(
      request,
      { ok: true, status: "server_unconfigured" },
      { status: 200 }
    );
  }

  let body: {
    deviceId?: string;
    device_id?: string;
    deviceLabel?: string;
    device_label?: string;
    isFreshSignIn?: boolean;
  };
  try {
    body = (await request.json()) as {
      deviceId?: string;
      device_id?: string;
      deviceLabel?: string;
      device_label?: string;
      isFreshSignIn?: boolean;
    };
  } catch {
    body = {};
  }

  const deviceId = (body.deviceId ?? body.device_id ?? "").trim();
  const rawLabel = (body.deviceLabel ?? body.device_label ?? "").trim();
  const deviceLabel = rawLabel ? rawLabel.slice(0, 120) : null;
  const isFreshSignIn = Boolean(body.isFreshSignIn);

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  let user: {
    id: string;
    email?: string | null;
    last_sign_in_at?: string | null;
  } | null = null;
  let tokenIssuedAtMs: number | null = null;

  if (bearerToken) {
    const { data, error } = await adminClient.auth.getUser(bearerToken);
    if (!error && data.user) {
      user = {
        id: data.user.id,
        email: data.user.email,
        last_sign_in_at: data.user.last_sign_in_at ?? null,
      };
      tokenIssuedAtMs = extractJwtIssuedAtMs(bearerToken);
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
        last_sign_in_at: data.user.last_sign_in_at ?? null,
      };
    }
  }

  if (!user) {
    return jsonWithCors(
      request,
      { ok: false, code: "UNAUTHENTICATED", error: "الجلسة غير صالحة." },
      { status: 401 }
    );
  }

  // Locate student's roster row by user_id (or university email fallback)
  interface RosterDeviceRow {
    academic_id: string;
    program_id: string | null;
    bound_device_id: string | null;
    last_device_reset_at: string | null;
    is_activated: boolean;
  }

  let roster: RosterDeviceRow | null = null;

  const { data: byUserId } = await adminClient
    .from("students_roster")
    .select(
      "academic_id, program_id, bound_device_id, last_device_reset_at, is_activated"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (byUserId) {
    roster = byUserId as RosterDeviceRow;
  } else if (
    user.email &&
    user.email.toLowerCase().endsWith("@student.ust.edu.ye")
  ) {
    const maybeId = cleanAcademicId(user.email.split("@")[0] ?? "");
    if (ACADEMIC_ID_REGEX.test(maybeId)) {
      const { data: byAcademicId } = await adminClient
        .from("students_roster")
        .select(
          "academic_id, program_id, bound_device_id, last_device_reset_at, is_activated"
        )
        .eq("academic_id", maybeId)
        .maybeSingle();
      if (byAcademicId) {
        roster = byAcademicId as RosterDeviceRow;
      }
    }
  }

  // Non-roster accounts (e.g., staff-only accounts) are never locked by student device lock
  if (!roster) {
    return jsonWithCors(request, { ok: true, status: "not_student_roster" });
  }

  if (!DEVICE_ID_REGEX.test(deviceId)) {
    return jsonWithCors(
      request,
      {
        ok: false,
        code: "DEVICE_ID_REQUIRED",
        error:
          "يرجى تحديث تطبيق UniFlow إلى آخر إصدار لتفعيل حماية الجهاز الواحد.",
      },
      { status: 426 }
    );
  }

  const ip = getClientIp(request);

  // Case 1: Bound to this exact device -> valid!
  if (roster.bound_device_id === deviceId) {
    return jsonWithCors(request, { ok: true, status: "matched" });
  }

  // Case 2: Bound to a DIFFERENT device -> revoke immediately!
  if (roster.bound_device_id && roster.bound_device_id !== deviceId) {
    await writeAuditLog(adminClient, {
      actor_user_id: user.id,
      actor_role: "student",
      action: "student_session_device_mismatch_revoked",
      target_table: "students_roster",
      target_id: roster.academic_id,
      old_data: {
        program_id: roster.program_id,
        bound_device_preview: `••••${roster.bound_device_id.slice(-6)}`,
      },
      new_data: {
        program_id: roster.program_id,
        attempted_device_preview: `••••${deviceId.slice(-6)}`,
        device_label: deviceLabel,
        ip,
      },
    });

    return jsonWithCors(
      request,
      {
        ok: false,
        code: "ACCOUNT_BOUND_TO_OTHER_DEVICE",
        error:
          "هذا الحساب مرتبط بجهاز آخر بالفعل. لأسباب أمنية لا يمكن الدخول من جهازين؛ إذا غيّرت جهازك تواصل مع المنسق لفك الارتباط.",
      },
      { status: 403 }
    );
  }

  // Case 3: bound_device_id is NULL
  // If a coordinator recently reset this student's device AFTER this session was created,
  // do NOT let the old device silently re-bind — force re-login!
  if (!isFreshSignIn && roster.last_device_reset_at) {
    const resetMs = Date.parse(roster.last_device_reset_at);
    const sessionMs =
      tokenIssuedAtMs ??
      (user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : null);

    if (
      Number.isFinite(resetMs) &&
      sessionMs !== null &&
      Number.isFinite(sessionMs) &&
      sessionMs + 2000 < resetMs
    ) {
      return jsonWithCors(
        request,
        {
          ok: false,
          code: "DEVICE_RESET_RELOGIN_REQUIRED",
          error:
            "تم فك ارتباط جهازك بواسطة المنسق. يرجى تسجيل الدخول مجدداً من جهازك المعتمد لإعادة ربط الحساب.",
        },
        { status: 403 }
      );
    }
  }

  // Check reverse lock: ensure this device is not already bound to another active student
  const { data: otherOwner } = await adminClient
    .from("students_roster")
    .select("academic_id")
    .eq("bound_device_id", deviceId)
    .eq("is_activated", true)
    .neq("academic_id", roster.academic_id)
    .limit(1)
    .maybeSingle();

  if (otherOwner) {
    await writeAuditLog(adminClient, {
      actor_user_id: user.id,
      actor_role: "student",
      action: "student_login_device_conflict_blocked",
      target_table: "students_roster",
      target_id: roster.academic_id,
      old_data: { program_id: roster.program_id },
      new_data: {
        program_id: roster.program_id,
        conflicting_academic_id: otherOwner.academic_id,
        attempted_device_preview: `••••${deviceId.slice(-6)}`,
        device_label: deviceLabel,
        ip,
      },
    });

    return jsonWithCors(
      request,
      {
        ok: false,
        code: "DEVICE_OWNED_BY_OTHER_STUDENT",
        error:
          "هذا الجهاز مرتبط بحساب طالب آخر بالفعل. لا يمكن تشغيل أكثر من حساب على نفس الجهاز.",
      },
      { status: 403 }
    );
  }

  // Auto-bind NULL device on verified session
  await adminClient
    .from("students_roster")
    .update({ bound_device_id: deviceId })
    .eq("academic_id", roster.academic_id);

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: "student",
    action: "student_device_bound_on_session_verify",
    target_table: "students_roster",
    target_id: roster.academic_id,
    old_data: { bound_device_id: null, program_id: roster.program_id },
    new_data: {
      bound_device_id: deviceId,
      device_label: deviceLabel,
      program_id: roster.program_id,
    },
  });

  return jsonWithCors(request, { ok: true, status: "bound" });
}
