import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";
import {
  buildNormalizedCourseKey,
  doesStudentMatchSection,
  normalizeHeader,
  parseUnifiedExcelBuffer,
} from "@/lib/excel-import-parser";

const MAX_EXCEL_BYTES = 10 * 1024 * 1024; // 10 MB

function pgErrorDetails(
  err: {
    code?: string | null;
    message?: string | null;
    details?: string | null;
    hint?: string | null;
  } | null | undefined,
  extra?: Record<string, unknown>
): Record<string, unknown> {
  return {
    dbCode: err?.code ?? null,
    dbMessage: err?.message ?? null,
    dbDetails: err?.details ?? null,
    dbHint: err?.hint ?? null,
    ...(extra ?? {}),
  };
}

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * POST /api/staff/coordinator/import
 * Multipart form-data:
 * - file: .xlsx / .xls workbook
 * - mode: "preview" (dry-run validation, zero DB writes) | "commit" (idempotent select -> insert/update + audit log)
 * - programId: target program UUID (coordinators are locked to their own program_id; super_admin can pick any)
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
    effectiveTermId = (activeTerm?.id as string | null) ?? "";
  }

  if (!effectiveTermId) {
    return jsonWithCors(
      request,
      {
        code: "TERM_REQUIRED",
        reason: "TARGET_TERM_NOT_RESOLVED",
        error: "لا يوجد فصل دراسي نشط أو محدد لربط الشعب الدراسية.",
      },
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
      {
        error:
          "تعذر قراءة ملف الإكسل. تأكد أنه ملف .xlsx أو .xls سليم غير محمي بكلمة مرور.",
      },
      { status: 400 }
    );
  }

  // Enrich with existing students info (preserving activated accounts!)
  const academicIds = parsed.students.map((s) => s.academic_id);
  const existingStudentsMap = new Map<
    string,
    { academic_id: string; is_activated: boolean; user_id: string | null }
  >();

  if (academicIds.length > 0) {
    const QUERY_CHUNK = 200;
    for (let i = 0; i < academicIds.length; i += QUERY_CHUNK) {
      const slice = academicIds.slice(i, i + QUERY_CHUNK);
      const { data: existingRows, error: existingErr } = await adminClient
        .from("students_roster")
        .select("academic_id, is_activated, user_id")
        .in("academic_id", slice);

      if (existingErr) {
        return jsonWithCors(
          request,
          {
            code: "ROSTER_LOOKUP_FAILED",
            reason: "EXISTING_STUDENTS_SELECT_FAILED",
            error: `تعذر فحص السجلات القائمة في students_roster: ${existingErr.message}`,
            details: pgErrorDetails(existingErr),
          },
          { status: 500 }
        );
      }

      for (const row of existingRows ?? []) {
        existingStudentsMap.set(row.academic_id as string, {
          academic_id: row.academic_id as string,
          is_activated: Boolean(row.is_activated),
          user_id: (row.user_id as string | null) ?? null,
        });
      }
    }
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

  // =========================================================================
  // Step 1: Safe idempotent save into students_roster
  // (NEVER overwrites user_id, is_activated, bound_device_id, activation_code_hash)
  // =========================================================================
  let upsertedStudentsCount = 0;
  if (parsed.students.length > 0) {
    const newStudentRows: Array<{
      academic_id: string;
      full_name: string;
      program_id: string;
      level: string;
      theory_group: string;
      practical_group: string;
    }> = [];
    const existingStudentRows: Array<{
      academic_id: string;
      full_name: string;
      program_id: string;
      level: string;
      theory_group: string;
      practical_group: string;
    }> = [];

    for (const s of parsed.students) {
      const payload = {
        academic_id: s.academic_id,
        full_name: s.full_name,
        program_id: effectiveProgramId,
        level: s.level,
        theory_group: s.theory_group,
        practical_group: s.practical_group,
      };
      if (existingStudentsMap.has(s.academic_id)) {
        existingStudentRows.push(payload);
      } else {
        newStudentRows.push(payload);
      }
    }

    const CHUNK = 100;
    for (let i = 0; i < newStudentRows.length; i += CHUNK) {
      const slice = newStudentRows.slice(i, i + CHUNK);
      const { error: insertErr } = await adminClient
        .from("students_roster")
        .insert(slice);

      if (insertErr) {
        return jsonWithCors(
          request,
          {
            code: "STUDENTS_INSERT_FAILED",
            reason: "STUDENTS_ROSTER_STEP",
            error: `فشل إدراج الطلبة الجدد في students_roster: ${insertErr.message}`,
            details: pgErrorDetails(insertErr, { batchStart: i, batchSize: slice.length }),
          },
          { status: 500 }
        );
      }
      upsertedStudentsCount += slice.length;
    }

    for (const row of existingStudentRows) {
      const { error: updateErr } = await adminClient
        .from("students_roster")
        .update({
          full_name: row.full_name,
          program_id: row.program_id,
          level: row.level,
          theory_group: row.theory_group,
          practical_group: row.practical_group,
        })
        .eq("academic_id", row.academic_id);

      if (updateErr) {
        return jsonWithCors(
          request,
          {
            code: "STUDENTS_UPDATE_FAILED",
            reason: "STUDENTS_ROSTER_STEP",
            error: `فشل تحديث بيانات الطالب (${row.academic_id}): ${updateErr.message}`,
            details: pgErrorDetails(updateErr, { academicId: row.academic_id }),
          },
          { status: 500 }
        );
      }
      upsertedStudentsCount++;
    }
  }

  // =========================================================================
  // Step 2: Safe idempotent save into courses (select -> update / insert)
  // Prevents partial-index collisions on uq_courses_program_code (program_id, upper(trim(code)))
  // =========================================================================
  const courseKeyToId = new Map<string, string>();
  const courseCodeToId = new Map<string, string>();
  let coursesCreated = 0;
  let coursesUpdated = 0;

  if (parsed.courses.length > 0) {
    const { data: existingProgramCourses, error: existingCoursesErr } =
      await adminClient
        .from("courses")
        .select("id, code, name, program_id")
        .eq("program_id", effectiveProgramId);

    if (existingCoursesErr) {
      return jsonWithCors(
        request,
        {
          code: "COURSES_SELECT_FAILED",
          reason: "COURSES_STEP",
          error: `تعذر قراءة المقررات القائمة للبرنامج: ${existingCoursesErr.message}`,
          details: pgErrorDetails(existingCoursesErr),
        },
        { status: 500 }
      );
    }

    const existingByCode = new Map<string, string>();
    const existingCodeById = new Map<string, string>();
    const existingByNormName = new Map<string, string>();

    for (const c of existingProgramCourses ?? []) {
      const cid = c.id as string;
      const cCode = String(c.code ?? "").trim().toUpperCase();
      const cNorm = buildNormalizedCourseKey(String(c.name ?? ""));
      if (cCode) {
        existingByCode.set(cCode, cid);
        existingCodeById.set(cid, cCode);
      }
      if (cNorm) {
        existingByNormName.set(cNorm, cid);
      }
    }

    const allocateUniqueCode = (baseCode: string, ownerId?: string): string => {
      const normalized = (baseCode || "CRS").trim().toUpperCase();
      const holder = existingByCode.get(normalized);
      if (!holder || (ownerId && holder === ownerId)) {
        return normalized;
      }
      let suffix = 2;
      while (true) {
        const candidate = `${normalized}-${suffix}`;
        const candidateHolder = existingByCode.get(candidate);
        if (!candidateHolder || (ownerId && candidateHolder === ownerId)) {
          return candidate;
        }
        suffix++;
      }
    };

    for (const course of parsed.courses) {
      const desiredCode = course.code.trim().toUpperCase();
      const existingIdByName = existingByNormName.get(course.normalizedKey);
      const existingIdByCode = existingByCode.get(desiredCode);

      // Prefer matching by normalized course name first; fall back to code only if name wasn't found
      const existingId = existingIdByName ?? existingIdByCode;

      if (existingId) {
        const previousCode = existingCodeById.get(existingId);
        const safeCode = allocateUniqueCode(
          previousCode && !previousCode.startsWith("CRS-")
            ? previousCode
            : desiredCode,
          existingId
        );

        const { error: updateErr } = await adminClient
          .from("courses")
          .update({
            name: course.name,
            code: safeCode,
            course_type: course.course_type,
            level: course.level,
            is_remedial: course.is_remedial,
            absence_limit_percent: course.absence_limit_percent,
          })
          .eq("id", existingId);

        if (updateErr) {
          return jsonWithCors(
            request,
            {
              code: "COURSE_UPDATE_FAILED",
              reason: "COURSES_STEP",
              error: `فشل تحديث المقرر (${course.name}): ${updateErr.message}`,
              details: pgErrorDetails(updateErr, {
                courseName: course.name,
                courseCode: safeCode,
                courseId: existingId,
              }),
            },
            { status: 500 }
          );
        }

        if (previousCode && previousCode !== safeCode) {
          existingByCode.delete(previousCode);
        }
        existingByCode.set(safeCode, existingId);
        existingCodeById.set(existingId, safeCode);
        existingByNormName.set(course.normalizedKey, existingId);
        courseKeyToId.set(course.normalizedKey, existingId);
        courseCodeToId.set(desiredCode, existingId);
        courseCodeToId.set(safeCode, existingId);
        coursesUpdated++;
      } else {
        const safeCode = allocateUniqueCode(desiredCode);

        const { data: inserted, error: insertErr } = await adminClient
          .from("courses")
          .insert({
            name: course.name,
            code: safeCode,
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
            {
              code: "COURSE_INSERT_FAILED",
              reason: "COURSES_STEP",
              error: `فشل إدراج المقرر (${course.name}): ${insertErr?.message ?? "لم يُرجع الخادم معرّف المقرر"}`,
              details: pgErrorDetails(insertErr, {
                courseName: course.name,
                courseCode: safeCode,
                programId: effectiveProgramId,
              }),
            },
            { status: 500 }
          );
        }

        const newId = inserted.id as string;
        existingByCode.set(safeCode, newId);
        existingCodeById.set(newId, safeCode);
        existingByNormName.set(course.normalizedKey, newId);
        courseKeyToId.set(course.normalizedKey, newId);
        courseCodeToId.set(desiredCode, newId);
        courseCodeToId.set(safeCode, newId);
        coursesCreated++;
      }
    }
  }

  // =========================================================================
  // Step 3: Safe idempotent save into course_sections (select -> update / insert)
  // Preserves existing lecturer_user_id and fails loudly on any DB error
  // =========================================================================
  const importedSections: Array<{
    id: string;
    course_id: string;
    section_type: "theory" | "practical" | "tutorial" | "remedial" | "activity";
    target_group: string;
  }> = [];
  let sectionsCreated = 0;
  let sectionsUpdated = 0;

  if (parsed.sections.length > 0) {
    const courseIds = Array.from(new Set(courseKeyToId.values()));
    if (courseIds.length === 0) {
      return jsonWithCors(
        request,
        {
          code: "SECTIONS_WITHOUT_COURSES",
          reason: "SECTIONS_STEP",
          error:
            "تعذر حفظ الشعب لأن قائمة المقررات المحفوظة فارغة رغم وجود شعب في الملف.",
          details: { parsedSectionsCount: parsed.sections.length },
        },
        { status: 500 }
      );
    }

    const { data: existingSections, error: existingSecErr } = await adminClient
      .from("course_sections")
      .select(
        "id, course_id, section_type, target_group, day_of_week, start_time, lecturer_user_id"
      )
      .eq("term_id", effectiveTermId)
      .in("course_id", courseIds);

    if (existingSecErr) {
      return jsonWithCors(
        request,
        {
          code: "SECTIONS_SELECT_FAILED",
          reason: "SECTIONS_STEP",
          error: `تعذر قراءة الشعب القائمة للفصل الدراسي: ${existingSecErr.message}`,
          details: pgErrorDetails(existingSecErr),
        },
        { status: 500 }
      );
    }

    const makeSecKey = (
      courseId: string,
      sectionType: string,
      targetGroup: string
    ) => `${courseId}|${sectionType}|${normalizeHeader(targetGroup)}`;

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
      const courseId =
        courseKeyToId.get(sec.course_key) ??
        courseCodeToId.get(sec.course_code.trim().toUpperCase());

      if (!courseId) {
        return jsonWithCors(
          request,
          {
            code: "SECTION_COURSE_UNRESOLVED",
            reason: "SECTIONS_STEP",
            error: `تعذر ربط الشعبة (${sec.course_name} - ${sec.section_type}) بمقرر محفوظ في قاعدة البيانات.`,
            details: {
              courseName: sec.course_name,
              courseCode: sec.course_code,
              courseKey: sec.course_key,
            },
          },
          { status: 500 }
        );
      }

      const key = makeSecKey(courseId, sec.section_type, sec.target_group);
      const existingId = existingSecMap.get(key);

      if (existingId) {
        const { error: updateSecErr } = await adminClient
          .from("course_sections")
          .update({
            target_group: sec.target_group,
            room: sec.room,
            day_of_week: sec.day_of_week,
            start_time: sec.start_time,
            end_time: sec.end_time,
            lecturer_name: sec.lecturer_name,
          })
          .eq("id", existingId);

        if (updateSecErr) {
          return jsonWithCors(
            request,
            {
              code: "SECTION_UPDATE_FAILED",
              reason: "SECTIONS_STEP",
              error: `فشل تحديث الشعبة (${sec.course_name} - ${sec.target_group}): ${updateSecErr.message}`,
              details: pgErrorDetails(updateSecErr, {
                sectionId: existingId,
                courseName: sec.course_name,
                sectionType: sec.section_type,
                targetGroup: sec.target_group,
              }),
            },
            { status: 500 }
          );
        }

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
            {
              code: "SECTION_INSERT_FAILED",
              reason: "SECTIONS_STEP",
              error: `فشل إدراج الشعبة (${sec.course_name} - ${sec.section_type}): ${secErr?.message ?? "لم يُرجع الخادم معرّف الشعبة"}`,
              details: pgErrorDetails(secErr, {
                courseId,
                termId: effectiveTermId,
                courseName: sec.course_name,
                sectionType: sec.section_type,
                targetGroup: sec.target_group,
              }),
            },
            { status: 500 }
          );
        }

        const newSecId = insertedSec.id as string;
        existingSecMap.set(key, newSecId);
        importedSections.push({
          id: newSecId,
          course_id: courseId,
          section_type: sec.section_type,
          target_group: sec.target_group,
        });
        sectionsCreated++;
      }
    }
  }

  // =========================================================================
  // Step 4: Safe idempotent save into student_enrollments (select -> insert new)
  // Enforces strict theory/practical group matching & 1 section per (student, course, type)
  // =========================================================================
  let enrollmentsLinked = 0;
  let enrollmentsCreated = 0;
  let enrollmentsAlreadyExisted = 0;

  if (parsed.students.length > 0) {
    let sectionsForEnrollment = importedSections;
    if (sectionsForEnrollment.length === 0) {
      const { data: progCourses, error: progCoursesErr } = await adminClient
        .from("courses")
        .select("id")
        .eq("program_id", effectiveProgramId);

      if (progCoursesErr) {
        return jsonWithCors(
          request,
          {
            code: "ENROLLMENT_COURSES_SELECT_FAILED",
            reason: "ENROLLMENTS_STEP",
            error: `تعذر قراءة مقررات البرنامج لربط التسجيلات: ${progCoursesErr.message}`,
            details: pgErrorDetails(progCoursesErr),
          },
          { status: 500 }
        );
      }

      const progCourseIds = (progCourses ?? []).map((c) => c.id as string);
      if (progCourseIds.length > 0) {
        const { data: existingTermSecs, error: termSecsErr } = await adminClient
          .from("course_sections")
          .select("id, course_id, section_type, target_group")
          .eq("term_id", effectiveTermId)
          .in("course_id", progCourseIds);

        if (termSecsErr) {
          return jsonWithCors(
            request,
            {
              code: "ENROLLMENT_SECTIONS_SELECT_FAILED",
              reason: "ENROLLMENTS_STEP",
              error: `تعذر قراءة الشعب الدراسية لربط التسجيلات: ${termSecsErr.message}`,
              details: pgErrorDetails(termSecsErr),
            },
            { status: 500 }
          );
        }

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
      const targetSectionIds = sectionsForEnrollment.map((s) => s.id);
      const { data: existingEnrollments, error: existingEnrollErr } =
        await adminClient
          .from("student_enrollments")
          .select("student_academic_id, section_id")
          .in("section_id", targetSectionIds);

      if (existingEnrollErr) {
        return jsonWithCors(
          request,
          {
            code: "ENROLLMENTS_SELECT_FAILED",
            reason: "ENROLLMENTS_STEP",
            error: `تعذر فحص التسجيلات القائمة في student_enrollments: ${existingEnrollErr.message}`,
            details: pgErrorDetails(existingEnrollErr),
          },
          { status: 500 }
        );
      }

      const existingPairSet = new Set<string>(
        (existingEnrollments ?? []).map(
          (row) => `${row.student_academic_id as string}|${row.section_id as string}`
        )
      );

      const newPairs: Array<{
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
            enrollmentsLinked++;
            const pairKey = `${student.academic_id}|${sec.id}`;
            if (existingPairSet.has(pairKey)) {
              enrollmentsAlreadyExisted++;
            } else {
              existingPairSet.add(pairKey);
              newPairs.push({
                student_academic_id: student.academic_id,
                section_id: sec.id,
              });
            }
          }
        }
      }

      const ENROLL_CHUNK = 250;
      for (let i = 0; i < newPairs.length; i += ENROLL_CHUNK) {
        const slice = newPairs.slice(i, i + ENROLL_CHUNK);
        const { error: enrollErr } = await adminClient
          .from("student_enrollments")
          .insert(slice);

        if (enrollErr) {
          return jsonWithCors(
            request,
            {
              code: "ENROLLMENTS_INSERT_FAILED",
              reason: "ENROLLMENTS_STEP",
              error: `فشل حفظ تسجيلات الطلبة في student_enrollments: ${enrollErr.message}`,
              details: pgErrorDetails(enrollErr, {
                batchStart: i,
                batchSize: slice.length,
              }),
            },
            { status: 500 }
          );
        }
        enrollmentsCreated += slice.length;
      }
    }
  }

  // =========================================================================
  // Step 5: Immutable audit log entry
  // =========================================================================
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
      enrollments_created: enrollmentsCreated,
      enrollments_already_existed: enrollmentsAlreadyExisted,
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
      enrollmentsCreated,
      enrollmentsAlreadyExisted,
      skippedErrors: parsed.errors.length,
    },
    message:
      "تم اعتماد الاستيراد الموحّد وحفظ جميع الطلبة والمقررات والشعب والتسجيلات بنجاح!",
  });
}
