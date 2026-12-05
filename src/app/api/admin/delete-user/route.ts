import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import {
  PRIMARY_ADMIN_EMAIL,
  verifyAdminRequest,
} from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

const USER_OWNED_TABLES: ReadonlyArray<{ table: string; column: string }> = [
  { table: "chat_messages", column: "user_id" },
  { table: "ai_messages", column: "user_id" },
  { table: "ai_conversations", column: "user_id" },
  { table: "study_sessions", column: "user_id" },
  { table: "course_grades", column: "user_id" },
  { table: "grades", column: "user_id" },
  { table: "notes", column: "user_id" },
  { table: "assignments", column: "user_id" },
  { table: "tasks", column: "user_id" },
  { table: "lectures", column: "user_id" },
  { table: "resources", column: "user_id" },
  { table: "ai_settings", column: "user_id" },
  { table: "announcements", column: "created_by" },
];

const SHARED_NULLIFY_TABLES: ReadonlyArray<{ table: string; column: string }> = [
  { table: "courses", column: "user_id" },
  { table: "weekly_schedule", column: "user_id" },
  { table: "student_notifications", column: "created_by" },
];

function isMissingTableError(error: {
  code?: string | null;
  message?: string | null;
} | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

export async function POST(request: NextRequest) {
  try {
    const verification = await verifyAdminRequest(request, {
      primaryAdminOnly: true,
    });
    if (!verification.ok) {
      return verification.response;
    }

    const { adminClient, user: adminUser } = verification;

    const body = (await request.json().catch(() => ({}))) as {
      userId?: string;
    };
    const targetUserId =
      typeof body.userId === "string" ? body.userId.trim() : "";

    if (!targetUserId) {
      return jsonWithCors(
        request,
        { error: "معرّف الطالب (userId) مطلوب." },
        { status: 400 }
      );
    }

    if (targetUserId === adminUser.id) {
      return jsonWithCors(
        request,
        { error: "لا يمكن حذف حساب المسؤول الرئيسي نفسه." },
        { status: 400 }
      );
    }

    const { data: targetProfile, error: profileLookupError } = await adminClient
      .from("profiles")
      .select("id, email")
      .eq("id", targetUserId)
      .maybeSingle();

    if (profileLookupError && !isMissingTableError(profileLookupError)) {
      return jsonWithCors(
        request,
        {
          error: `تعذّر التحقق من بيانات الطالب في جدول profiles: ${profileLookupError.message}`,
        },
        { status: 500 }
      );
    }

    const { data: targetAuthRes } =
      await adminClient.auth.admin.getUserById(targetUserId);

    const targetEmail = (
      targetAuthRes?.user?.email ||
      targetProfile?.email ||
      ""
    ).toLowerCase();

    if (targetEmail === PRIMARY_ADMIN_EMAIL) {
      return jsonWithCors(
        request,
        { error: "لا يمكن حذف حساب المسؤول الرئيسي نفسه." },
        { status: 400 }
      );
    }

    // 1) تنظيف ملفات الطالب من حاويات التخزين (best-effort)
    for (const bucket of ["resources", "notes-media"] as const) {
      try {
        const { data: files } = await adminClient.storage
          .from(bucket)
          .list(targetUserId, { limit: 500 });
        if (files && files.length > 0) {
          const paths = files
            .filter((f) => f.name)
            .map((f) => `${targetUserId}/${f.name}`);
          if (paths.length > 0) {
            await adminClient.storage.from(bucket).remove(paths);
          }
        }
      } catch {
        // تجاهل أخطاء التخزين الاختيارية حتى لا تعيق حذف الحساب
      }
    }

    // 2) حذف جميع السجلات التابعة للطالب أولاً لتجنب فشل Foreign Key
    for (const { table, column } of USER_OWNED_TABLES) {
      const { error: deleteRowError } = await adminClient
        .from(table)
        .delete()
        .eq(column, targetUserId);

      if (deleteRowError && !isMissingTableError(deleteRowError)) {
        return jsonWithCors(
          request,
          {
            error: `فشل حذف سجلات الطالب من جدول "${table}": ${deleteRowError.message}`,
          },
          { status: 500 }
        );
      }
    }

    // 3) فك ارتباط معرف الطالب عن الجداول المشتركة بدون حذف محتوى الدفعة
    for (const { table, column } of SHARED_NULLIFY_TABLES) {
      const { error: nullifyError } = await adminClient
        .from(table)
        .update({ [column]: null })
        .eq(column, targetUserId);

      if (nullifyError && !isMissingTableError(nullifyError)) {
        return jsonWithCors(
          request,
          {
            error: `فشل فك ارتباط الطالب في جدول "${table}": ${nullifyError.message}`,
          },
          { status: 500 }
        );
      }
    }

    // 4) حذف سجل الملف الشخصي من جدول profiles
    const { error: deleteProfileError } = await adminClient
      .from("profiles")
      .delete()
      .eq("id", targetUserId);

    if (deleteProfileError && !isMissingTableError(deleteProfileError)) {
      return jsonWithCors(
        request,
        {
          error: `فشل حذف حساب الطالب من جدول "profiles": ${deleteProfileError.message}`,
        },
        { status: 500 }
      );
    }

    // 5) حذف الحساب نهائياً من نظام المصادقة (auth.users)
    const { error: deleteAuthError } =
      await adminClient.auth.admin.deleteUser(targetUserId);

    if (
      deleteAuthError &&
      !deleteAuthError.message.toLowerCase().includes("not found")
    ) {
      return jsonWithCors(
        request,
        {
          error: `فشل حذف حساب المصادقة في Supabase Auth: ${deleteAuthError.message}`,
        },
        { status: 500 }
      );
    }

    return jsonWithCors(request, {
      success: true,
      deletedUserId: targetUserId,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? `خطأ غير متوقع أثناء حذف الحساب: ${error.message}`
        : "تعذّر حذف حساب الطالب لسبب غير معروف.";
    return jsonWithCors(request, { error: message }, { status: 500 });
  }
}
