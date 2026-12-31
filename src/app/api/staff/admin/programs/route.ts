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
    .from("programs")
    .select("id, college_name, program_name, study_type, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    return jsonWithCors(
      request,
      {
        code: "PROGRAMS_QUERY_ERROR",
        reason: "PROGRAMS_QUERY_FAILED",
        error: "تعذر تحميل البرامج الأكاديمية.",
        details: { dbCode: error.code ?? null, dbMessage: error.message },
      },
      { status: 500 }
    );
  }

  return jsonWithCors(request, { programs: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  let body: {
    collegeName?: string;
    programName?: string;
    studyType?: string;
  };
  try {
    body = (await request.json()) as {
      collegeName?: string;
      programName?: string;
      studyType?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const college_name = (body.collegeName ?? "").trim();
  const program_name = (body.programName ?? "").trim();
  const study_type = (body.studyType ?? "").trim();

  if (!college_name || !program_name || !study_type) {
    return jsonWithCors(
      request,
      { error: "يرجى إدخال اسم الكلية واسم البرنامج ونوع الدراسة." },
      { status: 400 }
    );
  }

  const { data: inserted, error } = await auth.adminClient
    .from("programs")
    .insert({ college_name, program_name, study_type })
    .select("id, college_name, program_name, study_type, created_at")
    .single();

  if (error || !inserted) {
    return jsonWithCors(
      request,
      {
        error:
          error?.code === "23505"
            ? "هذا البرنامج الأكاديمي مسجل مسبقاً."
            : "تعذر إضافة البرنامج الأكاديمي.",
      },
      { status: error?.code === "23505" ? 409 : 500 }
    );
  }

  await writeAuditLog(auth.adminClient, {
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: "program_created",
    target_table: "programs",
    target_id: inserted.id as string,
    new_data: {
      program_id: inserted.id,
      college_name,
      program_name,
      study_type,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    program: inserted,
    message: "تمت إضافة البرنامج الأكاديمي بنجاح.",
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin"],
  });
  if (!auth.ok) return auth.response;

  let body: {
    id?: string;
    collegeName?: string;
    programName?: string;
    studyType?: string;
  };
  try {
    body = (await request.json()) as {
      id?: string;
      collegeName?: string;
      programName?: string;
      studyType?: string;
    };
  } catch {
    return jsonWithCors(
      request,
      { error: "صيغة الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const id = (body.id ?? "").trim();
  const college_name = (body.collegeName ?? "").trim();
  const program_name = (body.programName ?? "").trim();
  const study_type = (body.studyType ?? "").trim();

  if (!id || !college_name || !program_name || !study_type) {
    return jsonWithCors(
      request,
      { error: "جميع حقول البرنامج الأكاديمي مطلوبة للتحديث." },
      { status: 400 }
    );
  }

  const { data: existing } = await auth.adminClient
    .from("programs")
    .select("id, college_name, program_name, study_type")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return jsonWithCors(
      request,
      { error: "البرنامج الأكاديمي غير موجود." },
      { status: 404 }
    );
  }

  const { data: updated, error } = await auth.adminClient
    .from("programs")
    .update({ college_name, program_name, study_type })
    .eq("id", id)
    .select("id, college_name, program_name, study_type, created_at")
    .single();

  if (error || !updated) {
    return jsonWithCors(
      request,
      { error: "تعذر تحديث البرنامج الأكاديمي." },
      { status: 500 }
    );
  }

  await writeAuditLog(auth.adminClient, {
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: "program_updated",
    target_table: "programs",
    target_id: id,
    old_data: {
      program_id: id,
      college_name: existing.college_name,
      program_name: existing.program_name,
      study_type: existing.study_type,
    },
    new_data: {
      program_id: id,
      college_name,
      program_name,
      study_type,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    program: updated,
    message: "تم تحديث بيانات البرنامج الأكاديمي بنجاح.",
  });
}
