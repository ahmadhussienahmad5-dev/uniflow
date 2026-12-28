"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  Download,
  History,
  Play,
  QrCode,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import {
  StaffPortalShell,
  type StaffContextInfo,
} from "@/components/StaffPortalShell";
import { LecturerLiveSessionView } from "@/components/staff/LecturerLiveSessionView";
import { staffFetch } from "@/lib/staff-api-client";
import { createClient } from "@/lib/supabase/client";
import { resolveApiEndpoint } from "@/lib/capacitor-native";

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
  room: string;
  enrolled_count: number;
  active_session: {
    id: string;
    title: string;
    opened_at: string;
    expires_at: string | null;
    duration_minutes: number;
  } | null;
}

interface PastSessionItem {
  id: string;
  title: string;
  session_date: string;
  status: "open" | "closed";
  is_open: boolean;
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

function LecturerDashboardContent({ info }: { info: StaffContextInfo }) {
  const [termName, setTermName] = useState<string>("");
  const [sections, setSections] = useState<LecturerSectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters (especially helpful for super_admin viewing all 20 sections)
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");

  // Active Live Session View
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  // Start Session Modal
  const [startTarget, setStartTarget] = useState<LecturerSectionItem | null>(
    null
  );
  const [sessionTitle, setSessionTitle] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [starting, setStarting] = useState(false);

  // Past Sessions Modal
  const [historySection, setHistorySection] =
    useState<LecturerSectionItem | null>(null);
  const [historySessions, setHistorySessions] = useState<PastSessionItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadSections = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await staffFetch<{
      term: { id: string; name: string } | null;
      sections: LecturerSectionItem[];
    }>("/api/staff/lecturer/sections");

    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? "تعذر تحميل الشعب الدراسية.");
      setLoading(false);
      return;
    }
    setTermName(res.data.term?.name ?? "");
    setSections(res.data.sections ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void staffFetch<{
      term: { id: string; name: string } | null;
      sections: LecturerSectionItem[];
    }>("/api/staff/lecturer/sections").then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? "تعذر تحميل الشعب الدراسية.");
        setLoading(false);
        return;
      }
      setTermName(res.data.term?.name ?? "");
      setSections(res.data.sections ?? []);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const courseOptions = useMemo(
    () =>
      Array.from(new Set(sections.map((s) => s.course_name).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b, "ar")
      ),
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
    const q = search.trim().toLowerCase();
    return sections.filter((s) => {
      if (courseFilter !== "all" && s.course_name !== courseFilter) return false;
      if (groupFilter !== "all" && (s.target_group || "الكل") !== groupFilter)
        return false;
      if (q) {
        return (
          s.course_name.toLowerCase().includes(q) ||
          s.course_code.toLowerCase().includes(q) ||
          s.target_group.toLowerCase().includes(q) ||
          s.lecturer_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sections, courseFilter, groupFilter, search]);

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
          sectionId: startTarget.id,
          title:
            sessionTitle.trim() ||
            `محاضرة ${new Date().toISOString().slice(0, 10)}`,
          durationMinutes,
        },
      });
      if (!res.ok || !res.data?.session?.id) {
        setErrorMsg(res.error ?? "تعذر بدء جلسة التحضير.");
        return;
      }
      setStartTarget(null);
      setSessionTitle("");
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
                  عرض شامل لجميع الشعب (Super Admin)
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
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>تحديث</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالمقرر أو الرمز أو المجموعة..."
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

      {/* شبكة الشعب الدراسية */}
      {loading ? (
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-10 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
          جارٍ تحميل الشعب المسندة...
        </div>
      ) : filteredSections.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-10 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
          لا توجد شعب مطابقة حالياً. تواصل مع المشرف الأعلى لإسناد شعب الفصل النشط لحسابك.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSections.map((sec) => (
            <div
              key={sec.id}
              className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 flex flex-col justify-between gap-4"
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

                  {sec.active_session && (
                    <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold animate-pulse">
                      <QrCode className="w-3 h-3" />
                      مفتوحة
                    </span>
                  )}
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

                {(sec.lecturer_name || sec.room) && (
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">
                    {sec.lecturer_name}
                    {sec.lecturer_name && sec.room ? " • " : ""}
                    {sec.room}
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                {sec.active_session ? (
                  <button
                    type="button"
                    onClick={() => setActiveSessionId(sec.active_session!.id)}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>فتح جلسة QR الجارية</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setStartTarget(sec);
                      setSessionTitle(
                        `محاضرة ${new Date().toLocaleDateString("ar-YE")}`
                      );
                      setDurationMinutes(15);
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>بدء جلسة تحضير جديدة</span>
                  </button>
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
          ))}
        </div>
      )}

      {/* نافذة بدء جلسة تحضير جديدة */}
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
              <h3 className="text-sm font-bold">بدء جلسة تحضير QR ديناميكية</h3>
              <button
                type="button"
                onClick={() => setStartTarget(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] text-xs space-y-0.5">
              <p className="font-bold">{startTarget.course_name}</p>
              <p className="text-[#475569] dark:text-[#94A3B8]">
                {SECTION_TYPE_AR[startTarget.section_type] ??
                  startTarget.section_type}{" "}
                • مجموعة {startTarget.target_group || "الكل"} •{" "}
                {startTarget.enrolled_count} طالب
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

              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  مدة الجلسة قبل الإغلاق التلقائي (بالدقائق)
                </label>
                <div className="grid grid-cols-5 gap-1.5 mb-2">
                  {[5, 10, 15, 30, 45].map((mins) => (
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
                  مجموعة {historySection.target_group || "الكل"}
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
                        {sess.counts.late} • بعذر: {sess.counts.excused}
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
                      {sess.is_open ? "متابعة الجلسة" : "عرض الكشف"}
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
      subtitle="إطلاق جلسات QR الديناميكية المتجددة كل 15 ثانية، متابعة الحضور الحي، التحضير اليدوي الموثّق، وتصدير تقارير Excel."
    >
      {(info) => <LecturerDashboardContent info={info} />}
    </StaffPortalShell>
  );
}
