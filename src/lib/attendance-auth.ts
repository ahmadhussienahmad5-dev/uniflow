export type AttendanceRole =
  | "student"
  | "lecturer"
  | "coordinator"
  | "super_admin";

export type StaffRole = "lecturer" | "coordinator" | "super_admin";

export const STUDENT_UNIVERSITY_DOMAIN = "student.ust.edu.ye";
export const ACADEMIC_ID_REGEX = /^\d{12}$/;

/**
 * Converts Arabic-Indic / Eastern Arabic numerals to ASCII digits.
 */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function cleanAcademicId(raw: string): string {
  return normalizeDigits(raw).replace(/\s+/g, "").trim();
}

export function isAcademicId(raw: string): boolean {
  return ACADEMIC_ID_REGEX.test(cleanAcademicId(raw));
}

export function buildUniversityEmail(academicId: string): string {
  return `${cleanAcademicId(academicId)}@${STUDENT_UNIVERSITY_DOMAIN}`;
}

export interface ParsedStudentIdentifier {
  kind: "academic_id" | "email";
  academicId: string | null;
  email: string;
}

/**
 * Parses a student login identifier:
 * - Pure 12 digits (without @) -> maps to `<id>@student.ust.edu.ye`
 * - Contains `@` -> preserved as-is (keeps legacy Gmail accounts working)
 */
export function parseStudentIdentifier(
  raw: string
): ParsedStudentIdentifier | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.includes("@")) {
    const normalizedEmail = trimmed.toLowerCase();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(normalizedEmail)) return null;
    return {
      kind: "email",
      academicId: null,
      email: normalizedEmail,
    };
  }

  const digits = cleanAcademicId(trimmed);
  if (ACADEMIC_ID_REGEX.test(digits)) {
    return {
      kind: "academic_id",
      academicId: digits,
      email: buildUniversityEmail(digits),
    };
  }

  return null;
}

export function isStaffRole(role: string | null | undefined): role is StaffRole {
  return (
    role === "lecturer" || role === "coordinator" || role === "super_admin"
  );
}

export function requiresMfaForRole(role: string | null | undefined): boolean {
  // Zero-Trust Phase 3.5: enforce MFA AAL2 across ALL staff roles without exception
  return isStaffRole(role);
}

export function getStaffDashboardPath(
  role: string | null | undefined
): string | null {
  switch (role) {
    case "super_admin":
      return "/staff/admin";
    case "coordinator":
      return "/staff/coordinator";
    case "lecturer":
      return "/staff/lecturer";
    default:
      return null;
  }
}

export function getRoleLabelAr(role: string | null | undefined): string {
  switch (role) {
    case "super_admin":
      return "المشرف الأعلى للنظام";
    case "coordinator":
      return "منسق التخصص";
    case "lecturer":
      return "عضو هيئة التدريس";
    case "student":
      return "طالب";
    default:
      return "مستخدم";
  }
}

export function translateAuthErrorAr(
  error: unknown,
  context?: { isUnactivated?: boolean }
): string {
  if (context?.isUnactivated) {
    return "هذا الحساب غير مفعّل بعد. يرجى الانتقال إلى صفحة تفعيل الحساب لأول مرة.";
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return "لا يوجد اتصال بالإنترنت حالياً. يرجى التحقق من الشبكة والمحاولة مرة أخرى.";
  }

  const err = (error ?? {}) as {
    name?: string;
    message?: string;
    status?: number;
    code?: string;
  };
  const msg = (err.message ?? "").toLowerCase();
  const code = (err.code ?? "").toLowerCase();

  if (
    err.name === "AuthRetryableFetchError" ||
    err.status === 0 ||
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("timeout") ||
    msg.includes("offline")
  ) {
    return "تعذر الاتصال بالخادم بسبب انقطاع الإنترنت أو ضعف الشبكة. حاول مرة أخرى.";
  }

  if (
    msg.includes("email not confirmed") ||
    code === "email_not_confirmed" ||
    msg.includes("not activated")
  ) {
    return "حسابك غير مفعّل بعد. يرجى تفعيل الحساب عبر رمز التحقق أو كود المنسق أولاً.";
  }

  if (
    msg.includes("invalid login credentials") ||
    code === "invalid_credentials" ||
    msg.includes("invalid password")
  ) {
    return "كلمة المرور أو بيانات الدخول غير صحيحة. تأكد من الرقم الأكاديمي أو البريد الإلكتروني وكلمة المرور.";
  }

  if (
    msg.includes("too many requests") ||
    err.status === 429 ||
    msg.includes("rate limit")
  ) {
    return "تم تجاوز الحد المسموح من المحاولات. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.";
  }

  if (
    msg.includes("token has expired") ||
    msg.includes("otp") ||
    code === "otp_expired"
  ) {
    return "رمز التحقق غير صحيح أو انتهت صلاحيته. اطلب رمزاً جديداً وحاول مجدداً.";
  }

  if (msg.includes("password should be at least")) {
    return "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل وتحتوي على أحرف وأرقام.";
  }

  return "تعذر إتمام عملية المصادقة. تأكد من صحة البيانات واتصالك بالإنترنت.";
}
