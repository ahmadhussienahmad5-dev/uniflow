"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  KeyRound,
  Loader2,
  MapPin,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  X,
  XCircle,
} from "lucide-react";
import { QrCameraScanner } from "@/components/QrCameraScanner";
import { StaffAnnouncementsFeed } from "@/components/StaffAnnouncementsFeed";
import { staffFetch } from "@/lib/staff-api-client";
import { getOrCreateDeviceId } from "@/lib/device-id";
import { normalizeDigits } from "@/lib/attendance-auth";
import type { SectionWindowStatus } from "@/lib/attendance-schedule";

interface StudentAttendanceSection {
  section_id: string;
  course_code: string;
  course_name: string;
  section_type: string;
  target_group: string;
  lecturer_name: string;
  room: string;
  day_of_week: number | null;
  start_time: string | null;
  end_time: string | null;
  window_status: SectionWindowStatus;
  check_in_unlocked: boolean;
  absence_limit_percent: number;
  total_sessions: number;
  present_count: number;
  late_count: number;
  excused_count: number;
  absent_count: number;
  absence_percent: number;
  warning_level: "safe" | "warning" | "danger";
  has_open_session: boolean;
  recent_sessions: Array<{
    session_id: string;
    title: string;
    session_date: string;
    is_open: boolean;
    status: string;
    method: string | null;
    receipt_code: string | null;
    manual_reason?: string | null;
    checked_in_at: string | null;
  }>;
}

interface StudentAttendanceResponse {
  linked: boolean;
  student: {
    academic_id: string;
    full_name: string;
    level: string;
    theory_group: string;
    practical_group: string;
    has_bound_device: boolean;
    bound_device_preview: string | null;
  } | null;
  term: { id: string; name: string } | null;
  adenNow?: { date: string; dayOfWeek: number; time: string };
  canCheckInNow: boolean;
  nextCheckInLabelAr: string;
  overall: {
    totalSessions: number;
    presentCount: number;
    lateCount: number;
    excusedCount: number;
    absentCount: number;
    absenceRate: number;
  };
  sections: StudentAttendanceSection[];
}

interface StudentExcuseItem {
  id: string;
  section_id: string;
  session_id: string | null;
  lecture_date: string;
  reason_text: string;
  attachment_url: string | null;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  created_at: string;
  course_name: string;
  target_group: string;
  session_title: string | null;
}

interface CheckInSuccess {
  receiptCode: string;
  checkedInAt: string;
  sessionTitle: string;
  courseName: string;
  deviceJustBound: boolean;
  message: string;
}

const SECTION_TYPE_AR: Record<string, string> = {
  theory: "نظري",
  practical: "عملي",
  tutorial: "تمارين",
  remedial: "تكميلي",
  activity: "نشاط",
};

const SESSION_STATUS_AR: Record<string, { label: string; cls: string }> = {
  present: {
    label: "حاضر",
    cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  late: {
    label: "متأخر",
    cls: "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]",
  },
  excused: {
    label: "مستأذن",
    cls: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.15)] dark:text-[#60A5FA]",
  },
  absent: {
    label: "غائب",
    cls: "bg-rose-500/10 text-rose-600 dark:text-rose-300",
  },
  pending: {
    label: "جلسة مفتوحة الآن",
    cls: "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]",
  },
};

export default function StudentAttendancePage() {
  const [data, setData] = useState<StudentAttendanceResponse | null>(null);
  const [excuses, setExcuses] = useState<StudentExcuseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(
    null
  );

  // Check-in Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [checkInTab, setCheckInTab] = useState<"qr" | "code">("qr");
  const [shortCode, setShortCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<CheckInSuccess | null>(
    null
  );

  // Submit Excuse Modal
  const [excuseSection, setExcuseSection] =
    useState<StudentAttendanceSection | null>(null);
  const [excuseSessionId, setExcuseSessionId] = useState<string>("");
  const [excuseDate, setExcuseDate] = useState<string>("");
  const [excuseReason, setExcuseReason] = useState<string>("");
  const [excuseAttachment, setExcuseAttachment] = useState<string>("");
  const [submittingExcuse, setSubmittingExcuse] = useState(false);
  const [excuseModalError, setExcuseModalError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [meRes, excRes] = await Promise.all([
      staffFetch<StudentAttendanceResponse>("/api/attendance/me"),
      staffFetch<{ excuses: StudentExcuseItem[] }>("/api/attendance/excuses"),
    ]);

    if (!meRes.ok || !meRes.data) {
      setErrorMsg(meRes.error ?? "تعذر تحميل سجل الحضور والغياب.");
      setLoading(false);
      return;
    }
    setData(meRes.data);
    if (excRes.ok && excRes.data) {
      setExcuses(excRes.data.excuses ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      staffFetch<StudentAttendanceResponse>("/api/attendance/me"),
      staffFetch<{ excuses: StudentExcuseItem[] }>("/api/attendance/excuses"),
    ]).then(([meRes, excRes]) => {
      if (!active) return;
      if (!meRes.ok || !meRes.data) {
        setErrorMsg(meRes.error ?? "تعذر تحميل سجل الحضور والغياب.");
        setLoading(false);
        return;
      }
      setData(meRes.data);
      if (excRes.ok && excRes.data) {
        setExcuses(excRes.data.excuses ?? []);
      }
      if (
        meRes.data.canCheckInNow &&
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("scan") === "1"
      ) {
        setCheckInTab("qr");
        setModalOpen(true);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const submitCheckIn = useCallback(
    async (
      payload:
        | { method: "qr"; qrPayload: string }
        | { method: "code"; shortCode: string }
    ) => {
      setSubmitting(true);
      setModalError(null);
      setSuccessReceipt(null);
      try {
        const deviceId = await getOrCreateDeviceId();
        const res = await staffFetch<CheckInSuccess>(
          "/api/attendance/check-in",
          {
            method: "POST",
            body: { ...payload, deviceId },
          }
        );
        if (!res.ok || !res.data) {
          setModalError(res.error ?? "تعذر تسجيل الحضور.");
          return;
        }
        setSuccessReceipt(res.data);
        setShortCode("");
        await loadSummary();
      } finally {
        setSubmitting(false);
      }
    },
    [loadSummary]
  );

  const handleQrDecoded = useCallback(
    (decodedText: string) => {
      void submitCheckIn({ method: "qr", qrPayload: decodedText });
    },
    [submitCheckIn]
  );

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeDigits(shortCode).replace(/\D/g, "");
    if (cleaned.length !== 6) {
      setModalError("يرجى إدخال رمز التحضير المكوّن من 6 أرقام.");
      return;
    }
    await submitCheckIn({ method: "code", shortCode: cleaned });
  };

  const openCheckInModal = (initialTab: "qr" | "code" = "qr") => {
    setCheckInTab(initialTab);
    setModalError(null);
    setSuccessReceipt(null);
    setShortCode("");
    setModalOpen(true);
  };

  const openExcuseModal = (sec: StudentAttendanceSection) => {
    setExcuseSection(sec);
    const firstAbsent = sec.recent_sessions.find((s) => s.status === "absent");
    setExcuseSessionId(firstAbsent?.session_id ?? "");
    setExcuseDate(
      firstAbsent?.session_date ??
        data?.adenNow?.date ??
        new Date().toISOString().slice(0, 10)
    );
    setExcuseReason("");
    setExcuseAttachment("");
    setExcuseModalError(null);
  };

  const handleExcuseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excuseSection) return;
    setSubmittingExcuse(true);
    setExcuseModalError(null);
    try {
      const res = await staffFetch<{ ok: boolean; message?: string }>(
        "/api/attendance/excuses",
        {
          method: "POST",
          body: {
            sectionId: excuseSection.section_id,
            sessionId: excuseSessionId || null,
            lectureDate: excuseDate,
            reasonText: excuseReason.trim(),
            attachmentUrl: excuseAttachment.trim() || null,
          },
        }
      );
      if (!res.ok) {
        setExcuseModalError(res.error ?? "تعذر إرسال طلب العذر.");
        return;
      }
      setExcuseSection(null);
      setToastMsg(
        res.data?.message ?? "تم إرسال طلب العذر إلى أستاذ المادة بنجاح."
      );
      await loadSummary();
    } finally {
      setSubmittingExcuse(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* الترويسة وبوابة التحضير المقيدة بموعد المحاضرة */}
      <div className="rounded-2xl border border-[#BFDBFE] dark:border-[#3B82F6]/30 bg-gradient-to-l from-[#EFF6FF] to-white dark:from-[rgba(59,130,246,0.14)] dark:to-[#131C31] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1E40AF] dark:text-[#60A5FA]">
            <ShieldCheck className="w-4 h-4" />
            <span>نظام الحضور والغياب الجامعي الذكي — توقيت صنعاء</span>
          </div>
          <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F8FAFC]">
            الحضور والغياب
          </h1>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            {data?.student
              ? `${data.student.full_name} • ${data.student.academic_id} • نظري ${data.student.theory_group || "م1"} • عملي ${data.student.practical_group || "—"}`
              : data?.term?.name || "تابع حضورك ونسبة الغياب في جميع مقرراتك"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.canCheckInNow ? (
            <>
              <button
                type="button"
                onClick={() => openCheckInModal("qr")}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold shadow-sm transition-colors"
              >
                <QrCode className="w-4 h-4" />
                <span>تسجيل الحضور الآن</span>
              </button>

              <button
                type="button"
                onClick={() => openCheckInModal("code")}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] text-xs font-bold transition-opacity hover:opacity-90"
              >
                <KeyRound className="w-4 h-4" />
                <span>الرمز الرقمي</span>
              </button>
            </>
          ) : (
            <div className="px-4 py-2.5 rounded-xl bg-white/90 dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] space-y-0.5 max-w-md">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E40AF] dark:text-[#60A5FA]">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  الموعد القادم:{" "}
                  {data?.nextCheckInLabelAr ?? "حسب جدول م1 الأسبوعي"}
                </span>
              </div>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                خيار التحضير يظهر تلقائياً عند بداية المحاضرة فقط
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={loading}
            className="p-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8]"
            title="تحديث السجل"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* أخبار الاختبارات والإعلانات الرسمية من الكادر */}
      <StaffAnnouncementsFeed />

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {toastMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* إحصائيات عامة وحالة الجهاز */}
      {data?.linked && data.student && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              إجمالي المحاضرات المرصودة
            </p>
            <p className="text-2xl font-bold mt-1">{data.overall.totalSessions}</p>
          </div>
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              الحضور (مع المتأخر) • مستأذن: {data.overall.excusedCount}
            </p>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {data.overall.presentCount + data.overall.lateCount}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              نسبة الغياب غير المبرر (لا تشمل مستأذن)
            </p>
            <p
              className={`text-2xl font-bold mt-1 ${
                data.overall.absenceRate >= 25
                  ? "text-rose-600 dark:text-rose-400"
                  : data.overall.absenceRate >= 15
                    ? "text-[#D97706] dark:text-[#F59E0B]"
                    : "text-[#1E40AF] dark:text-[#3B82F6]"
              }`}
            >
              {data.overall.absenceRate}%
            </p>
          </div>
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
              <Smartphone className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
              <span>بصمة الجهاز</span>
            </div>
            <p className="text-xs font-bold mt-2">
              {data.student.has_bound_device ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                  مربوط ({data.student.bound_device_preview})
                </span>
              ) : (
                <span className="text-[#D97706] dark:text-[#F59E0B]">
                  سيُربط تلقائياً عند أول تحضير
                </span>
              )}
            </p>
          </div>
        </div>
      )}

      {/* حالة عدم الربط */}
      {!loading && data && !data.linked && (
        <div className="rounded-2xl border border-[#D97706]/30 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.12)] p-5 text-xs text-[#92400E] dark:text-[#F59E0B] space-y-1">
          <p className="font-bold">حسابك غير مرتبط بسجل أكاديمي بعد</p>
          <p>
            يرجى التأكد من تفعيل حسابك بالرقم الأكاديمي (12 رقماً) أو مراجعة منسق
            التخصص لربط سجلّك في <code>students_roster</code>.
          </p>
        </div>
      )}

      {/* بطاقات المقررات والشعب المسجّل بها الطالب */}
      {loading ? (
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-10 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
          جارٍ تحميل مقرراتك وجدول م1 وسجل الحضور...
        </div>
      ) : (
        data &&
        data.linked && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              المقررات والشعب المسجّلة ({data.sections.length})
            </h2>

            {data.sections.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-8 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
                لا توجد شعب دراسية مسجّلة لك في الفصل النشط حالياً.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.sections.map((sec) => {
                  const isExpanded = expandedSectionId === sec.section_id;
                  const win = sec.window_status;
                  return (
                    <div
                      key={sec.section_id}
                      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            dir="ltr"
                            className="text-[10px] font-mono font-bold text-[#1E40AF] dark:text-[#3B82F6]"
                          >
                            {sec.course_code}
                          </span>
                          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                            {sec.course_name}
                          </h3>
                          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                            {SECTION_TYPE_AR[sec.section_type] ?? sec.section_type}{" "}
                            • مجموعة {sec.target_group || "الكل"}
                            {sec.lecturer_name ? ` • ${sec.lecturer_name}` : ""}
                          </p>
                        </div>

                        {sec.check_in_unlocked && sec.has_open_session ? (
                          <button
                            type="button"
                            onClick={() => openCheckInModal("qr")}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-[10px] font-bold animate-pulse"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>تحضير مفتوح</span>
                          </button>
                        ) : win.dayNameAr && win.timeRangeAr ? (
                          <span className="shrink-0 px-2 py-1 rounded-lg bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[10px] font-semibold text-[#475569] dark:text-[#94A3B8]">
                            {win.dayNameAr} {win.timeRangeAr}
                          </span>
                        ) : null}
                      </div>

                      {(sec.room || win.nextLectureLabelAr) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#0B1120] px-2.5 py-1.5 rounded-xl">
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#60A5FA]" />
                            {win.nextLectureLabelAr}
                          </span>
                          {sec.room && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-[#D97706] dark:text-[#F59E0B]" />
                              {sec.room}
                            </span>
                          )}
                        </div>
                      )}

                      {/* إحصائيات الشعبة */}
                      <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">
                        <div className="p-2 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120]">
                          <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                            الجلسات
                          </p>
                          <p className="font-bold text-sm">{sec.total_sessions}</p>
                        </div>
                        <div className="p-2 rounded-xl bg-emerald-500/10">
                          <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                            حضور
                          </p>
                          <p className="font-bold text-sm text-emerald-700 dark:text-emerald-300">
                            {sec.present_count + sec.late_count}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)]">
                          <p className="text-[10px] text-[#1E40AF] dark:text-[#60A5FA]">
                            مستأذن
                          </p>
                          <p className="font-bold text-sm text-[#1E40AF] dark:text-[#60A5FA]">
                            {sec.excused_count}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-rose-500/10">
                          <p className="text-[10px] text-rose-600 dark:text-rose-300">
                            غياب
                          </p>
                          <p className="font-bold text-sm text-rose-600 dark:text-rose-300">
                            {sec.absent_count}
                          </p>
                        </div>
                        <div className="p-2 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120]">
                          <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                            الغياب %
                          </p>
                          <p
                            className={`font-bold text-sm ${
                              sec.warning_level === "danger"
                                ? "text-rose-600 dark:text-rose-400"
                                : sec.warning_level === "warning"
                                  ? "text-[#D97706] dark:text-[#F59E0B]"
                                  : "text-[#1E40AF] dark:text-[#3B82F6]"
                            }`}
                          >
                            {sec.absence_percent}%
                          </p>
                        </div>
                      </div>

                      {/* شريط نسبة الغياب وحد الحرمان 25% */}
                      <div className="space-y-1">
                        <div className="w-full h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              sec.warning_level === "danger"
                                ? "bg-rose-600"
                                : sec.warning_level === "warning"
                                  ? "bg-[#F59E0B]"
                                  : "bg-[#1E40AF] dark:bg-[#3B82F6]"
                            }`}
                            style={{
                              width: `${Math.min(100, (sec.absence_percent / sec.absence_limit_percent) * 100)}%`,
                            }}
                          />
                        </div>
                        {sec.warning_level === "danger" && (
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 pt-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              تحذير حرمان: بلغت نسبة غيابك {sec.absence_percent}%
                              (الحد الأقصى {sec.absence_limit_percent}%).
                            </span>
                          </div>
                        )}
                        {sec.warning_level === "warning" && (
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#92400E] dark:text-[#F59E0B] pt-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              تنبيه: تقترب من حد الحرمان (
                              {sec.absence_limit_percent}%).
                            </span>
                          </div>
                        )}
                      </div>

                      {/* زر تقديم عذر للدكتور + سجل الجلسات */}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                        <button
                          type="button"
                          onClick={() => openExcuseModal(sec)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D97706]/35 bg-[#FEF3C7]/60 dark:bg-[rgba(245,158,11,0.12)] text-[#92400E] dark:text-[#F59E0B] text-[11px] font-bold hover:opacity-90"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>تقديم عذر للدكتور</span>
                        </button>

                        {sec.recent_sessions.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSectionId(
                                isExpanded ? null : sec.section_id
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF]"
                          >
                            <span>
                              الجلسات ({sec.recent_sessions.length})
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {isExpanded && sec.recent_sessions.length > 0 && (
                        <div className="space-y-1.5">
                          {sec.recent_sessions.map((item) => {
                            const st =
                              SESSION_STATUS_AR[item.status] ??
                              SESSION_STATUS_AR.absent;
                            return (
                              <div
                                key={item.session_id}
                                className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#F8FAFC] dark:bg-[#0B1120] text-[11px]"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold truncate">
                                    {item.title}
                                  </p>
                                  <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                                    {item.session_date}
                                    {item.receipt_code
                                      ? ` • إيصال ${item.receipt_code}`
                                      : ""}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}
                                >
                                  {st.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )
      )}

      {/* سجل طلبات الأعذار المقدّمة من الطالب */}
      {data?.linked && excuses.length > 0 && (
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B]" />
            <h2 className="text-sm font-bold">
              حالة طلبات الأعذار المقدّمة للدكاترة ({excuses.length})
            </h2>
          </div>

          <div className="space-y-2.5">
            {excuses.map((ex) => (
              <div
                key={ex.id}
                className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] space-y-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold">{ex.course_name}</span>
                    <span className="text-[#475569] dark:text-[#94A3B8] ms-2">
                      ({ex.lecture_date}
                      {ex.session_title ? ` — ${ex.session_title}` : ""})
                    </span>
                  </div>
                  {ex.status === "pending" ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-[#B45309] dark:text-[#F59E0B] text-[10px] font-bold">
                      <Clock className="w-3 h-3" /> قيد المراجعة
                    </span>
                  ) : ex.status === "approved" ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> مقبول — مستأذن
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                      <XCircle className="w-3 h-3" /> مرفوض
                    </span>
                  )}
                </div>

                <p className="text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                  {ex.reason_text}
                </p>

                {ex.review_note && (
                  <p className="text-[11px] text-[#1E40AF] dark:text-[#60A5FA] font-semibold">
                    رد الدكتور: {ex.review_note}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* نافذة تقديم عذر للدكتور */}
      {excuseSection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => !submittingExcuse && setExcuseSection(null)}
        >
          <form
            onSubmit={handleExcuseSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">تقديم عذر غياب لأستاذ المادة</h3>
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  {excuseSection.course_name} ({excuseSection.target_group})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExcuseSection(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {excuseModalError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs">
                {excuseModalError}
              </div>
            )}

            {excuseSection.recent_sessions.length > 0 && (
              <div>
                <label className="block text-xs font-semibold mb-1">
                  اختر المحاضرة (اختياري)
                </label>
                <select
                  value={excuseSessionId}
                  onChange={(e) => {
                    const sid = e.target.value;
                    setExcuseSessionId(sid);
                    const found = excuseSection.recent_sessions.find(
                      (s) => s.session_id === sid
                    );
                    if (found) setExcuseDate(found.session_date);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
                >
                  <option value="">— اختيار بالتاريخ فقط —</option>
                  {excuseSection.recent_sessions.map((s) => (
                    <option key={s.session_id} value={s.session_id}>
                      {s.session_date} — {s.title} (
                      {SESSION_STATUS_AR[s.status]?.label ?? s.status})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">
                تاريخ المحاضرة
              </label>
              <input
                type="date"
                required
                dir="ltr"
                value={excuseDate}
                onChange={(e) => setExcuseDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                سبب الغياب / الاستئذان (إلزامي)
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={excuseReason}
                onChange={(e) => setExcuseReason(e.target.value)}
                placeholder="اشرح سبب الغياب أو الاستئذان بوضوح لأستاذ المادة..."
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                رابط مرفق إثبات (تقرير طبي / عذر رسمي — اختياري)
              </label>
              <input
                type="url"
                dir="ltr"
                value={excuseAttachment}
                onChange={(e) => setExcuseAttachment(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setExcuseSection(null)}
                className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submittingExcuse}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold disabled:opacity-60"
              >
                {submittingExcuse ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>إرسال العذر للدكتور</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* نافذة تسجيل الحضور (QR كاميرا + الرمز الرقمي 6 أرقام) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => !submitting && setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#1E40AF] dark:text-[#3B82F6]" />
                <h3 className="text-sm font-bold">تسجيل الحضور الإلكتروني</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {successReceipt ? (
              <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
                <h4 className="text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                  {successReceipt.message}
                </h4>
                <div className="p-3 rounded-xl bg-white dark:bg-[#0B1120] border border-emerald-500/20 text-xs space-y-1">
                  {successReceipt.courseName && (
                    <p className="font-bold">{successReceipt.courseName}</p>
                  )}
                  <p className="text-[#475569] dark:text-[#94A3B8]">
                    {successReceipt.sessionTitle}
                  </p>
                  <p className="pt-1 text-[11px]">
                    رقم الإيصال الموثّق:{" "}
                    <code
                      dir="ltr"
                      className="font-mono font-bold text-[#1E40AF] dark:text-[#60A5FA]"
                    >
                      {successReceipt.receiptCode}
                    </code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  تم
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
                  <button
                    type="button"
                    onClick={() => {
                      setCheckInTab("qr");
                      setModalError(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                      checkInTab === "qr"
                        ? "bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] border border-[#E2E8F0] dark:border-[#1E293B]"
                        : "text-[#475569] dark:text-[#94A3B8]"
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>مسح QR بالكاميرا</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckInTab("code");
                      setModalError(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                      checkInTab === "code"
                        ? "bg-white dark:bg-[#131C31] text-[#D97706] dark:text-[#F59E0B] border border-[#E2E8F0] dark:border-[#1E293B]"
                        : "text-[#475569] dark:text-[#94A3B8]"
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>الرمز الرقمي (6 أرقام)</span>
                  </button>
                </div>

                {modalError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2 leading-relaxed">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
                  </div>
                )}

                {submitting ? (
                  <div className="py-10 text-center space-y-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                    <ShieldCheck className="w-8 h-8 mx-auto animate-pulse text-[#1E40AF] dark:text-[#3B82F6]" />
                    <p className="font-bold">جارٍ التحقق من التوقيع وبصمة الجهاز...</p>
                  </div>
                ) : checkInTab === "qr" ? (
                  <QrCameraScanner
                    active={modalOpen && checkInTab === "qr" && !submitting}
                    onScan={handleQrDecoded}
                    onSwitchToCode={() => setCheckInTab("code")}
                  />
                ) : (
                  <form onSubmit={handleCodeSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                        أدخل الرمز الرقمي المعروض على الشاشة (6 أرقام)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        maxLength={8}
                        dir="ltr"
                        value={shortCode}
                        onChange={(e) => setShortCode(e.target.value)}
                        placeholder="123456"
                        className="w-full px-4 py-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-2xl font-mono font-bold tracking-[0.35em] text-center outline-none focus:border-[#D97706] dark:focus:border-[#F59E0B]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-xs font-bold"
                    >
                      تأكيد وتسجيل الحضور
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
