"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";
import { getRoleLabelAr } from "@/lib/attendance-auth";

interface SecurityEventItem {
  id: string;
  user_id: string | null;
  email: string | null;
  event_type: string;
  severity: "info" | "warning" | "critical";
  ip_address: string | null;
  user_agent: string | null;
  reason: string | null;
  created_at: string;
}

interface StaffSecurityMember {
  user_id: string;
  email: string;
  role: string;
  display_name: string;
  is_suspended: boolean;
  suspended_at: string | null;
  suspended_reason: string | null;
  last_login_ip: string | null;
  last_login_ua: string | null;
  last_login_at: string | null;
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  login_failed: "محاولة دخول فاشلة لبوابة الكادر",
  lockout_triggered: "تفعيل قفل أمني (15 دقيقة) بعد 5 محاولات",
  new_device_or_ip_login: "دخول عضو كادر من IP أو متصفح جديد",
  emergency_kill_switch: "تفعيل مفتاح الإيقاف الطارئ (Kill Switch)",
  account_unsuspended: "فك تجميد حساب كادر",
  origin_rejected: "رفض طلب من مصدر Origin غير موثوق",
  suspended_access_blocked: "حظر محاولة وصول من حساب مجمّد",
};

export function AdminSecurityPanel({ currentUserId }: { currentUserId: string }) {
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [staff, setStaff] = useState<StaffSecurityMember[]>([]);
  const [summary, setSummary] = useState({
    totalEvents: 0,
    criticalCount: 0,
    warningCount: 0,
    suspendedCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [killTarget, setKillTarget] = useState<StaffSecurityMember | null>(null);
  const [killReason, setKillReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await staffFetch<{
      events: SecurityEventItem[];
      staff: StaffSecurityMember[];
      summary: typeof summary;
    }>("/api/staff/admin/security");
    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? "تعذر تحميل بيانات الأمان والتنبيهات.");
    } else {
      setEvents(res.data.events ?? []);
      setStaff(res.data.staff ?? []);
      setSummary(
        res.data.summary ?? {
          totalEvents: 0,
          criticalCount: 0,
          warningCount: 0,
          suspendedCount: 0,
        }
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void staffFetch<{
      events: SecurityEventItem[];
      staff: StaffSecurityMember[];
      summary: typeof summary;
    }>("/api/staff/admin/security").then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? "تعذر تحميل بيانات الأمان والتنبيهات.");
      } else {
        setEvents(res.data.events ?? []);
        setStaff(res.data.staff ?? []);
        setSummary(
          res.data.summary ?? {
            totalEvents: 0,
            criticalCount: 0,
            warningCount: 0,
            suspendedCount: 0,
          }
        );
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleKillSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!killTarget) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await staffFetch<{ message?: string }>(
        "/api/staff/admin/security",
        {
          method: "POST",
          body: {
            action: "kill_switch",
            targetUserId: killTarget.user_id,
            reason: killReason,
          },
        }
      );
      if (!res.ok) {
        setErrorMsg(res.error ?? "تعذر تفعيل مفتاح الإيقاف الطارئ.");
        return;
      }
      setSuccessMsg(res.data?.message ?? "تم تجميد الحساب وإنهاء الجلسات.");
      setKillTarget(null);
      setKillReason("");
      await loadSecurity();
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnsuspend = async (member: StaffSecurityMember) => {
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await staffFetch<{ message?: string }>(
        "/api/staff/admin/security",
        {
          method: "POST",
          body: {
            action: "unsuspend",
            targetUserId: member.user_id,
            reason: "إعادة التفعيل بواسطة المشرف الأعلى بعد التحقق الأمني",
          },
        }
      );
      if (!res.ok) {
        setErrorMsg(res.error ?? "تعذر فك تجميد الحساب.");
        return;
      }
      setSuccessMsg(res.data?.message ?? "تم فك تجميد الحساب.");
      await loadSecurity();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* ملخص الحالة الأمنية */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
            تنبيهات حرجة (Critical)
          </p>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">
            {summary.criticalCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
            تحذيرات دخول / IP جديد
          </p>
          <p className="text-2xl font-bold text-[#D97706] dark:text-[#F59E0B] mt-1">
            {summary.warningCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
            حسابات كادر مجمّدة
          </p>
          <p className="text-2xl font-bold text-[#1E40AF] dark:text-[#3B82F6] mt-1">
            {summary.suspendedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              إجمالي الأحداث
            </p>
            <p className="text-2xl font-bold mt-1">{summary.totalEvents}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadSecurity()}
            disabled={loading}
            className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF]"
            title="تحديث التنبيهات"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* مفتاح الإيقاف الطارئ لحسابات الكادر (Emergency Kill Switch) */}
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <Power className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold">
              مفتاح الإيقاف الطارئ لحسابات الكادر (Emergency Kill Switch)
            </h3>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              يجمد الحساب فوراً وينهي جميع الجلسات النشطة عالمياً (Global Sign-Out) حتى لو كان يحمل JWT سارياً.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
              <tr>
                <th className="p-2.5">عضو الكادر</th>
                <th className="p-2.5">الدور</th>
                <th className="p-2.5">آخر IP دخول</th>
                <th className="p-2.5">الحالة</th>
                <th className="p-2.5">الإجراء الأمني</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {staff.map((m) => (
                <tr key={m.user_id}>
                  <td className="p-2.5">
                    <div className="font-semibold">
                      {m.display_name || m.email || m.user_id.slice(0, 8)}
                    </div>
                    <div className="text-[11px] text-[#64748B]" dir="ltr">
                      {m.email}
                    </div>
                  </td>
                  <td className="p-2.5">{getRoleLabelAr(m.role)}</td>
                  <td className="p-2.5 font-mono text-[11px]" dir="ltr">
                    {m.last_login_ip ?? "—"}
                    {m.last_login_at && (
                      <div className="text-[10px] text-[#64748B]">
                        {new Date(m.last_login_at).toLocaleString("ar-YE", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </div>
                    )}
                  </td>
                  <td className="p-2.5">
                    {m.is_suspended ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                        <ShieldAlert className="w-3 h-3" /> مجمّد أمنياً
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        <ShieldCheck className="w-3 h-3" /> نشط
                      </span>
                    )}
                  </td>
                  <td className="p-2.5">
                    {m.user_id === currentUserId ? (
                      <span className="text-[11px] text-[#64748B]">
                        حسابك الحالي
                      </span>
                    ) : m.is_suspended ? (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleUnsuspend(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                      >
                        <Unlock className="w-3 h-3" />
                        <span>فك التجميد</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setKillTarget(m);
                          setKillReason("");
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                      >
                        <Power className="w-3 h-3" />
                        <span>تجميد وإنهاء الجلسات فوراً</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* سجل تنبيهات الأمان ومحاولات الاختراق */}
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B]" />
          <span>سجل تنبيهات الأمان والدخول من أجهزة جديدة</span>
        </h3>

        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
              <tr>
                <th className="p-2.5">الوقت</th>
                <th className="p-2.5">الحدث</th>
                <th className="p-2.5">البريد</th>
                <th className="p-2.5">IP</th>
                <th className="p-2.5">السبب / التفاصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {events.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="p-6 text-center text-[#475569] dark:text-[#94A3B8]"
                  >
                    {loading
                      ? "جارٍ تحميل تنبيهات الأمان..."
                      : "لا توجد تنبيهات أمنية مسجلة حالياً — النظام آمن."}
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr
                    key={ev.id}
                    className={
                      ev.severity === "critical"
                        ? "bg-rose-500/[0.05]"
                        : ev.severity === "warning"
                          ? "bg-amber-500/[0.04]"
                          : ""
                    }
                  >
                    <td className="p-2.5 whitespace-nowrap font-mono text-[11px]">
                      {new Date(ev.created_at).toLocaleString("ar-YE", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td className="p-2.5 font-semibold">
                      <span
                        className={
                          ev.severity === "critical"
                            ? "text-rose-700 dark:text-rose-300"
                            : ev.severity === "warning"
                              ? "text-[#B45309] dark:text-[#F59E0B]"
                              : ""
                        }
                      >
                        {EVENT_TYPE_LABELS[ev.event_type] ?? ev.event_type}
                      </span>
                    </td>
                    <td className="p-2.5 font-mono text-[11px]" dir="ltr">
                      {ev.email ?? "—"}
                    </td>
                    <td className="p-2.5 font-mono text-[11px]" dir="ltr">
                      {ev.ip_address ?? "—"}
                    </td>
                    <td className="p-2.5 text-[#475569] dark:text-[#94A3B8] max-w-sm">
                      {ev.reason ?? "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* نافذة تأكيد التجميد الفوري (Kill Switch Modal) */}
      {killTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleKillSwitch}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131C31] border border-rose-500/40 p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <Power className="w-5 h-5" />
              <h4 className="text-sm font-bold">
                تأكيد التجميد الفوري (Emergency Kill Switch)
              </h4>
            </div>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              سيتم تجميد حساب{" "}
              <strong>{killTarget.display_name || killTarget.email}</strong> فوراً
              وإنهاء كافة جلساته النشطة ومنع وصوله لجميع مسارات الكادر.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">
                سبب التجميد الأمني (إلزامي)
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={killReason}
                onChange={(e) => setKillReason(e.target.value)}
                placeholder="مثال: اشتباه في اختراق الحساب أو دخول غير مصرح من IP مجهول"
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setKillTarget(null)}
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>تجميد وإنهاء الجلسات الآن</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
