import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.adminClient
    .from("academic_terms")
    .select("id, name, is_active, created_at")
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return jsonWithCors(
      request,
      {
        code: "TERMS_QUERY_ERROR",
        reason: "ACADEMIC_TERMS_QUERY_FAILED",
        error: "تعذر تحميل الفصول الدراسية.",
        details: { dbCode: error.code ?? null, dbMessage: error.message },
      },
      { status: 500 }
    );
  }

  return jsonWithCors(request, { terms: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  let body: { name?: string; isActive?: boolean };
  try {
    body = (await request.json()) as { name?: string; isActive?: boolean };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const name = (body.name ?? "").trim();
  if (name.length < 3) {
    return jsonWithCors(
      request,
      { error: "يرجى إدخال اسم واضح للفصل الدراسي (3 أحرف على الأقل)." },
      { status: 400 }
    );
  }

  const { data: inserted, error: insertErr } = await auth.adminClient
    .from("academic_terms")
    .insert({ name, is_active: false })
    .select("id, name, is_active, created_at")
    .single();

  if (insertErr || !inserted) {
    return jsonWithCors(
      request,
      {
        error:
          insertErr?.code === "23505"
            ? "يوجد فصل دراسي مسجل بهذا الاسم مسبقاً."
            : "تعذر إنشاء الفصل الدراسي.",
      },
      { status: insertErr?.code === "23505" ? 409 : 500 }
    );
  }

  let finalTerm = inserted;
  if (body.isActive) {
    await auth.adminClient
      .from("academic_terms")
      .update({ is_active: false })
      .neq("id", inserted.id);
    const { data: activated } = await auth.adminClient
      .from("academic_terms")
      .update({ is_active: true })
      .eq("id", inserted.id)
      .select("id, name, is_active, created_at")
      .single();
    if (activated) finalTerm = activated;
  }

  await writeAuditLog(auth.adminClient, {
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: "academic_term_created",
    target_table: "academic_terms",
    target_id: finalTerm.id as string,
    new_data: { name: finalTerm.name, is_active: finalTerm.is_active },
  });

  return jsonWithCors(request, {
    ok: true,
    term: finalTerm,
    message: "تمت إضافة الفصل الدراسي بنجاح.",
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  let body: { id?: string; name?: string; setActive?: boolean };
  try {
    body = (await request.json()) as {
      id?: string;
      name?: string;
      setActive?: boolean;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const id = (body.id ?? "").trim();
  if (!id) {
    return jsonWithCors(
      request,
      { error: "معرّف الفصل الدراسي مطلوب." },
      { status: 400 }
    );
  }

  const { data: existing } = await auth.adminClient
    .from("academic_terms")
    .select("id, name, is_active")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return jsonWithCors(
      request,
      { error: "الفصل الدراسي غير موجود." },
      { status: 404 }
    );
  }

  const nextName =
    body.name !== undefined ? body.name.trim() : (existing.name as string);
  if (nextName.length < 3) {
    return jsonWithCors(
      request,
      { error: "اسم الفصل الدراسي قصير جداً." },
      { status: 400 }
    );
  }

  if (body.setActive) {
    await auth.adminClient
      .from("academic_terms")
      .update({ is_active: false })
      .neq("id", id);
  }

  const { data: updated, error: updateErr } = await auth.adminClient
    .from("academic_terms")
    .update({
      name: nextName,
      ...(body.setActive ? { is_active: true } : {}),
    })
    .eq("id", id)
    .select("id, name, is_active, created_at")
    .single();

  if (updateErr || !updated) {
    return jsonWithCors(
      request,
      { error: "تعذر تحديث بيانات الفصل الدراسي." },
      { status: 500 }
    );
  }

  await writeAuditLog(auth.adminClient, {
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: body.setActive ? "academic_term_activated" : "academic_term_updated",
    target_table: "academic_terms",
    target_id: id,
    old_data: { name: existing.name, is_active: existing.is_active },
    new_data: { name: updated.name, is_active: updated.is_active },
  });

  return jsonWithCors(request, {
    ok: true,
    term: updated,
    message: body.setActive
      ? "تم تفعيل الفصل الدراسي بنجاح."
      : "تم تحديث اسم الفصل الدراسي بنجاح.",
  });
}
