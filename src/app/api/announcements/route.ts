import { NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/announcements
 * Student-facing read-only feed of official staff announcements & exam news
 * filtered strictly to the student's practical group (A/B) and enrolled sections.
 */
export async function GET(request: NextRequest) {
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    return jsonWithCors(request, { announcements: [] });
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  let user: User | null = null;
  if (bearerToken) {
    const { data, error } = await adminClient.auth.getUser(bearerToken);
    if (!error && data.user) user = data.user;
  }
  if (!user) {
    const serverSupabase = await createServerSupabaseClient();
    if (serverSupabase) {
      const { data, error } = await serverSupabase.auth.getUser();
      if (!error && data.user) user = data.user;
    }
  }

  if (!user) {
    return jsonWithCors(
      request,
      { error: "يرجى تسجيل الدخول لعرض الإعلانات." },
      { status: 401 }
    );
  }

  const [studentRes, roleRes, annRes] = await Promise.all([
    adminClient
      .from("students_roster")
      .select("academic_id, practical_group")
      .eq("user_id", user.id)
      .maybeSingle(),
    adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle(),
    adminClient
      .from("staff_announcements")
      .select(
        "id, title, body, category, target_scope, section_id, exam_date, is_pinned, author_name, author_role, created_at"
      )
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (annRes.error) {
    // Gracefully degrade if table isn't migrated yet
    return jsonWithCors(request, { announcements: [] });
  }

  const isSuperAdmin = roleRes.data?.role === "super_admin";
  const student = studentRes.data ?? null;
  const practicalGroup = ((student?.practical_group as string | null) ?? "")
    .trim()
    .toUpperCase();

  let enrolledSectionSet = new Set<string>();
  if (student?.academic_id) {
    const { data: enrolls } = await adminClient
      .from("student_enrollments")
      .select("section_id")
      .eq("student_academic_id", student.academic_id);
    enrolledSectionSet = new Set(
      (enrolls ?? []).map((e) => e.section_id as string)
    );
  }

  const visible = (annRes.data ?? []).filter((a) => {
    if (isSuperAdmin) return true;
    const scope = a.target_scope as string;
    if (scope === "all_m1") return true;
    if (scope === "group_A") return practicalGroup === "A";
    if (scope === "group_B") return practicalGroup === "B";
    if (scope === "section" && a.section_id) {
      return enrolledSectionSet.has(a.section_id as string);
    }
    return false;
  });

  const sectionIds = Array.from(
    new Set(
      visible
        .map((a) => a.section_id as string | null)
        .filter((v): v is string => Boolean(v))
    )
  );

  const sectionNameMap = new Map<string, string>();
  if (sectionIds.length > 0) {
    const [secRes, coursesRes] = await Promise.all([
      adminClient
        .from("course_sections")
        .select("id, course_id, target_group")
        .in("id", sectionIds),
      adminClient.from("courses").select("id, name"),
    ]);
    const cMap = new Map(
      (coursesRes.data ?? []).map((c) => [c.id as string, (c.name as string) ?? ""])
    );
    for (const s of secRes.data ?? []) {
      const cName = cMap.get(s.course_id as string) ?? "";
      sectionNameMap.set(
        s.id as string,
        cName ? `${cName} (${s.target_group})` : (s.target_group as string)
      );
    }
  }

  const formatted = visible.map((a) => ({
    id: a.id as string,
    title: a.title as string,
    body: a.body as string,
    category: a.category as "exam" | "announcement" | "schedule_change" | "urgent",
    target_scope: a.target_scope as "all_m1" | "group_A" | "group_B" | "section",
    section_id: (a.section_id as string | null) ?? null,
    section_label: a.section_id
      ? (sectionNameMap.get(a.section_id as string) ?? null)
      : null,
    exam_date: (a.exam_date as string | null) ?? null,
    is_pinned: Boolean(a.is_pinned),
    author_name: (a.author_name as string) ?? "",
    author_role: a.author_role as "super_admin" | "coordinator" | "lecturer",
    created_at: a.created_at as string,
  }));

  return jsonWithCors(request, { announcements: formatted });
}
