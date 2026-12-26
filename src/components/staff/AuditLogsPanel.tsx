"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileSearch, RefreshCw } from "lucide-react";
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
  student_device_bound_on_login: "ربط جهاز طالب عند الدخول",
  academic_term_created: "إضافة فصل دراسي",
  academic_term_updated: "تحديث فصل دراسي",
  academic_term_activated: "تفعيل الفصل الدراسي النشط",
  program_created: "إضافة برنامج أكاديمي",
  program_updated: "تحديث برنامج أكاديمي",
  staff_account_created: "إنشاء حساب كادر أكاديمي",
  staff_role_updated: "تعديل صلاحية عضو كادر",
  section_lecturer_assigned: "إسناد شعبة لعضو هيئة تدريس",
};

export function AuditLogsPanel() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  return (
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <FileSearch className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold">
              سجل التدقيق غير القابل للتعديل (Append-Only Audit Logs)
            </h3>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              جميع العمليات الإدارية موثّقة تلقائياً على الخادم ولا يمكن حذفها أو تعديلها.
            </p>
          </div>
        </div>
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
            {logs.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="p-6 text-center text-[#475569] dark:text-[#94A3B8]"
                >
                  {loading ? "جارٍ تحميل السجل..." : "لا توجد عمليات مسجلة بعد."}
                </td>
              </tr>
            ) : (
              logs.map((entry) => {
                const reason =
                  typeof entry.new_data?.reason === "string"
                    ? entry.new_data.reason
                    : null;
                const fileName =
                  typeof entry.new_data?.file_name === "string"
                    ? entry.new_data.file_name
                    : null;
                const summaryText = reason
                  ? `السبب: ${reason}`
                  : fileName
                    ? `الملف: ${fileName} (طلبة: ${String(entry.new_data?.upserted_students ?? 0)}، تسجيلات: ${String(entry.new_data?.enrollments_linked ?? 0)})`
                    : entry.new_data
                      ? JSON.stringify(entry.new_data).slice(0, 90)
                      : "—";

                return (
                  <tr key={entry.id}>
                    <td className="p-2.5 whitespace-nowrap font-mono text-[11px]">
                      {new Date(entry.created_at).toLocaleString("ar-YE", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td className="p-2.5 font-semibold">
                      {ACTION_LABELS_AR[entry.action] ?? entry.action}
                    </td>
                    <td className="p-2.5 font-mono text-[11px]">
                      {entry.actor_role ?? "—"}
                    </td>
                    <td className="p-2.5 font-mono text-[11px]" dir="ltr">
                      {entry.target_table}
                      {entry.target_id ? `:${entry.target_id.slice(0, 12)}` : ""}
                    </td>
                    <td className="p-2.5 text-[#475569] dark:text-[#94A3B8] max-w-xs truncate">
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
