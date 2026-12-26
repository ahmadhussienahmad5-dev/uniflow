import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";
import {
  buildNormalizedCourseKey,
  doesStudentMatchSection,
  parseUnifiedExcelBuffer,
} from "@/lib/excel-import-parser";

const MAX_EXCEL_BYTES = 10 * 1024 * 1024; // 10 MB

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * POST /api/staff/coordinator/import
 * Multipart form-data:
 * - file: .xlsx / .xls workbook
 * - mode: "preview" (dry-run validation, zero DB writes) | "commit" (atomic/idempotent upserts + audit log)
 * - programId: target program UUID (coordinators are locked to their own program_id)
 * - termId: target academic term UUID
 */
export async function POST(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["coordinator", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role, programId: callerProgramId } = auth;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonWithCors(
      request,
      { error: "تعذر قراءة بيانات الملف المرفوع." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  const mode = String(formData.get("mode") ?? "preview").trim();
  const requestedProgramId = String(formData.get("programId") ?? "").trim();
  const requestedTermId = String(formData.get("termId") ?? "").trim();

  if (!(file instanceof File)) {
    return jsonWithCors(
      request,
      { error: "يرجى إرفاق ملف إكسل (.xlsx أو .xls)." },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_EXCEL_BYTES) {
    return jsonWithCors(
      request,
      { error: "حجم الملف غير صالح (الحد الأقصى 10 ميجابايت)." },
      { status: 400 }
    );
  }

  // super_admin مسموح له صراحةً باختيار أي برنامج دون اشتراط تطابق program_id الخاص به
  let effectiveProgramId =
    role === "super_admin"
      ? requestedProgramId || callerProgramId
      : callerProgramId;

  if (!effectiveProgramId && role === "super_admin") {
    const { data: firstProg } = await adminClient
      .from("programs")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    effectiveProgramId = (firstProg?.id as string | null) ?? null;
  }

  if (!effectiveProgramId) {
    return jsonWithCors(
      request,
      {
        code: "PROGRAM_REQUIRED",
        reason: "TARGET_PROGRAM_NOT_RESOLVED",
        error: "يرجى تحديد البرنامج الأكاديمي المستهدف قبل الاستيراد.",
      },
      { status: 400 }
    );
  }

  let effectiveTermId = requestedTermId;
  if (!effectiveTermId) {
    const { data: activeTerm } = await adminClient
      .from("academic_terms")
      .select("id")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    effectiveTermId = activeTerm?.id ?? "";
  }

  if (!effectiveTermId) {
    return jsonWithCors(
      request,
      { error: "لا يوجد فصل دراسي نشط أو محدد لربط الشعب الدراسية." },
      { status: 400 }
    );
  }

  let parsed;
  try {
    const arrayBuffer = await file.arrayBuffer();
    parsed = parseUnifiedExcelBuffer(Buffer.from(arrayBuffer));
  } catch {
    return jsonWithCors(
      request,
      { error: "تعذر قراءة ملف الإكسل. تأكد أنه ملف .xlsx أو .xls سليم غير محمي بكلمة مرور." },
      { status: 400 }
    );
  }

  // Dry-Run Preview: enrich with how many students are already activated (will be preserved!)
  const academicIds = parsed.students.map((s) => s.academic_id);
  let existingStudentsMap = new Map<
    string,
    { academic_id: string; is_activated: boolean; user_id: string | null }
  >();

  if (academicIds.length > 0) {
    const { data: existingRows } = await adminClient
      .from("students_roster")
      .select("academic_id, is_activated, user_id")
      .in("academic_id", academicIds);

    existingStudentsMap = new Map(
      (existingRows ?? []).map((row) => [
        row.academic_id as string,
        {
          academic_id: row.academic_id as string,
          is_activated: Boolean(row.is_activated),
          user_id: (row.user_id as string | null) ?? null,
        },
      ])
    );
  }

  const existingCount = existingStudentsMap.size;
  const preservedActivatedCount = Array.from(existingStudentsMap.values()).filter(
    (r) => r.is_activated
  ).length;
  const newStudentsCount = parsed.students.length - existingCount;

  if (mode === "preview") {
    return jsonWithCors(request, {
      ok: true,
      mode: "preview",
      fileName: file.name,
      programId: effectiveProgramId,
      termId: effectiveTermId,
      preview: {
        ...parsed,
        detectedColumns: parsed.detectedStudentColumns,
        quickPreviewRows: parsed.quickPreviewStudents,
        studentsSample: parsed.students.slice(0, 12),
        existingCount,
        newStudentsCount,
        preservedActivatedCount,
      },
    });
  }

  if (mode !== "commit") {
    return jsonWithCors(
      request,
      { error: "وضع التنفيذ غير صالح (preview أو commit فقط)." },
      { status: 400 }
    );
  }

  if (parsed.students.length === 0 && parsed.courses.length === 0) {
    return jsonWithCors(
      request,
      { error: "لم يتم العثور على أي بيانات صالحة للاستيراد داخل الملف." },
      { status: 400 }
    );
  }

  // 1. Atomic/safe upsert of students_roster WITHOUT touching user_id, is_activated, bound_device_id, activation_code_hash
  let upsertedStudentsCount = 0;
  if (parsed.students.length > 0) {
    const rosterPayload = parsed.students.map((s) => ({
      academic_id: s.academic_id,
      full_name: s.full_name,
      program_id: effectiveProgramId,
      level: s.level,
      theory_group: s.theory_group,
      practical_group: s.practical_group,
    }));

    const CHUNK = 100;
    for (let i = 0; i < rosterPayload.length; i += CHUNK) {
      const slice = rosterPayload.slice(i, i + CHUNK);
      const { error: upsertErr } = await adminClient
        .from("students_roster")
        .upsert(slice, { onConflict: "academic_id" });

      if (upsertErr) {
        return jsonWithCors(
          request,
          {
            error: `فشل حفظ دفعة الطلبة في قاعدة البيانات: ${upsertErr.message}`,
          },
          { status: 500 }
        );
      }
      upsertedStudentsCount += slice.length;
    }
  }

  // 2. Upsert courses scoped to effectiveProgramId (unifying by normalized name or code)
  const courseCodeToId = new Map<string, string>();
  let coursesCreated = 0;
  let coursesUpdated = 0;

  if (parsed.courses.length > 0) {
    const { data: existingProgramCourses } = await adminClient
      .from("courses")
      .select("id, code, name, program_id")
      .eq("program_id", effectiveProgramId);

    const existingByCode = new Map<string, string>();
    const existingByNormName = new Map<string, string>();

    for (const c of existingProgramCourses ?? []) {
      existingByCode.set(
        String(c.code ?? "").trim().toUpperCase(),
        c.id as string
      );
      existingByNormName.set(
        buildNormalizedCourseKey(String(c.name ?? "")),
        c.id as string
      );
    }

    for (const course of parsed.courses) {
      const normCode = course.code.trim().toUpperCase();
      const existingId =
        existingByNormName.get(course.normalizedKey) ??
        existingByCode.get(normCode);

      if (existingId) {
        const { error: updateErr } = await adminClient
          .from("courses")
          .update({
            name: course.name,
            code: normCode,
            course_type: course.course_type,
            level: course.level,
            is_remedial: course.is_remedial,
            absence_limit_percent: course.absence_limit_percent,
          })
          .eq("id", existingId);
        if (updateErr) {
          return jsonWithCors(
            request,
            { error: `فشل تحديث المقرر (${course.name}): ${updateErr.message}` },
            { status: 500 }
          );
        }
        courseCodeToId.set(normCode, existingId);
        existingByNormName.set(course.normalizedKey, existingId);
        coursesUpdated++;
      } else {
        const { data: inserted, error: insertErr } = await adminClient
          .from("courses")
          .insert({
            name: course.name,
            code: normCode,
            instructor: "",
            color: "#1E40AF",
            credit_hours: 3,
            course_type: course.course_type,
            program_id: effectiveProgramId,
            level: course.level,
            is_remedial: course.is_remedial,
            absence_limit_percent: course.absence_limit_percent,
          })
          .select("id")
          .single();

        if (insertErr || !inserted) {
          return jsonWithCors(
            request,
            { error: `فشل إدراج المقرر (${course.name}): ${insertErr?.message ?? "خطأ غير معروف"}` },
            { status: 500 }
          );
        }
        courseCodeToId.set(normCode, inserted.id as string);
        existingByNormName.set(course.normalizedKey, inserted.id as string);
        coursesCreated++;
      }
    }
  }

  // 3. Reconcile course_sections for effectiveTermId (preserving existing lecturer_user_id!)
  const importedSections: Array<{
    id: string;
    course_id: string;
    section_type: "theory" | "practical" | "tutorial" | "remedial" | "activity";
    target_group: string;
  }> = [];
  let sectionsCreated = 0;
  let sectionsUpdated = 0;

  if (parsed.sections.length > 0 && courseCodeToId.size > 0) {
    const courseIds = Array.from(courseCodeToId.values());
    const { data: existingSections } = await adminClient
      .from("course_sections")
      .select(
        "id, course_id, section_type, target_group, day_of_week, start_time, lecturer_user_id"
      )
      .eq("term_id", effectiveTermId)
      .in("course_id", courseIds);

    const makeSecKey = (
      courseId: string,
      sectionType: string,
      targetGroup: string
    ) => `${courseId}|${sectionType}|${targetGroup.trim().toUpperCase()}`;

    const existingSecMap = new Map<string, string>();
    for (const sec of existingSections ?? []) {
      existingSecMap.set(
        makeSecKey(
          sec.course_id as string,
          sec.section_type as string,
          (sec.target_group as string) ?? ""
        ),
        sec.id as string
      );
    }

    for (const sec of parsed.sections) {
      const courseId = courseCodeToId.get(sec.course_code.trim().toUpperCase());
      if (!courseId) continue;

      const key = makeSecKey(courseId, sec.section_type, sec.target_group);
      const existingId = existingSecMap.get(key);

      if (existingId) {
        await adminClient
          .from("course_sections")
          .update({
            room: sec.room,
            day_of_week: sec.day_of_week,
            start_time: sec.start_time,
            end_time: sec.end_time,
            lecturer_name: sec.lecturer_name,
          })
          .eq("id", existingId);

        importedSections.push({
          id: existingId,
          course_id: courseId,
          section_type: sec.section_type,
          target_group: sec.target_group,
        });
        sectionsUpdated++;
      } else {
        const { data: insertedSec, error: secErr } = await adminClient
          .from("course_sections")
          .insert({
            course_id: courseId,
            term_id: effectiveTermId,
            section_type: sec.section_type,
            target_group: sec.target_group,
            lecturer_name: sec.lecturer_name,
            room: sec.room,
            day_of_week: sec.day_of_week,
            start_time: sec.start_time,
            end_time: sec.end_time,
          })
          .select("id")
          .single();

        if (secErr || !insertedSec) {
          return jsonWithCors(
            request,
            { error: `فشل إدراج الشعبة (${sec.course_name}): ${secErr?.message ?? "خطأ"}` },
            { status: 500 }
          );
        }

        existingSecMap.set(key, insertedSec.id as string);
        importedSections.push({
          id: insertedSec.id as string,
          course_id: courseId,
          section_type: sec.section_type,
          target_group: sec.target_group,
        });
        sectionsCreated++;
      }
    }
  }

  // 4. Automatically link student_enrollments strictly by matching theory/practical groups
  //    and preventing duplicate enrollments for the same (student, course_id, section_type)
  let enrollmentsLinked = 0;

  if (parsed.students.length > 0) {
    let sectionsForEnrollment = importedSections;
    if (sectionsForEnrollment.length === 0) {
      const { data: progCourses } = await adminClient
        .from("courses")
        .select("id")
        .eq("program_id", effectiveProgramId);
      const progCourseIds = (progCourses ?? []).map((c) => c.id as string);
      if (progCourseIds.length > 0) {
        const { data: existingTermSecs } = await adminClient
          .from("course_sections")
          .select("id, course_id, section_type, target_group")
          .eq("term_id", effectiveTermId)
          .in("course_id", progCourseIds);
        sectionsForEnrollment = (existingTermSecs ?? []).map((s) => ({
          id: s.id as string,
          course_id: s.course_id as string,
          section_type: s.section_type as
            | "theory"
            | "practical"
            | "tutorial"
            | "remedial"
            | "activity",
          target_group: (s.target_group as string) ?? "",
        }));
      }
    }

    if (sectionsForEnrollment.length > 0) {
      const enrollmentPairs: Array<{
        student_academic_id: string;
        section_id: string;
      }> = [];

      for (const student of parsed.students) {
        const enrolledCourseTypes = new Set<string>();
        for (const sec of sectionsForEnrollment) {
          const typeKey = `${sec.course_id}|${sec.section_type}`;
          if (enrolledCourseTypes.has(typeKey)) continue;
          if (doesStudentMatchSection(student, sec)) {
            enrolledCourseTypes.add(typeKey);
            enrollmentPairs.push({
              student_academic_id: student.academic_id,
              section_id: sec.id,
            });
          }
        }
      }

      const ENROLL_CHUNK = 250;
      for (let i = 0; i < enrollmentPairs.length; i += ENROLL_CHUNK) {
        const slice = enrollmentPairs.slice(i, i + ENROLL_CHUNK);
        const { error: enrollErr } = await adminClient
          .from("student_enrollments")
          .upsert(slice, {
            onConflict: "student_academic_id,section_id",
            ignoreDuplicates: true,
          });
        if (enrollErr) {
          return jsonWithCors(
            request,
            { error: `فشل ربط تسجيلات الشعب للطلبة: ${enrollErr.message}` },
            { status: 500 }
          );
        }
        enrollmentsLinked += slice.length;
      }
    }
  }

  // 5. Immutable audit log entry
  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: "excel_unified_import",
    target_table: "students_roster",
    target_id: effectiveProgramId,
    old_data: {
      program_id: effectiveProgramId,
      existing_students_count: existingCount,
      preserved_activated_count: preservedActivatedCount,
    },
    new_data: {
      program_id: effectiveProgramId,
      term_id: effectiveTermId,
      file_name: file.name,
      upserted_students: upsertedStudentsCount,
      new_students: newStudentsCount,
      courses_created: coursesCreated,
      courses_updated: coursesUpdated,
      sections_created: sectionsCreated,
      sections_updated: sectionsUpdated,
      enrollments_linked: enrollmentsLinked,
      skipped_error_rows: parsed.errors.length,
    },
  });

  return jsonWithCors(request, {
    ok: true,
    mode: "commit",
    summary: {
      upsertedStudentsCount,
      newStudentsCount,
      preservedActivatedCount,
      coursesCreated,
      coursesUpdated,
      sectionsCreated,
      sectionsUpdated,
      enrollmentsLinked,
      skippedErrors: parsed.errors.length,
    },
    message: "تم اعتماد الاستيراد الموحّد وتحديث الكشوفات والشعب والتسجيلات بنجاح!",
  });
}
