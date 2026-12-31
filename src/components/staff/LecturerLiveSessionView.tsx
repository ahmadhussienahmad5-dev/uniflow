"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Maximize2,
  Minimize2,
  PowerOff,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { staffFetch } from "@/lib/staff-api-client";
import { normalizeArabicSearch } from "@/lib/attendance-schedule";

export interface LiveSessionResponse {
  session: {
    id: string;
    section_id: string;
    title: string;
    session_date: string;
    status: "open" | "closed";
    is_open: boolean;
    duration_minutes: number;
    opened_at: string;
    expires_at: string | null;
    closed_at: string | null;
    course_code: string;
    course_name: string;
    section_type: string;
    target_group: string;
    room: string;
  };
  qr: {
    qrPayload: string;
    shortCode: string;
    slot: number;
    windowSeconds: number;
    remainingMs: number;
    serverTimeIso: string;
  } | null;
  stats: {
    totalEnrolled: number;
    presentCount: number;
    lateCount: number;
    excusedCount: number;
    absentCount: number;
  };
  roster: Array<{
    academic_id: string;
    full_name: string;
    theory_group: string;
    practical_group: string;
    status: "present" | "late" | "excused" | "absent";
    method: string | null;
    receipt_code: string | null;
    manual_reason: string | null;
    checked_in_at: string | null;
  }>;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  present: {
    label: "حاضر",
    cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  late: {
    label: "متأخر",
    cls: "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] border-[#D97706]/30",
  },
  excused: {
    label: "مستأذن",
    cls: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.15)] dark:text-[#60A5FA] border-[#3B82F6]/30",
  },
  absent: {
    label: "غائب",
    cls: "bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/25",
  },
};

const METHOD_AR: Record<string, string> = {
  qr: "QR",
  code: "رمز",
  manual: "يدوي",
};

interface LecturerLiveSessionViewProps {
  sessionId: string;
  onBack: () => void;
}

export function LecturerLiveSessionView({
  sessionId,
  onBack,
}: LecturerLiveSessionViewProps) {
  const [liveData, setLiveData] = useState<LiveSessionResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [secondsLeft, setSecondsLeft] = useState<number>(15);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [projectorMode, setProjectorMode] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Manual attendance modal
  const [manualStudent, setManualStudent] = useState<{
    academic_id: string;
    full_name: string;
    status: "present" | "late" | "excused" | "absent";
  } | null>(null);
  const [manualStatus, setManualStatus] = useState<
    "present" | "late" | "excused" | "absent"
  >("present");
  const [manualReason, setManualReason] = useState("");
  const [savingManual, setSavingManual] = useState(false);
  const [closingSession, setClosingSession] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const slotEndsAtRef = useRef<number>(0);
  const fetchingRef = useRef(false);

  const notify = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4500);
  };

  const fetchLiveState = useCallback(async () => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const res = await staffFetch<LiveSessionResponse>(
        `/api/staff/lecturer/sessions/${encodeURIComponent(sessionId)}/live`
      );
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? "تعذر تحميل بيانات جلسة التحضير.");
        setLoading(false);
        return;
      }
      setErrorMsg(null);
      setLiveData(res.data);

      if (res.data.qr) {
        const remMs = Math.max(1000, res.data.qr.remainingMs);
        slotEndsAtRef.current = Date.now() + remMs;
        setSecondsLeft(Math.ceil(remMs / 1000));

        try {
          const url = await QRCode.toDataURL(res.data.qr.qrPayload, {
            width: 420,
            margin: 2,
            errorCorrectionLevel: "M",
            color: { dark: "#0F172A", light: "#FFFFFF" },
          });
          setQrDataUrl(url);
        } catch {
          // ignore QR render error
        }
      } else {
        setQrDataUrl("");
      }
      setLoading(false);
    } finally {
      fetchingRef.current = false;
    }
  }, [sessionId]);

  // Initial fetch + 4-second live polling
  useEffect(() => {
    let active = true;
    void fetchLiveState();

    const pollInterval = window.setInterval(() => {
      if (active) {
        void fetchLiveState();
      }
    }, 4000);

    return () => {
      active = false;
      window.clearInterval(pollInterval);
    };
  }, [fetchLiveState]);

  // Smooth 1-second QR countdown; immediately rotates QR when slot hits 0
  useEffect(() => {
    if (!liveData?.session.is_open) return;

    const timer = window.setInterval(() => {
      if (!slotEndsAtRef.current) return;
      const diffMs = slotEndsAtRef.current - Date.now();
      if (diffMs <= 300) {
        setSecondsLeft(0);
        void fetchLiveState();
      } else {
        setSecondsLeft(Math.ceil(diffMs / 1000));
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [fetchLiveState, liveData?.session.is_open]);

  // Escape key exits Projector Fullscreen
  useEffect(() => {
    if (!projectorMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProjectorMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [projectorMode]);

  const handleCloseSession = async () => {
    setClosingSession(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        `/api/staff/lecturer/sessions/${encodeURIComponent(sessionId)}/close`,
        { method: "PATCH" }
      );
      if (!res.ok) {
        notify("error", res.error ?? "تعذر إغلاق الجلسة.");
        return;
      }
      setProjectorMode(false);
      notify("success", res.data?.message ?? "تم إغلاق جلسة التحضير.");
      await fetchLiveState();
    } finally {
      setClosingSession(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualStudent) return;
    if (manualReason.trim().length < 3) {
      notify("error", "يرجى كتابة سبب واضح للتحضير اليدوي (3 أحرف على الأقل).");
      return;
    }

    setSavingManual(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        `/api/staff/lecturer/sessions/${encodeURIComponent(sessionId)}/manual`,
        {
          method: "POST",
          body: {
            academicId: manualStudent.academic_id,
            status: manualStatus,
            reason: manualReason.trim(),
          },
        }
      );
      if (!res.ok) {
        notify("error", res.error ?? "تعذر حفظ التحضير اليدوي.");
        return;
      }
      setManualStudent(null);
      setManualReason("");
      notify("success", res.data?.message ?? "تم تسجيل التحضير اليدوي.");
      await fetchLiveState();
    } finally {
      setSavingManual(false);
    }
  };

  const handleExportSessionExcel = async () => {
    setExporting(true);
    try {
      const supabase = createClient();
      const headers: Record<string, string> = {};
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) {
          headers.Authorization = `Bearer ${data.session.access_token}`;
        }
      }
      const res = await fetch(
        resolveApiEndpoint(
          `/api/staff/lecturer/export?sessionId=${encodeURIComponent(sessionId)}`
        ),
        { headers, credentials: "include" }
      );
      if (!res.ok) {
        notify("error", "تعذر تصدير ملف الإكسل لهذه الجلسة.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `attendance-${liveData?.session.course_code ?? "session"}-${liveData?.session.session_date ?? "today"}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      notify("success", "تم تنزيل كشف حضور الجلسة بصيغة Excel بنجاح.");
    } catch {
      notify("error", "تعذر تحميل الملف. تحقق من اتصال الإنترنت.");
    } finally {
      setExporting(false);
    }
  };

  const filteredRoster = useMemo(() => {
    const list = liveData?.roster ?? [];
    const qNorm = normalizeArabicSearch(search);
    return list.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (qNorm) {
        return (
          normalizeArabicSearch(row.academic_id).includes(qNorm) ||
          normalizeArabicSearch(row.full_name).includes(qNorm)
        );
      }
      return true;
    });
  }, [liveData?.roster, search, statusFilter]);

  const handleQuickMark = async (
    row: { academic_id: string; full_name: string },
    status: "present" | "late" | "excused" | "absent"
  ) => {
    const defaultReasons: Record<typeof status, string> = {
      present: "تحضير يدوي سريع بواسطة أستاذ المادة داخل القاعة",
      late: "تسجيل تأخر يدوي بواسطة أستاذ المادة",
      excused: "استئذان مقبول (مستأذن) بواسطة أستاذ المادة",
      absent: "تسجيل غياب يدوي بواسطة أستاذ المادة",
    };
    setSavingManual(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        `/api/staff/lecturer/sessions/${encodeURIComponent(sessionId)}/manual`,
        {
          method: "POST",
          body: {
            academicId: row.academic_id,
            status,
            reason: defaultReasons[status],
          },
        }
      );
      if (!res.ok) {
        notify("error", res.error ?? "تعذر حفظ التحضير اليدوي.");
        return;
      }
      notify(
        "success",
        `تم تحديث حالة ${row.full_name} إلى «${STATUS_BADGE[status]?.label ?? status}».`
      );
      await fetchLiveState();
    } finally {
      setSavingManual(false);
    }
  };

  if (loading && !liveData) {
    return (
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-10 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
        جارٍ تحميل جلسة التحضير الحيّة ورمز QR...
      </div>
    );
  }

  if (!liveData) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة لقائمة الشعب</span>
        </button>
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs">
          {errorMsg ?? "تعذر تحميل الجلسة."}
        </div>
      </div>
    );
  }

  const { session, qr, stats } = liveData;
  const formattedShortCode = qr
    ? `${qr.shortCode.slice(0, 3)} ${qr.shortCode.slice(3)}`
    : "—";
  const progressPct = Math.max(0, Math.min(100, (secondsLeft / 15) * 100));

  return (
    <div className="space-y-5">
      {/* شريط علوي للجلسة */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs font-bold hover:border-[#1E40AF]"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة للشعب</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {session.is_open && (
            <button
              type="button"
              onClick={() => setProjectorMode(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-xs font-bold"
            >
              <Maximize2 className="w-4 h-4" />
              <span>وضع العرض الكامل (Projector)</span>
            </button>
          )}

          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportSessionExcel()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border border-[#D97706]/30 text-[#92400E] dark:text-[#F59E0B] text-xs font-bold disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? "جارٍ التصدير..." : "تصدير Excel"}</span>
          </button>

          {session.is_open && (
            <button
              type="button"
              disabled={closingSession}
              onClick={() => void handleCloseSession()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
            >
              <PowerOff className="w-4 h-4" />
              <span>{closingSession ? "جارٍ الإغلاق..." : "إغلاق الجلسة"}</span>
            </button>
          )}
        </div>
      </div>

      {toast && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            toast.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* بطاقة QR الديناميكي + ملخص الجلسة */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 flex flex-col items-center text-center space-y-4">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {session.course_name} ({session.target_group || "الكل"})
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                session.is_open
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-slate-500/15 text-slate-600 dark:text-slate-300"
              }`}
            >
              {session.is_open ? "جلسة مفتوحة الآن" : "جلسة مغلقة"}
            </span>
          </div>

          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            {session.title} • {session.session_date}
            {session.expires_at && session.is_open
              ? ` • تنتهي ${new Date(session.expires_at).toLocaleTimeString("ar-YE", { timeStyle: "short" })}`
              : ""}
          </p>

          {session.is_open && qr ? (
            <>
              <div className="p-3.5 rounded-2xl bg-white border-2 border-[#1E40AF]/20 shadow-sm">
                {qrDataUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrDataUrl}
                    alt="Dynamic Attendance QR Code"
                    className="w-56 h-56 sm:w-64 sm:h-64"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center">
                    <QrCode className="w-12 h-12 animate-pulse text-[#1E40AF]" />
                  </div>
                )}
              </div>

              {/* عداد التجدد كل 15 ثانية */}
              <div className="w-full space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1 text-[#475569] dark:text-[#94A3B8]">
                    <Clock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                    <span>يتجدد الرمز تلقائياً كل 15 ثانية</span>
                  </span>
                  <span className="font-mono font-bold text-[#1E40AF] dark:text-[#3B82F6]">
                    {secondsLeft}s
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      secondsLeft <= 4
                        ? "bg-[#D97706] dark:bg-[#F59E0B]"
                        : "bg-[#1E40AF] dark:bg-[#3B82F6]"
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* الرمز الرقمي البديل */}
              <div className="w-full p-3.5 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] border border-[#D97706]/30">
                <p className="text-[11px] font-semibold text-[#92400E] dark:text-[#F59E0B]">
                  الرمز الرقمي البديل (لحالات تعطل الكاميرا)
                </p>
                <p
                  dir="ltr"
                  className="text-3xl font-mono font-extrabold tracking-[0.3em] text-[#92400E] dark:text-[#F59E0B] mt-1"
                >
                  {formattedShortCode}
                </p>
              </div>
            </>
          ) : (
            <div className="py-10 space-y-2 text-[#475569] dark:text-[#94A3B8]">
              <ShieldCheck className="w-10 h-10 mx-auto text-slate-400" />
              <p className="text-sm font-bold">هذه الجلسة مغلقة حالياً</p>
              <p className="text-xs">
                يمكنك الاستمرار في مراجعة الكشف، التعديل اليدوي مع السبب، أو تصدير
                ملف Excel.
              </p>
            </div>
          )}
        </div>

        {/* كشف الحضور الحي Live Roster */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
              <h3 className="text-sm font-bold">
                كشف الحضور الحي ({stats.presentCount + stats.lateCount} /{" "}
                {stats.totalEnrolled})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => void fetchLiveState()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث فوري</span>
            </button>
          </div>

          {/* شارات الإحصائيات */}
          <div className="grid grid-cols-4 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                حاضر
              </p>
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                {stats.presentCount}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] border border-[#D97706]/25">
              <p className="text-[10px] text-[#92400E] dark:text-[#F59E0B]">
                متأخر
              </p>
              <p className="text-lg font-bold text-[#92400E] dark:text-[#F59E0B]">
                {stats.lateCount}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border border-[#3B82F6]/25">
              <p className="text-[10px] text-[#1E40AF] dark:text-[#60A5FA]">
                مستأذن
              </p>
              <p className="text-lg font-bold text-[#1E40AF] dark:text-[#60A5FA]">
                {stats.excusedCount}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
              <p className="text-[10px] text-rose-600 dark:text-rose-300">
                غائب
              </p>
              <p className="text-lg font-bold text-rose-600 dark:text-rose-300">
                {stats.absentCount}
              </p>
            </div>
          </div>

          {/* بحث وفلتر */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="sm:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-[#475569] dark:text-[#94A3B8] absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث فوري باسم الطالب (عربي) أو الرقم الأكاديمي..."
                className="w-full ps-8 pe-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
            >
              <option value="all">الكل ({stats.totalEnrolled})</option>
              <option value="present">حاضر ({stats.presentCount})</option>
              <option value="late">متأخر ({stats.lateCount})</option>
              <option value="excused">مستأذن ({stats.excusedCount})</option>
              <option value="absent">غائب ({stats.absentCount})</option>
            </select>
          </div>

          <div className="max-h-[430px] overflow-y-auto overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
            <table className="w-full text-xs text-right">
              <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] sticky top-0">
                <tr>
                  <th className="p-2.5">الطالب</th>
                  <th className="p-2.5">الحالة</th>
                  <th className="p-2.5">الطريقة / الوقت</th>
                  <th className="p-2.5">يدوي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {filteredRoster.map((row) => {
                  const badge = STATUS_BADGE[row.status] ?? STATUS_BADGE.absent;
                  return (
                    <tr key={row.academic_id}>
                      <td className="p-2.5">
                        <p className="font-semibold">{row.full_name}</p>
                        <p
                          dir="ltr"
                          className="text-[10px] font-mono text-[#475569] dark:text-[#94A3B8] text-right"
                        >
                          {row.academic_id}
                        </p>
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="p-2.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                        {row.method ? (
                          <span>
                            {METHOD_AR[row.method] ?? row.method}
                            {row.checked_in_at
                              ? ` • ${new Date(row.checked_in_at).toLocaleTimeString("ar-YE", { timeStyle: "short" })}`
                              : ""}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {row.status !== "present" && (
                            <button
                              type="button"
                              disabled={savingManual}
                              onClick={() =>
                                void handleQuickMark(row, "present")
                              }
                              className="px-2 py-1 rounded-lg bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold"
                              title="تحضير حاضر بضغطة واحدة"
                            >
                              حاضر
                            </button>
                          )}
                          {row.status !== "excused" && (
                            <button
                              type="button"
                              disabled={savingManual}
                              onClick={() =>
                                void handleQuickMark(row, "excused")
                              }
                              className="px-2 py-1 rounded-lg bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.16)] text-[#1E40AF] dark:text-[#60A5FA] hover:opacity-90 text-[10px] font-bold"
                              title="تحويل إلى مستأذن بضغطة واحدة"
                            >
                              مستأذن
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setManualStudent({
                                academic_id: row.academic_id,
                                full_name: row.full_name,
                                status: row.status,
                              });
                              setManualStatus(
                                row.status === "absent" ? "present" : row.status
                              );
                              setManualReason(row.manual_reason ?? "");
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF] text-[10px] font-semibold"
                            title="تعديل الحالة مع كتابة سبب مخصص"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>سبب</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* وضع العرض الكامل للبروجكتر (Projector Fullscreen Mode) */}
      {projectorMode && session.is_open && qr && (
        <div className="fixed inset-0 z-50 bg-[#0B1120] text-[#F8FAFC] flex flex-col justify-between p-6 sm:p-10">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#60A5FA]">
                UniFlow • تسجيل الحضور الإلكتروني المباشر
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold mt-1">
                {session.course_name} — {session.title}
              </h2>
              <p className="text-sm text-[#94A3B8] mt-1">
                الشعبة: {session.target_group || "الكل"} • الحضور حتى الآن:{" "}
                <strong className="text-emerald-400">
                  {stats.presentCount + stats.lateCount} / {stats.totalEnrolled}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setProjectorMode(false)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold"
            >
              <Minimize2 className="w-4 h-4" />
              <span>إنهاء العرض الكامل</span>
            </button>
          </div>

          <div className="flex-1 flex flex-col lg:flex-row items-center justify-center gap-10 my-6">
            <div className="p-5 rounded-3xl bg-white shadow-2xl">
              {qrDataUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={qrDataUrl}
                  alt="Projector Attendance QR"
                  className="w-72 h-72 sm:w-96 sm:h-96"
                />
              )}
            </div>

            <div className="text-center lg:text-right space-y-6 max-w-md">
              <div className="p-6 rounded-3xl bg-[#131C31] border border-[#F59E0B]/40">
                <p className="text-sm font-semibold text-[#F59E0B]">
                  الرمز الرقمي المتجدد (بديل الكاميرا)
                </p>
                <p
                  dir="ltr"
                  className="text-6xl sm:text-7xl font-mono font-black tracking-[0.25em] text-white mt-3"
                >
                  {formattedShortCode}
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-base font-bold">
                  <span className="text-[#94A3B8]">تجدد الرمز خلال</span>
                  <span className="font-mono text-[#60A5FA] text-2xl">
                    {secondsLeft} ثانية
                  </span>
                </div>
                <div className="w-full h-3.5 rounded-full bg-[#1E293B] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      secondsLeft <= 4 ? "bg-[#F59E0B]" : "bg-[#3B82F6]"
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-[#94A3B8]">
            افتح تطبيق UniFlow ← الحضور والغياب ← «تسجيل الحضور الآن» وامسح الرمز
            أو أدخل الأرقام الستة أعلاه
          </p>
        </div>
      )}

      {/* نافذة التحضير اليدوي الإلزامي بالسبب */}
      {manualStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setManualStudent(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">التحضير اليدوي الموثّق</h3>
              <button
                type="button"
                onClick={() => setManualStudent(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] text-xs">
              <p className="font-bold">{manualStudent.full_name}</p>
              <p className="font-mono text-[#475569] dark:text-[#94A3B8]">
                {manualStudent.academic_id}
              </p>
            </div>

            <form onSubmit={handleSaveManual} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  حالة الحضور
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["present", "حاضر"],
                      ["late", "متأخر"],
                      ["excused", "مستأذن"],
                      ["absent", "غائب"],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setManualStatus(val)}
                      className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                        manualStatus === val
                          ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.15)] text-[#1E40AF] dark:text-[#3B82F6]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                  سبب التحضير اليدوي (إلزامي — يُحفظ في audit_logs)
                </label>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder="مثال: عطل في كاميرا هاتف الطالب / تأخر بعذر مقبول / عذر طبي..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setManualStudent(null)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingManual}
                  className="px-4 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingManual ? "جارٍ الحفظ..." : "حفظ وتوثيق"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
