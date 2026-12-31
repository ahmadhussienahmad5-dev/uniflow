"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileSearch,
  Filter,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";

interface AuditEntry {
  id: string;
  actor_user_id: string | null;
  actor_role: string | null;
  action: string;
  target_table: string;
  target_id: string | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

const ACTION_LABELS_AR: Record<string, string> = {
  excel_unified_import: "استيراد ملف إكسل موحّد",
  student_groups_updated: "تحديث مجموعات طالب",
  activation_code_generated: "توليد رمز تفعيل مؤقت",
  student_device_reset: "فك ارتباط جهاز طالب",
  student_activated_with_code: "تفعيل حساب طالب بكود",
  student_activated_with_otp: "تفعيل حساب طالب بـ OTP",
  student_auto_activated_first_login: "تفعيل تلقائي لحساب طالب عند أول دخول",
  student_password_changed: "تغيير كلمة مرور طالب",
  student_password_reset_to_academic_id: "إعادة تعيين كلمة مرور طالب لرقمه الأكاديمي",
  student_device_bound_on_login: "ربط جهاز طالب عند الدخول",
  student_device_bound_on_session_verify: "ربط جهاز طالب عند التحقق من الجلسة",
  student_device_bound_on_checkin: "ربط جهاز طالب عند أول تحضير",
  student_login_device_mismatch_blocked: "حظر دخول طالب من جهاز ثانٍ غير معتمد",
  student_login_device_conflict_blocked: "حظر دخول على جهاز مرتبط بطالب آخر",
  student_session_device_mismatch_revoked: "إنهاء جلسة طالب تلقائياً لاختلاف الجهاز",
  academic_term_created: "إضافة فصل دراسي",
  academic_term_updated: "تحديث فصل دراسي",
  academic_term_activated: "تفعيل الفصل الدراسي النشط",
  program_created: "إضافة برنامج أكاديمي",
  program_updated: "تحديث برنامج أكاديمي",
  staff_account_created: "إنشاء حساب كادر أكاديمي",
  staff_role_updated: "تعديل صلاحية عضو كادر",
  section_lecturer_assigned: "إسناد شعبة لعضو هيئة تدريس",
  attendance_session_opened: "فتح جلسة تحضير",
  attendance_session_auto_opened: "فتح تلقائي لجلسة تحضير بالجدول",
  attendance_session_override_opened: "فتح جلسة اختبار / محاضرة تعويضية",
  attendance_session_closed: "إغلاق جلسة تحضير",
  section_auto_open_updated: "تحديث إعدادات الفتح التلقائي للشعبة",
  manual_attendance_marked: "تحضير يدوي لطالب",
  attendance_report_exported: "تصدير كشف حضور (Excel)",
  attendance_buddy_punching_blocked: "حظر تحضير بالإنابة (جهاز مكرر)",
  attendance_device_mismatch_blocked: "حظر تحضير من جهاز غير مطابق",
  attendance_invalid_qr_signature: "محاولة مسح QR بتوقيع غير صالح",
  attendance_excuse_submitted: "تقديم عذر غياب من طالب",
  attendance_excuse_approved: "قبول عذر غياب (تحويل لمستأذن)",
  attendance_excuse_rejected: "رفض عذر غياب",
  staff_announcement_created: "نشر خبر اختبار / إعلان رسمي",
  staff_announcement_updated: "تحديث/تثبيت إعلان رسمي",
  staff_announcement_deleted: "حذف إعلان رسمي",
  staff_login_failed: "محاولة دخول فاشلة لبوابة الكادر",
  staff_login_lockout: "قفل أمني لبوابة الكادر (5 محاولات)",
  staff_new_device_or_ip_login: "دخول كادر من IP أو متصفح جديد",
  emergency_kill_switch: "تجميد حساب وإنهاء الجلسات فوراً (Kill Switch)",
  account_unsuspended: "فك تجميد حساب كادر",
  suspended_access_blocked: "حظر وصول من حساب كادر مجمّد",
};

const SECURITY_ALERT_ACTIONS = new Set([
  "student_login_device_mismatch_blocked",
  "student_login_device_conflict_blocked",
  "student_session_device_mismatch_revoked",
  "attendance_buddy_punching_blocked",
  "attendance_device_mismatch_blocked",
  "attendance_invalid_qr_signature",
  "staff_login_failed",
  "staff_login_lockout",
  "staff_new_device_or_ip_login",
  "emergency_kill_switch",
  "suspended_access_blocked",
]);

const ROLE_LABELS_AR: Record<string, string> = {
  super_admin: "المشرف الأعلى",
  coordinator: "المنسق الأكاديمي",
  lecturer: "عضو هيئة التدريس",
  student: "طالب",
};

const ROLE_BADGE_CLASSES: Record<string, string> = {
  super_admin:
    "bg-[#D97706]/15 text-[#B45309] dark:text-[#F59E0B] border-[#D97706]/30",
  coordinator:
    "bg-[#1E40AF]/10 text-[#1E40AF] dark:text-[#60A5FA] border-[#1E40AF]/25",
  lecturer:
    "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
  student:
    "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20",
};

function formatAuditSummary(entry: AuditEntry): string {
  const data = entry.new_data;
  if (!data) return "—";

  const reason = typeof data.reason === "string" ? data.reason : null;
  const studentId =
    typeof data.student_academic_id === "string"
      ? data.student_academic_id
      : null;
  const fileName = typeof data.file_name === "string" ? data.file_name : null;

  if (entry.action === "manual_attendance_marked") {
    const statusLabel =
      data.status === "present"
        ? "حاضر"
        : data.status === "late"
          ? "متأخر"
          : data.status === "excused"
            ? "بعذر"
            : data.status === "absent"
              ? "غائب"
              : String(data.status ?? "");
    return `طالب: ${studentId ?? "—"} | الحالة: ${statusLabel}${reason ? ` | السبب: ${reason}` : ""}`;
  }

  if (entry.action === "attendance_buddy_punching_blocked") {
    const otherStudent =
      typeof data.existing_student_academic_id === "string"
        ? data.existing_student_academic_id
        : null;
    return `الطالب: ${studentId ?? "—"}${otherStudent ? ` (الجهاز استُخدم مسبقاً للطالب ${otherStudent})` : ""}`;
  }

  if (entry.action === "attendance_device_mismatch_blocked") {
    return `الطالب: ${studentId ?? "—"} — محاولة تحضير من بصمة جهاز مختلفة عن المسجّل`;
  }

  if (entry.action === "attendance_session_opened") {
    const title = typeof data.title === "string" ? data.title : "جلسة تحضير";
    const mins =
      typeof data.duration_minutes === "number"
        ? ` (${data.duration_minutes} د)`
        : "";
    return `${title}${mins}`;
  }

  if (reason) {
    return `السبب: ${reason}`;
  }

  if (fileName) {
    return `الملف: ${fileName} (طلبة: ${String(data.upserted_students ?? 0)}، تسجيلات: ${String(data.enrollments_linked ?? 0)})`;
  }

  return JSON.stringify(data).slice(0, 110);
}

export function AuditLogsPanel() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [actionFilter, setActionFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await staffFetch<{ logs: AuditEntry[] }>("/api/staff/audit-logs");
    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? "تعذر تحميل سجل التدقيق.");
    } else {
      setLogs(res.data.logs ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void staffFetch<{ logs: AuditEntry[] }>("/api/staff/audit-logs").then(
      (res) => {
        if (!active) return;
        if (!res.ok || !res.data) {
          setErrorMsg(res.error ?? "تعذر تحميل سجل التدقيق.");
        } else {
          setLogs(res.data.logs ?? []);
        }
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const availableActions = useMemo(() => {
    const set = new Set<string>(Object.keys(ACTION_LABELS_AR));
    for (const log of logs) {
      if (log.action) set.add(log.action);
    }
    return Array.from(set);
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (actionFilter !== "all" && entry.action !== actionFilter) {
        return false;
      }
      if (roleFilter !== "all" && (entry.actor_role ?? "") !== roleFilter) {
        return false;
      }
      if (q) {
        const label = ACTION_LABELS_AR[entry.action] ?? entry.action;
        const roleLabel = entry.actor_role
          ? (ROLE_LABELS_AR[entry.actor_role] ?? entry.actor_role)
          : "";
        const summary = formatAuditSummary(entry);
        const hay = [
          entry.action,
          label,
          entry.actor_role ?? "",
          roleLabel,
          entry.target_table,
          entry.target_id ?? "",
          summary,
          entry.new_data ? JSON.stringify(entry.new_data) : "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, actionFilter, roleFilter, searchQuery]);

  const hasActiveFilters =
    actionFilter !== "all" ||
    roleFilter !== "all" ||
    searchQuery.trim().length > 0;

  return (
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <FileSearch className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold">
              سجل التدقيق غير القابل للتعديل (Append-Only Audit Logs)
            </h3>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              جميع العمليات الإدارية والأمنية وجلسات التحضير موثّقة تلقائياً على الخادم.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
            عرض {filteredLogs.length} من {logs.length}
          </span>
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
        <div className="md:col-span-5 relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث في السجل (رقم أكاديمي، سبب، جدول، تفاصيل...)"
            className="w-full pr-9 pl-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs focus:outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          />
        </div>

        <div className="md:col-span-4 relative">
          <Filter className="w-3.5 h-3.5 text-[#64748B] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            aria-label="تصفية حسب نوع الإجراء"
            className="w-full pr-9 pl-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs focus:outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          >
            <option value="all">جميع الإجراءات</option>
            {availableActions.map((actionKey) => (
              <option key={actionKey} value={actionKey}>
                {ACTION_LABELS_AR[actionKey] ?? actionKey}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 flex items-center gap-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="تصفية حسب الدور"
            className="flex-1 px-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs focus:outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          >
            <option value="all">جميع الأدوار</option>
            <option value="super_admin">المشرف الأعلى (super_admin)</option>
            <option value="coordinator">المنسق (coordinator)</option>
            <option value="lecturer">الدكتور (lecturer)</option>
            <option value="student">الطالب (student)</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setActionFilter("all");
                setRoleFilter("all");
                setSearchQuery("");
              }}
              title="مسح الفلاتر"
              className="p-2 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] hover:text-rose-600 hover:border-rose-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
        <table className="w-full text-xs text-right">
          <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
            <tr>
              <th className="p-2.5">الوقت</th>
              <th className="p-2.5">الإجراء</th>
              <th className="p-2.5">الدور</th>
              <th className="p-2.5">الجدول / الهدف</th>
              <th className="p-2.5">تفاصيل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {filteredLogs.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="p-6 text-center text-[#475569] dark:text-[#94A3B8]"
                >
                  {loading
                    ? "جارٍ تحميل السجل..."
                    : hasActiveFilters
                      ? "لا توجد نتائج مطابقة لمعايير التصفية الحالية."
                      : "لا توجد عمليات مسجلة بعد."}
                </td>
              </tr>
            ) : (
              filteredLogs.map((entry) => {
                const isSecurityAlert = SECURITY_ALERT_ACTIONS.has(entry.action);
                const summaryText = formatAuditSummary(entry);
                const roleKey = entry.actor_role ?? "";
                const roleBadgeClass =
                  ROLE_BADGE_CLASSES[roleKey] ??
                  "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20";

                return (
                  <tr
                    key={entry.id}
                    className={
                      isSecurityAlert
                        ? "bg-rose-500/[0.04] dark:bg-rose-500/[0.06]"
                        : ""
                    }
                  >
                    <td className="p-2.5 whitespace-nowrap font-mono text-[11px]">
                      {new Date(entry.created_at).toLocaleString("ar-YE", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td className="p-2.5 font-semibold">
                      <div className="inline-flex items-center gap-1.5">
                        {isSecurityAlert && (
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        )}
                        <span
                          className={
                            isSecurityAlert
                              ? "text-rose-700 dark:text-rose-300"
                              : ""
                          }
                        >
                          {ACTION_LABELS_AR[entry.action] ?? entry.action}
                        </span>
                      </div>
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${roleBadgeClass}`}
                      >
                        {ROLE_LABELS_AR[roleKey] ?? (entry.actor_role || "—")}
                      </span>
                    </td>
                    <td className="p-2.5 font-mono text-[11px]" dir="ltr">
                      {entry.target_table}
                      {entry.target_id ? `:${entry.target_id.slice(0, 12)}` : ""}
                    </td>
                    <td
                      className="p-2.5 text-[#475569] dark:text-[#94A3B8] max-w-sm truncate"
                      title={summaryText}
                    >
                      {summaryText}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
