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

const USER_OWNED_TABLES = [
  "chat_messages",
  "ai_messages",
  "ai_conversations",
  "study_sessions",
  "course_grades",
  "notes",
  "assignments",
  "lectures",
  "resources",
  "ai_settings",
  "announcements",
] as const;

export async function POST(request: NextRequest) {
  try {
    const verification = await verifyAdminRequest(request);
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
        { error: "لا يمكنك حذف حسابك الشخصي من لوحة المسؤول." },
        { status: 400 }
      );
    }

    const { data: targetProfile } = await adminClient
      .from("profiles")
      .select("id, email")
      .eq("id", targetUserId)
      .maybeSingle();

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
        { error: "لا يمكن حذف حساب المسؤول الرئيسي." },
        { status: 403 }
      );
    }

    // تنظيف ملفات الطالب من حاويات التخزين (best-effort)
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

    // حذف البيانات المرتبطة بالطالب قبل حذف سجل الملف الشخصي والمصادقة
    for (const table of USER_OWNED_TABLES) {
      const column = table === "announcements" ? "created_by" : "user_id";
      await adminClient.from(table).delete().eq(column, targetUserId);
    }

    await adminClient
      .from("student_notifications")
      .update({ created_by: null })
      .eq("created_by", targetUserId);

    await adminClient.from("profiles").delete().eq("id", targetUserId);

    const { error: deleteAuthError } =
      await adminClient.auth.admin.deleteUser(targetUserId);

    if (
      deleteAuthError &&
      !deleteAuthError.message.toLowerCase().includes("not found")
    ) {
      return jsonWithCors(
        request,
        { error: deleteAuthError.message || "تعذّر حذف حساب المصادقة." },
        { status: 500 }
      );
    }

    return jsonWithCors(request, {
      success: true,
      deletedUserId: targetUserId,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "تعذّر حذف حساب الطالب.";
    return jsonWithCors(request, { error: message }, { status: 500 });
  }
}
