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
    msg.includes("email rate limit") ||
    code === "over_email_send_rate_limit" ||
    code === "email_send_rate_limit" ||
    msg.includes("for security purposes, you can only request this")
  ) {
    return "تم تجاوز الحد المسموح لإرسال رسائل البريد حالياً. يرجى التفعيل مباشرةً عبر «كود المنسق المؤقت» دون الحاجة للبريد الإلكتروني.";
  }

  if (
    msg.includes("too many requests") ||
    err.status === 429 ||
    msg.includes("rate limit")
  ) {
    return "تم تجاوز الحد المسموح من المحاولات. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.";
  }

  if (
    msg.includes("user already registered") ||
    msg.includes("already been registered") ||
    code === "user_already_exists" ||
    code === "email_exists"
  ) {
    return "هذا البريد أو الرقم الأكاديمي مسجّل مسبقاً. إذا لم يكتمل تفعيل حسابك بعد، استخدم «تفعيل الحساب بكود المنسق المؤقت»، وإلا سجّل الدخول مباشرةً.";
  }

  if (
    msg.includes("signup is disabled") ||
    msg.includes("signups not allowed") ||
    code === "signup_disabled"
  ) {
    return "إنشاء الحساب المباشر بالبريد غير مفعّل؛ يرجى تفعيل حسابك عبر «تفعيل الحساب لأول مرة» باستخدام الرقم الأكاديمي وكود المنسق.";
  }

  if (
    msg.includes("invalid email") ||
    msg.includes("unable to validate email") ||
    code === "email_address_invalid"
  ) {
    return "صيغة البريد الإلكتروني غير صالحة. أدخل رقمك الأكاديمي (12 رقماً) أو بريداً إلكترونياً صحيحاً.";
  }

  if (msg.includes("user not found") || code === "user_not_found") {
    return "لا يوجد حساب مفعّل بهذه البيانات. إذا كانت هذه أول مرة لك، اضغط على «تفعيل الحساب لأول مرة» وأدخل كود المنسق.";
  }

  if (msg.includes("banned") || code === "user_banned") {
    return "تم إيقاف هذا الحساب مؤقتاً. يرجى التواصل مع منسق التخصص.";
  }

  if (
    msg.includes("token has expired") ||
    msg.includes("otp") ||
    code === "otp_expired"
  ) {
    return "رمز التحقق غير صحيح أو انتهت صلاحيته. اطلب رمزاً جديداً أو فعّل حسابك عبر «كود المنسق المؤقت».";
  }

  if (
    msg.includes("password should be at least") ||
    code === "weak_password"
  ) {
    return "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل وتحتوي على حروف إنجليزية وأرقام معاً.";
  }

  if (msg.includes("different from the old password") || code === "same_password") {
    return "كلمة المرور الجديدة مطابقة لكلمة المرور الحالية. يرجى اختيار كلمة مرور مختلفة.";
  }

  if (err.message && err.message.trim().length > 0) {
    const detail = err.message.trim();
    const statusLabel = err.status ? ` (HTTP ${err.status})` : "";
    return `فشلت عملية المصادقة${statusLabel}: ${detail}`;
  }

  return "تعذر إتمام عملية المصادقة بسبب خطأ غير متوقع في الخادم. يرجى المحاولة مجدداً.";
}
