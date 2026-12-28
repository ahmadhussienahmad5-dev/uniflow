"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FlaskConical,
  History,
  MapPin,
  Megaphone,
  Play,
  QrCode,
  RefreshCw,
  Search,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  StaffPortalShell,
  type StaffContextInfo,
} from "@/components/StaffPortalShell";
import { LecturerLiveSessionView } from "@/components/staff/LecturerLiveSessionView";
import { LecturerExcusesPanel } from "@/components/staff/LecturerExcusesPanel";
import { StaffAnnouncementsManager } from "@/components/staff/StaffAnnouncementsManager";
import { staffFetch } from "@/lib/staff-api-client";
import { createClient } from "@/lib/supabase/client";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import {
  DAY_NAMES_AR,
  normalizeArabicSearch,
  type SectionWindowStatus,
} from "@/lib/attendance-schedule";

interface LecturerSectionItem {
  id: string;
  course_id: string;
  term_id: string;
  course_code: string;
  course_name: string;
  level: string;
  section_type: string;
  target_group: string;
  lecturer_user_id: string | null;
  lecturer_name: string;
  instructor_name: string;
  room: string;
  room_name: string;
  day_of_week: number | null;
  start_time: string | null;
  end_time: string | null;
  auto_open_enabled: boolean;
  auto_close_minutes: 60 | 90;
  window_status: SectionWindowStatus;
  enrolled_count: number;
  active_session: {
    id: string;
    title: string;
    opened_at: string;
    expires_at: string | null;
    duration_minutes: number;
    is_auto_opened?: boolean;
    is_override_session?: boolean;
  } | null;
}

interface PastSessionItem {
  id: string;
  title: string;
  session_date: string;
  status: "open" | "closed";
  is_open: boolean;
  is_auto_opened?: boolean;
  is_override_session?: boolean;
  opened_at: string;
  counts: { present: number; late: number; excused: number; absent: number };
}

const SECTION_TYPE_AR: Record<string, string> = {
  theory: "نظري",
  practical: "عملي",
  tutorial: "تمارين",
  remedial: "تكميلي",
  activity: "نشاط",
};

type LecturerTab = "sections" | "excuses" | "announcements";

function LecturerDashboardContent({ info }: { info: StaffContextInfo }) {
  const [activeTab, setActiveTab] = useState<LecturerTab>("sections");
  const [pendingExcusesCount, setPendingExcusesCount] = useState<number>(0);

  const [termName, setTermName] = useState<string>("");
  const [adenClock, setAdenClock] = useState<{
    date: string;
    dayOfWeek: number;
    time: string;
  } | null>(null);
  const [sections, setSections] = useState<LecturerSectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [savingAutoId, setSavingAutoId] = useState<string | null>(null);

  // Active Live Session View (also used for editing past closed sessions)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  // Start Session Modal (normal or super_admin override)
  const [startTarget, setStartTarget] = useState<{
    section: LecturerSectionItem;
    overrideMode: boolean;
  } | null>(null);
  const [sessionTitle, setSessionTitle] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [overrideReason, setOverrideReason] = useState("");
  const [starting, setStarting] = useState(false);

  // Past Sessions Modal
  const [historySection, setHistorySection] =
    useState<LecturerSectionItem | null>(null);
  const [historySessions, setHistorySessions] = useState<PastSessionItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadSections = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [secRes, excRes] = await Promise.all([
      staffFetch<{
        term: { id: string; name: string } | null;
        adenNow?: { date: string; dayOfWeek: number; time: string };
        sections: LecturerSectionItem[];
      }>("/api/staff/lecturer/sections"),
      staffFetch<{ pendingCount: number }>(
        "/api/staff/lecturer/excuses?status=pending"
      ),
    ]);

    if (!secRes.ok || !secRes.data) {
      setErrorMsg(secRes.error ?? "تعذر تحميل الشعب الدراسية.");
      setLoading(false);
      return;
    }
    setTermName(secRes.data.term?.name ?? "");
    setAdenClock(secRes.data.adenNow ?? null);
    setSections(secRes.data.sections ?? []);
    if (excRes.ok && excRes.data) {
      setPendingExcusesCount(excRes.data.pendingCount ?? 0);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      staffFetch<{
        term: { id: string; name: string } | null;
        adenNow?: { date: string; dayOfWeek: number; time: string };
        sections: LecturerSectionItem[];
      }>("/api/staff/lecturer/sections"),
      staffFetch<{ pendingCount: number }>(
        "/api/staff/lecturer/excuses?status=pending"
      ),
    ]).then(([secRes, excRes]) => {
      if (!active) return;
      if (!secRes.ok || !secRes.data) {
        setErrorMsg(secRes.error ?? "تعذر تحميل الشعب الدراسية.");
        setLoading(false);
        return;
      }
      setTermName(secRes.data.term?.name ?? "");
      setAdenClock(secRes.data.adenNow ?? null);
      setSections(secRes.data.sections ?? []);
      if (excRes.ok && excRes.data) {
        setPendingExcusesCount(excRes.data.pendingCount ?? 0);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const courseOptions = useMemo(
    () =>
      Array.from(
        new Set(sections.map((s) => s.course_name).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, "ar")),
    [sections]
  );

  const groupOptions = useMemo(
    () =>
      Array.from(
        new Set(sections.map((s) => s.target_group || "الكل"))
      ).sort(),
    [sections]
  );

  const filteredSections = useMemo(() => {
    const q = normalizeArabicSearch(search);
    return sections.filter((s) => {
      if (courseFilter !== "all" && s.course_name !== courseFilter) return false;
      if (groupFilter !== "all" && (s.target_group || "الكل") !== groupFilter)
        return false;
      if (q) {
        return (
          normalizeArabicSearch(s.course_name).includes(q) ||
          normalizeArabicSearch(s.course_code).includes(q) ||
          normalizeArabicSearch(s.target_group).includes(q) ||
          normalizeArabicSearch(s.instructor_name || s.lecturer_name).includes(q) ||
          normalizeArabicSearch(s.room_name || s.room).includes(q)
        );
      }
      return true;
    });
  }, [sections, courseFilter, groupFilter, search]);

  const handleUpdateAutoSettings = async (
    sec: LecturerSectionItem,
    nextEnabled: boolean,
    nextCloseMinutes: 60 | 90
  ) => {
    setSavingAutoId(sec.id);
    setErrorMsg(null);
    setToastMsg(null);
    try {
      const res = await staffFetch<{ ok: boolean; message?: string }>(
        "/api/staff/lecturer/sections",
        {
          method: "PATCH",
          body: {
            sectionId: sec.id,
            autoOpenEnabled: nextEnabled,
            autoCloseMinutes: nextCloseMinutes,
          },
        }
      );
      if (!res.ok) {
        setErrorMsg(res.error ?? "تعذر حفظ إعدادات الفتح التلقائي.");
        return;
      }
      setSections((prev) =>
        prev.map((item) =>
          item.id === sec.id
            ? {
                ...item,
                auto_open_enabled: nextEnabled,
                auto_close_minutes: nextCloseMinutes,
              }
            : item
        )
      );
      setToastMsg(
        `تم تحديث إعدادات الفتح التلقائي لشعبة ${sec.course_name} (${nextCloseMinutes} دقيقة).`
      );
    } finally {
      setSavingAutoId(null);
    }
  };

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startTarget) return;
    setStarting(true);
    setErrorMsg(null);
    try {
      const res = await staffFetch<{
        ok: boolean;
        session: { id: string };
      }>("/api/staff/lecturer/sessions", {
        method: "POST",
        body: {
          sectionId: startTarget.section.id,
          title:
            sessionTitle.trim() ||
            `محاضرة ${adenClock?.date ?? new Date().toISOString().slice(0, 10)}`,
          durationMinutes,
          overrideMode: startTarget.overrideMode,
          overrideReason: startTarget.overrideMode ? overrideReason.trim() : "",
        },
      });
      if (!res.ok || !res.data?.session?.id) {
        setErrorMsg(res.error ?? "تعذر بدء جلسة التحضير.");
        return;
      }
      setStartTarget(null);
      setSessionTitle("");
      setOverrideReason("");
      setActiveSessionId(res.data.session.id);
    } finally {
      setStarting(false);
    }
  };

  const openSectionHistory = async (sec: LecturerSectionItem) => {
    setHistorySection(sec);
    setHistorySessions([]);
    setLoadingHistory(true);
    const res = await staffFetch<{ sessions: PastSessionItem[] }>(
      `/api/staff/lecturer/sessions?sectionId=${encodeURIComponent(sec.id)}`
    );
    if (res.ok && res.data) {
      setHistorySessions(res.data.sessions ?? []);
    }
    setLoadingHistory(false);
  };

  const handleExportSectionReport = async (sec: LecturerSectionItem) => {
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
          `/api/staff/lecturer/export?sectionId=${encodeURIComponent(sec.id)}`
        ),
        { headers, credentials: "include" }
      );
      if (!res.ok) {
        setErrorMsg("تعذر تصدير تقرير الشعبة.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `attendance-full-${sec.course_code}-${sec.target_group || "all"}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم لتصدير الملف.");
    }
  };

  if (activeSessionId) {
    return (
      <LecturerLiveSessionView
        sessionId={activeSessionId}
        onBack={() => {
          setActiveSessionId(null);
          void loadSections();
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* تبويبات لوحة عضو هيئة التدريس */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]">
          <button
            type="button"
            onClick={() => setActiveTab("sections")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === "sections"
                ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                : "text-[#475569] dark:text-[#94A3B8]"
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span>الشعب وجلسات التحضير ({sections.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("excuses")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === "excuses"
                ? "bg-[#D97706] dark:bg-[#F59E0B] text-white dark:text-[#0B1120]"
                : "text-[#475569] dark:text-[#94A3B8]"
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>طلبات الأعذار</span>
            {pendingExcusesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                {pendingExcusesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("announcements")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === "announcements"
                ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                : "text-[#475569] dark:text-[#94A3B8]"
            }`}
          >
            <Megaphone className="w-4 h-4" />
            <span>أخبار الاختبارات والإعلانات</span>
          </button>
        </div>

        {adenClock && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8]">
            <Clock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>
              توقيت صنعاء: {DAY_NAMES_AR[adenClock.dayOfWeek]} {adenClock.time}
            </span>
          </div>
        )}
      </div>

      {activeTab === "excuses" && (
        <LecturerExcusesPanel onPendingCountChange={setPendingExcusesCount} />
      )}

      {activeTab === "announcements" && (
        <StaffAnnouncementsManager role={info.role} />
      )}

      {activeTab === "sections" && (
        <>
          {/* شريط الفصل النشط والفلاتر */}
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <CalendarClock className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
                <span>
                  الفصل النشط: <strong>{termName || "غير محدد"}</strong> • الشعب
                  المعروضة: <strong>{filteredSections.length}</strong>
                  {info.role === "super_admin" && (
                    <span className="ms-2 px-2 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] text-[10px] font-bold">
                      عرض شامل لجدول م1 (Super Admin)
                    </span>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void loadSections()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                />
                <span>تحديث ومزامنة الجدول</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="بحث بالمقرر، الأستاذ، القاعة أو المجموعة..."
                  className="w-full ps-9 pe-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
                />
              </div>
              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="md:col-span-4 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
              >
                <option value="all">جميع المقررات ({courseOptions.length})</option>
                {courseOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="md:col-span-3 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
              >
                <option value="all">جميع المجموعات</option>
                {groupOptions.map((g) => (
                  <option key={g} value={g}>
                    مجموعة {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2 leading-relaxed break-words">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {toastMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}

          {/* شبكة الشعب الدراسية */}
          {loading ? (
            <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-10 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
              جارٍ تحميل الشعب ومزامنة جلسات الجدول الزمني...
            </div>
          ) : filteredSections.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-10 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
              لا توجد شعب مطابقة حالياً. تواصل مع المشرف الأعلى لإسناد شعب الفصل النشط لحسابك.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSections.map((sec) => {
                const win = sec.window_status;
                const isSavingAuto = savingAutoId === sec.id;
                return (
                  <div
                    key={sec.id}
                    className={`rounded-2xl border bg-white dark:bg-[#131C31] p-4 flex flex-col justify-between gap-4 ${
                      sec.active_session
                        ? "border-emerald-500/45"
                        : win.isWithinLectureWindow
                          ? "border-[#1E40AF]/45 dark:border-[#3B82F6]/45"
                          : "border-[#E2E8F0] dark:border-[#1E293B]"
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            dir="ltr"
                            className="text-[10px] font-mono font-bold text-[#1E40AF] dark:text-[#3B82F6]"
                          >
                            {sec.course_code}
                          </span>
                          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-snug">
                            {sec.course_name}
                          </h3>
                        </div>

                        {sec.active_session ? (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold animate-pulse">
                            <QrCode className="w-3 h-3" />
                            {sec.active_session.is_auto_opened
                              ? "مفتوحة تلقائياً"
                              : "مفتوحة"}
                          </span>
                        ) : win.isWithinLectureWindow ? (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.16)] text-[#1E40AF] dark:text-[#60A5FA] text-[10px] font-bold">
                            وقت المحاضرة الآن
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                        <span className="px-2 py-0.5 rounded-md bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                          {SECTION_TYPE_AR[sec.section_type] ?? sec.section_type}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]">
                          {sec.target_group || "الكل"}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
                          <Users className="w-3 h-3" />
                          {sec.enrolled_count} طالب
                        </span>
                      </div>

                      {/* موعد المحاضرة والقاعة والأستاذ */}
                      <div className="p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] space-y-1 text-[11px]">
                        {win.dayNameAr && win.timeRangeAr && (
                          <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                            <CalendarClock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#60A5FA] shrink-0" />
                            <span>
                              {win.dayNameAr} • {win.timeRangeAr}
                            </span>
                          </p>
                        )}
                        {(sec.instructor_name || sec.room_name) && (
                          <p className="text-[#475569] dark:text-[#94A3B8] flex items-center gap-1.5 truncate">
                            <MapPin className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F59E0B] shrink-0" />
                            <span className="truncate">
                              {sec.instructor_name}
                              {sec.instructor_name && sec.room_name ? " • " : ""}
                              {sec.room_name}
                            </span>
                          </p>
                        )}
                      </div>

                      {/* إعدادات الفتح والإغلاق التلقائي (60 أو 90 دقيقة) */}
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[11px]">
                        <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isSavingAuto}
                            checked={sec.auto_open_enabled}
                            onChange={(e) =>
                              void handleUpdateAutoSettings(
                                sec,
                                e.target.checked,
                                sec.auto_close_minutes
                              )
                            }
                            className="rounded accent-[#1E40AF]"
                          />
                          <Zap className="w-3 h-3 text-[#D97706] dark:text-[#F59E0B]" />
                          <span>فتح تلقائي</span>
                        </label>

                        <select
                          aria-label="مدة الإغلاق التلقائي"
                          disabled={isSavingAuto || !sec.auto_open_enabled}
                          value={sec.auto_close_minutes}
                          onChange={(e) =>
                            void handleUpdateAutoSettings(
                              sec,
                              sec.auto_open_enabled,
                              Number(e.target.value) === 90 ? 90 : 60
                            )
                          }
                          className="px-2 py-1 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[10px] font-bold disabled:opacity-50"
                        >
                          <option value={60}>إغلاق بعد 60 د</option>
                          <option value={90}>إغلاق بعد 90 د</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                      {sec.active_session ? (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveSessionId(sec.active_session!.id)
                          }
                          className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <QrCode className="w-4 h-4" />
                          <span>فتح جلسة QR الجارية</span>
                        </button>
                      ) : win.isWithinLectureWindow ? (
                        <button
                          type="button"
                          onClick={() => {
                            setStartTarget({
                              section: sec,
                              overrideMode: false,
                            });
                            setSessionTitle(
                              `محاضرة ${sec.course_name} (${adenClock?.date ?? ""})`
                            );
                            setDurationMinutes(sec.auto_close_minutes);
                          }}
                          className="w-full py-2 px-3 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>بدء جلسة تحضير الآن</span>
                        </button>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="p-2.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-dashed border-[#CBD5E1] dark:border-[#334155] text-center space-y-0.5">
                            <p className="text-[11px] font-bold text-[#1E40AF] dark:text-[#60A5FA]">
                              الموعد القادم: {win.nextLectureLabelAr}
                            </p>
                            <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                              خيار التحضير يظهر تلقائياً عند بداية المحاضرة فقط
                            </p>
                          </div>

                          {info.role === "super_admin" && (
                            <button
                              type="button"
                              onClick={() => {
                                setStartTarget({
                                  section: sec,
                                  overrideMode: true,
                                });
                                setSessionTitle(
                                  `محاضرة تعويضية / اختبار - ${sec.course_name}`
                                );
                                setDurationMinutes(sec.auto_close_minutes);
                                setOverrideReason("");
                              }}
                              className="w-full py-1.5 px-3 rounded-xl border border-[#D97706]/40 bg-[#FEF3C7]/70 dark:bg-[rgba(245,158,11,0.14)] text-[#92400E] dark:text-[#F59E0B] text-[11px] font-bold flex items-center justify-center gap-1.5 hover:opacity-90"
                            >
                              <FlaskConical className="w-3.5 h-3.5" />
                              <span>وضع الاختبار / محاضرة تعويضية</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void openSectionHistory(sec)}
                          className="py-1.5 px-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF] text-[11px] font-semibold flex items-center justify-center gap-1"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>سجل الجلسات</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportSectionReport(sec)}
                          className="py-1.5 px-2.5 rounded-xl border border-[#D97706]/30 bg-[#FEF3C7]/60 dark:bg-[rgba(245,158,11,0.12)] text-[#92400E] dark:text-[#F59E0B] text-[11px] font-semibold flex items-center justify-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>تصدير Excel</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* نافذة بدء جلسة تحضير جديدة أو وضع الاختبار للمشرف الأعلى */}
      {startTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setStartTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {startTarget.overrideMode
                  ? "فتح جلسة استثنائية (وضع الاختبار / محاضرة تعويضية)"
                  : "بدء جلسة تحضير QR ديناميكية"}
              </h3>
              <button
                type="button"
                onClick={() => setStartTarget(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] text-xs space-y-0.5">
              <p className="font-bold">{startTarget.section.course_name}</p>
              <p className="text-[#475569] dark:text-[#94A3B8]">
                {SECTION_TYPE_AR[startTarget.section.section_type] ??
                  startTarget.section.section_type}{" "}
                • مجموعة {startTarget.section.target_group || "الكل"} •{" "}
                {startTarget.section.enrolled_count} طالب
              </p>
            </div>

            <form onSubmit={handleStartSession} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                  عنوان / رقم المحاضرة
                </label>
                <input
                  type="text"
                  required
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder="مثال: المحاضرة 5 - المؤشرات والمصفوفات"
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF]"
                />
              </div>

              {startTarget.overrideMode && (
                <div>
                  <label className="block text-xs font-semibold text-[#B45309] dark:text-[#F59E0B] mb-1">
                    سبب فتح الجلسة خارج موعد الجدول (إلزامي — يُوثَّق في سجل التدقيق)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="مثال: تجربة النظام في بيئة الاختبار أو محاضرة تعويضية"
                    className="w-full px-3 py-2 rounded-xl border border-[#D97706]/40 bg-[#FEF3C7]/30 dark:bg-[#0B1120] text-xs outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  مدة الجلسة قبل الإغلاق التلقائي (بالدقائق)
                </label>
                <div className="grid grid-cols-4 gap-1.5 mb-2">
                  {[15, 30, 60, 90].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMinutes(mins)}
                      className={`py-1.5 rounded-lg border text-xs font-bold ${
                        durationMinutes === mins
                          ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.15)] text-[#1E40AF] dark:text-[#3B82F6]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                      }`}
                    >
                      {mins} د
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStartTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={starting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4" />
                  <span>{starting ? "جارٍ الفتح..." : "فتح الجلسة الآن"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة سجل جلسات الشعبة */}
      {historySection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setHistorySection(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">
                  سجل جلسات {historySection.course_name}
                </h3>
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  مجموعة {historySection.target_group || "الكل"} — يمكنك فتح أي جلسة للتحضير اليدوي أو التحويل إلى «مستأذن»
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistorySection(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingHistory ? (
              <p className="text-xs text-center py-6 text-[#475569] dark:text-[#94A3B8]">
                جارٍ تحميل سجل الجلسات...
              </p>
            ) : historySessions.length === 0 ? (
              <p className="text-xs text-center py-6 text-[#475569] dark:text-[#94A3B8]">
                لم تُعقد أي جلسة تحضير لهذه الشعبة بعد.
              </p>
            ) : (
              <div className="space-y-2">
                {historySessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="p-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{sess.title}</p>
                      <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                        {sess.session_date} • حضور: {sess.counts.present} • تأخر:{" "}
                        {sess.counts.late} • مستأذن: {sess.counts.excused}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHistorySection(null);
                        setActiveSessionId(sess.id);
                      }}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-[11px] font-bold"
                    >
                      {sess.is_open ? "متابعة الجلسة" : "عرض وتعديل الكشف"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function StaffLecturerDashboardPage() {
  return (
    <StaffPortalShell
      allowedRoles={["lecturer", "super_admin"]}
      title="لوحة عضو هيئة التدريس — التحضير الذكي"
      subtitle="جلسات QR الديناميكية المرتبطة بجدول م1 (فتح/إغلاق تلقائي)، التحضير اليدوي ومستأذن، طلبات الأعذار، وأخبار الاختبارات."
    >
      {(info) => <LecturerDashboardContent info={info} />}
    </StaffPortalShell>
  );
}
