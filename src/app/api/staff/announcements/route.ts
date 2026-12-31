import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

const VALID_CATEGORIES = new Set([
  "exam",
  "announcement",
  "schedule_change",
  "urgent",
]);
const VALID_SCOPES = new Set(["all_m1", "group_A", "group_B", "section"]);

/**
 * GET /api/staff/announcements
 * Lists staff_announcements + available sections for target selection.
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin", "coordinator", "lecturer"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;

  const { data: activeTerm } = await adminClient
    .from("academic_terms")
    .select("id")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  let secQuery = adminClient
    .from("course_sections")
    .select("id, course_id, section_type, target_group, lecturer_user_id, instructor_name, lecturer_name");

  if (activeTerm?.id) {
    secQuery = secQuery.eq("term_id", activeTerm.id);
  }
  if (role === "lecturer") {
    secQuery = secQuery.eq("lecturer_user_id", user.id);
  }

  const [annRes, secRes, coursesRes] = await Promise.all([
    adminClient
      .from("staff_announcements")
      .select(
        "id, title, body, category, target_scope, section_id, exam_date, is_pinned, author_id, author_name, author_role, created_at"
      )
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
    secQuery,
    adminClient.from("courses").select("id, code, name"),
  ]);

  if (annRes.error) {
    return jsonWithCors(
      request,
      { error: `تعذر تحميل الإعلانات: ${annRes.error.message}` },
      { status: 500 }
    );
  }

  const courseMap = new Map(
    (coursesRes.data ?? []).map((c) => [
      c.id as string,
      { code: (c.code as string) ?? "", name: (c.name as string) ?? "" },
    ])
  );

  const availableSections = (secRes.data ?? []).map((s) => {
    const course = courseMap.get(s.course_id as string);
    return {
      id: s.id as string,
      course_code: course?.code ?? "",
      course_name: course?.name ?? "",
      section_type: s.section_type as string,
      target_group: (s.target_group as string) ?? "",
    };
  });

  const sectionLabelMap = new Map(
    availableSections.map((s) => [
      s.id,
      `${s.course_name} (${s.target_group || s.section_type})`,
    ])
  );

  const lecturerSectionSet = new Set(availableSections.map((s) => s.id));
  const rawAnnouncements = annRes.data ?? [];
  const filteredAnnouncements =
    role === "lecturer"
      ? rawAnnouncements.filter(
          (a) =>
            a.author_id === user.id ||
            (a.section_id && lecturerSectionSet.has(a.section_id as string))
        )
      : rawAnnouncements;

  const announcements = filteredAnnouncements.map((a) => ({
    ...a,
    section_label: a.section_id
      ? (sectionLabelMap.get(a.section_id as string) ?? null)
      : null,
    can_manage:
      role === "super_admin" ||
      role === "coordinator" ||
      a.author_id === user.id,
  }));

  return jsonWithCors(request, {
    announcements,
    availableSections,
    role,
  });
}

/**
 * POST /api/staff/announcements
 * Publishes an exam announcement or general notice.
 * - lecturer: restricted strictly to target_scope = 'section' for their own sections.
 * - coordinator / super_admin: may target all_m1, group_A, group_B, or any section.
 */
export async function POST(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin", "coordinator", "lecturer"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role, displayName, programId } = auth;

  let body: {
    title?: string;
    body?: string;
    category?: string;
    targetScope?: string;
    sectionId?: string | null;
    examDate?: string | null;
    isPinned?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const title = (body.title ?? "").trim();
  const content = (body.body ?? "").trim();
  const category = (body.category ?? "announcement").trim();
  const targetScope = (body.targetScope ?? (role === "lecturer" ? "section" : "all_m1")).trim();
  const sectionId = (body.sectionId ?? "").trim() || null;
  const examDateRaw = (body.examDate ?? "").trim() || null;
  const isPinned = Boolean(body.isPinned);

  if (title.length < 2 || title.length > 200) {
    return jsonWithCors(
      request,
      { error: "عنوان الإعلان يجب أن يكون بين حرفين و200 حرف." },
      { status: 400 }
    );
  }

  if (content.length < 4 || content.length > 4000) {
    return jsonWithCors(
      request,
      { error: "محتوى الإعلان يجب أن يكون بين 4 و4000 حرف." },
      { status: 400 }
    );
  }

  if (!VALID_CATEGORIES.has(category)) {
    return jsonWithCors(
      request,
      { error: "تصنيف الإعلان غير صالح." },
      { status: 400 }
    );
  }

  if (!VALID_SCOPES.has(targetScope)) {
    return jsonWithCors(
      request,
      { error: "نطاق الإعلان غير صالح." },
      { status: 400 }
    );
  }

  if (role === "lecturer") {
    if (targetScope !== "section" || !sectionId) {
      return jsonWithCors(
        request,
        {
          error:
            "صلاحية عضو هيئة التدريس تتيح النشر لشُعَبه الدراسية المسندة إليه فقط.",
        },
        { status: 403 }
      );
    }

    const { data: sec } = await adminClient
      .from("course_sections")
      .select("id, lecturer_user_id")
      .eq("id", sectionId)
      .maybeSingle();

    if (!sec || sec.lecturer_user_id !== user.id) {
      return jsonWithCors(
        request,
        { error: "ممنوع: لا يمكنك نشر إعلان لشعبة غير مسندة إليك." },
        { status: 403 }
      );
    }
  } else if (targetScope === "section" && !sectionId) {
    return jsonWithCors(
      request,
      { error: "يرجى اختيار الشعبة المستهدفة عند تحديد نطاق «شعبة محددة»." },
      { status: 400 }
    );
  }

  let examDateIso: string | null = null;
  if (examDateRaw) {
    const parsed = new Date(examDateRaw);
    if (Number.isNaN(parsed.getTime())) {
      return jsonWithCors(
        request,
        { error: "صيغة تاريخ الاختبار غير صالحة." },
        { status: 400 }
      );
    }
    examDateIso = parsed.toISOString();
  }

  const { data: created, error: insErr } = await adminClient
    .from("staff_announcements")
    .insert({
      title,
      body: content,
      category,
      target_scope: targetScope,
      section_id: targetScope === "section" ? sectionId : null,
      exam_date: examDateIso,
      is_pinned: isPinned,
      author_id: user.id,
      author_name: displayName,
      author_role: role,
    })
    .select("*")
    .single();

  if (insErr || !created) {
    return jsonWithCors(
      request,
      { error: `تعذر نشر الإعلان: ${insErr?.message ?? "خطأ غير معروف"}` },
      { status: 500 }
    );
  }

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: "staff_announcement_created",
    target_table: "staff_announcements",
    target_id: created.id as string,
    new_data: {
      program_id: programId,
      title,
      category,
      target_scope: targetScope,
      section_id: targetScope === "section" ? sectionId : null,
      is_pinned: isPinned,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    announcement: created,
    message: "تم نشر الإعلان بنجاح وسيظهر للطلبة المستهدفين فوراً.",
  });
}

/**
 * PATCH /api/staff/announcements
 * Toggles is_pinned on an announcement.
 */
export async function PATCH(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin", "coordinator", "lecturer"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role, programId } = auth;

  let body: { id?: string; isPinned?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const id = (body.id ?? "").trim();
  if (!id || typeof body.isPinned !== "boolean") {
    return jsonWithCors(
      request,
      { error: "معرّف الإعلان وحالة التثبيت مطلوبان." },
      { status: 400 }
    );
  }

  const { data: existing } = await adminClient
    .from("staff_announcements")
    .select("id, author_id, title, is_pinned")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return jsonWithCors(
      request,
      { error: "الإعلان غير موجود." },
      { status: 404 }
    );
  }

  if (
    role === "lecturer" &&
    existing.author_id !== user.id
  ) {
    return jsonWithCors(
      request,
      { error: "ممنوع: لا يمكنك تعديل إعلان لم تقم بنشره." },
      { status: 403 }
    );
  }

  const { error: updErr } = await adminClient
    .from("staff_announcements")
    .update({ is_pinned: body.isPinned })
    .eq("id", id);

  if (updErr) {
    return jsonWithCors(
      request,
      { error: `تعذر تحديث التثبيت: ${updErr.message}` },
      { status: 500 }
    );
  }

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: "staff_announcement_updated",
    target_table: "staff_announcements",
    target_id: id,
    new_data: {
      program_id: programId,
      title: existing.title,
      is_pinned: body.isPinned,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    message: body.isPinned ? "تم تثبيت الإعلان في أعلى القائمة." : "تم إلغاء تثبيت الإعلان.",
  });
}

/**
 * DELETE /api/staff/announcements?id=<uuid>
 */
export async function DELETE(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin", "coordinator", "lecturer"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role, programId } = auth;
  const id = (request.nextUrl.searchParams.get("id") ?? "").trim();
  if (!id) {
    return jsonWithCors(
      request,
      { error: "معرّف الإعلان مطلوب." },
      { status: 400 }
    );
  }

  const { data: existing } = await adminClient
    .from("staff_announcements")
    .select("id, author_id, title")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return jsonWithCors(
      request,
      { error: "الإعلان غير موجود." },
      { status: 404 }
    );
  }

  if (role === "lecturer" && existing.author_id !== user.id) {
    return jsonWithCors(
      request,
      { error: "ممنوع: لا يمكنك حذف إعلان لم تقم بنشره." },
      { status: 403 }
    );
  }

  const { error: delErr } = await adminClient
    .from("staff_announcements")
    .delete()
    .eq("id", id);

  if (delErr) {
    return jsonWithCors(
      request,
      { error: `تعذر حذف الإعلان: ${delErr.message}` },
      { status: 500 }
    );
  }

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: "staff_announcement_deleted",
    target_table: "staff_announcements",
    target_id: id,
    old_data: { title: existing.title },
    new_data: { program_id: programId, deleted: true },
  });

  return jsonWithCors(request, {
    ok: true,
    message: "تم حذف الإعلان بنجاح.",
  });
}
