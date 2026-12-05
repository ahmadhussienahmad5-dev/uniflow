import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyAdminRequest } from "@/lib/supabase/admin";
import type { StudentGroup, UserRole } from "@/types/uniflow";

export const runtime = "nodejs";

export async function OPTIONS(request: Request) {
  return corsOptionsResponse(request);
}

interface AdminUserSummary {
  id: string;
  full_name: string;
  email: string;
  student_group: StudentGroup;
  role: UserRole;
  created_at: string;
}

export async function GET(request: NextRequest) {
  try {
    const verification = await verifyAdminRequest(request);
    if (!verification.ok) {
      return verification.response;
    }

    const { adminClient } = verification;

    const [profilesRes, authUsersRes] = await Promise.all([
      adminClient
        .from("profiles")
        .select("id, full_name, email, student_group, role, created_at")
        .order("created_at", { ascending: false }),
      adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);

    if (profilesRes.error) {
      return jsonWithCors(
        request,
        { error: profilesRes.error.message },
        { status: 500 }
      );
    }

    const byId = new Map<string, AdminUserSummary>();

    for (const row of profilesRes.data ?? []) {
      const group: StudentGroup = row.student_group === "B" ? "B" : "A";
      const role: UserRole = row.role === "admin" ? "admin" : "student";
      byId.set(row.id, {
        id: row.id,
        full_name: row.full_name ?? "",
        email: row.email ?? "",
        student_group: group,
        role,
        created_at: row.created_at ?? new Date().toISOString(),
      });
    }

    // دمج أي حساب مسجل في auth.users لم يُنشأ له سجل في profiles بعد
    if (!authUsersRes.error && authUsersRes.data?.users) {
      for (const authUser of authUsersRes.data.users) {
        if (byId.has(authUser.id)) continue;
        const meta = (authUser.user_metadata ?? {}) as {
          full_name?: string;
          student_group?: string;
        };
        const group: StudentGroup = meta.student_group === "B" ? "B" : "A";
        byId.set(authUser.id, {
          id: authUser.id,
          full_name: meta.full_name ?? "",
          email: authUser.email ?? "",
          student_group: group,
          role: "student",
          created_at: authUser.created_at ?? new Date().toISOString(),
        });
      }
    }

    const users = Array.from(byId.values()).sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return jsonWithCors(request, { users });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "تعذّر جلب قائمة الطلاب.";
    return jsonWithCors(request, { error: message }, { status: 500 });
  }
}
