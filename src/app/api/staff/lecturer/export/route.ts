import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { corsOptionsResponse, getCorsHeaders, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";
import { writeAuditLog } from "@/lib/supabase-admin";

const STATUS_AR: Record<string, string> = {
  present: "حاضر",
  late: "متأخر",
  excused: "غائب بعذر",
  absent: "غائب",
};

const METHOD_AR: Record<string, string> = {
  qr: "مسح QR",
  code: "رمز رقمي",
  manual: "يدوي",
};

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/lecturer/export?sessionId=<uuid>  OR  ?sectionId=<uuid>
 * Generates an Excel (.xlsx) attendance sheet on the server using SheetJS (xlsx).
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["lecturer", "super_admin"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, user, role } = auth;
  const sessionId = request.nextUrl.searchParams.get("sessionId")?.trim() || null;
  const sectionIdParam =
    request.nextUrl.searchParams.get("sectionId")?.trim() || null;

  if (!sessionId && !sectionIdParam) {
    return jsonWithCors(
      request,
      { error: "يجب تحديد sessionId أو sectionId للتصدير." },
      { status: 400 }
    );
  }

  let resolvedSectionId = sectionIdParam;
  let singleSession: {
    id: string;
    section_id: string;
    title: string;
    session_date: string;
    opened_at: string;
  } | null = null;

  if (sessionId) {
    const { data: sess } = await adminClient
      .from("attendance_sessions")
      .select("id, section_id, title, session_date, opened_at")
      .eq("id", sessionId)
      .maybeSingle();

    if (!sess) {
      return jsonWithCors(
        request,
        { error: "جلسة التحضير غير موجودة." },
        { status: 404 }
      );
    }
    singleSession = {
      id: sess.id as string,
      section_id: sess.section_id as string,
      title: (sess.title as string) || "محاضرة",
      session_date: sess.session_date as string,
      opened_at: sess.opened_at as string,
    };
    resolvedSectionId = singleSession.section_id;
  }

  const { data: section } = await adminClient
    .from("course_sections")
    .select("id, course_id, lecturer_user_id, section_type, target_group")
    .eq("id", resolvedSectionId)
    .maybeSingle();

  if (!section) {
    return jsonWithCors(
      request,
      { error: "الشعبة الدراسية غير موجودة." },
      { status: 404 }
    );
  }

  if (role !== "super_admin" && section.lecturer_user_id !== user.id) {
    return jsonWithCors(
      request,
      { error: "ممنوع: لا تملك صلاحية تصدير كشف هذه الشعبة." },
      { status: 403 }
    );
  }

  const [courseRes, enrollRes] = await Promise.all([
    adminClient
      .from("courses")
      .select("id, code, name, program_id, absence_limit_percent")
      .eq("id", section.course_id)
      .maybeSingle(),
    adminClient
      .from("student_enrollments")
      .select("student_academic_id")
      .eq("section_id", section.id),
  ]);

  const courseName = (courseRes.data?.name as string) ?? "مقرر";
  const courseCode = (courseRes.data?.code as string) ?? "CRS";
  const absenceLimit = Number(courseRes.data?.absence_limit_percent ?? 25);

  const enrolledIds = (enrollRes.data ?? []).map(
    (e) => e.student_academic_id as string
  );

  const students: Array<{
    academic_id: string;
    full_name: string;
    theory_group: string;
    practical_group: string;
  }> = [];

  if (enrolledIds.length > 0) {
    const CHUNK = 200;
    for (let i = 0; i < enrolledIds.length; i += CHUNK) {
      const { data: chunk } = await adminClient
        .from("students_roster")
        .select("academic_id, full_name, theory_group, practical_group")
        .in("academic_id", enrolledIds.slice(i, i + CHUNK));
      for (const s of chunk ?? []) {
        students.push({
          academic_id: s.academic_id as string,
          full_name: s.full_name as string,
          theory_group: (s.theory_group as string) ?? "",
          practical_group: (s.practical_group as string) ?? "",
        });
      }
    }
  }
  students.sort((a, b) => a.full_name.localeCompare(b.full_name, "ar"));

  const workbook = XLSX.utils.book_new();
  let filename = `attendance-${courseCode}.xlsx`;

  if (singleSession) {
    const { data: records } = await adminClient
      .from("attendance_records")
      .select(
        "student_academic_id, status, method, receipt_code, manual_reason, created_at"
      )
      .eq("session_id", singleSession.id);

    const recMap = new Map(
      (records ?? []).map((r) => [r.student_academic_id as string, r])
    );

    const rows = students.map((st, idx) => {
      const rec = recMap.get(st.academic_id);
      const stStatus = (rec?.status as string) ?? "absent";
      return {
        "#": idx + 1,
        "الرقم الأكاديمي": st.academic_id,
        "اسم الطالب": st.full_name,
        "النظري": st.theory_group,
        "العملي": st.practical_group,
        "الحالة": STATUS_AR[stStatus] ?? stStatus,
        "طريقة التحضير": rec?.method
          ? METHOD_AR[rec.method as string] ?? (rec.method as string)
          : "—",
        "رقم الإيصال": (rec?.receipt_code as string) ?? "—",
        "سبب التعديل اليدوي": (rec?.manual_reason as string) ?? "—",
        "وقت التسجيل": rec?.created_at
          ? new Date(rec.created_at as string).toLocaleString("ar-YE")
          : "—",
      };
    });

    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet["!views"] = [{ rightToLeft: true }];
    XLSX.utils.book_append_sheet(workbook, sheet, "كشف_الجلسة");
    filename = `attendance-${courseCode}-${singleSession.session_date}.xlsx`;
  } else {
    const { data: allSessions } = await adminClient
      .from("attendance_sessions")
      .select("id, title, session_date, opened_at")
      .eq("section_id", section.id)
      .order("opened_at", { ascending: true });

    const sessionList = allSessions ?? [];
    const sessionIds = sessionList.map((s) => s.id as string);
    const recordsByKey = new Map<string, string>();

    if (sessionIds.length > 0) {
      const { data: allRecords } = await adminClient
        .from("attendance_records")
        .select("session_id, student_academic_id, status")
        .in("session_id", sessionIds);
      for (const r of allRecords ?? []) {
        recordsByKey.set(
          `${r.student_academic_id as string}|${r.session_id as string}`,
          r.status as string
        );
      }
    }

    const totalSessions = sessionList.length;
    const rows = students.map((st, idx) => {
      let present = 0;
      let late = 0;
      let excused = 0;
      let absent = 0;

      const sessionCols: Record<string, string> = {};
      sessionList.forEach((sess, sIdx) => {
        const stStatus =
          recordsByKey.get(`${st.academic_id}|${sess.id as string}`) ?? "absent";
        if (stStatus === "present") present++;
        else if (stStatus === "late") late++;
        else if (stStatus === "excused") excused++;
        else absent++;

        const colLabel = `م${sIdx + 1} (${String(sess.session_date)})`;
        sessionCols[colLabel] = STATUS_AR[stStatus] ?? stStatus;
      });

      const absencePct =
        totalSessions > 0 ? Math.round((absent / totalSessions) * 100) : 0;

      return {
        "#": idx + 1,
        "الرقم الأكاديمي": st.academic_id,
        "اسم الطالب": st.full_name,
        "النظري": st.theory_group,
        "العملي": st.practical_group,
        "إجمالي الجلسات": totalSessions,
        "حضور": present,
        "تأخر": late,
        "بعذر": excused,
        "غياب": absent,
        "نسبة الغياب %": `${absencePct}%`,
        "حالة الحرمان":
          absencePct >= absenceLimit
            ? "تجاوز حد الحرمان"
            : absencePct >= Math.max(1, absenceLimit - 5)
              ? "إنذار اقتراب"
              : "طبيعي",
        ...sessionCols,
      };
    });

    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet["!views"] = [{ rightToLeft: true }];
    XLSX.utils.book_append_sheet(workbook, sheet, "تقرير_المقرر");
    filename = `attendance-full-${courseCode}-${section.target_group || "all"}.xlsx`;
  }

  await writeAuditLog(adminClient, {
    actor_user_id: user.id,
    actor_role: role,
    action: "attendance_report_exported",
    target_table: singleSession ? "attendance_sessions" : "course_sections",
    target_id: singleSession ? singleSession.id : (section.id as string),
    new_data: {
      program_id: courseRes.data?.program_id ?? null,
      course_name: courseName,
      scope: singleSession ? "session" : "section",
      students_count: students.length,
    },
  });

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const corsHeaders = getCorsHeaders(request);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
      "Cache-Control": "no-store",
    },
  });
}
