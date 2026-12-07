"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Download,
  FileText,
  FolderGit2,
  FolderOpen,
  Loader2,
  Lock,
  Megaphone,
  MessageSquareWarning,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Vote,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { COURSE_COLORS } from "@/lib/utils";
import type { Profile } from "@/types/uniflow";

const AdminAnnouncementsTab = dynamic(
  () =>
    import("@/components/AdminAnnouncementsTab").then(
      (m) => m.AdminAnnouncementsTab
    ),
  {
    loading: () => (
      <div className="h-64 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const AdminExamsTab = dynamic(
  () => import("@/components/AdminExamsTab").then((m) => m.AdminExamsTab),
  {
    loading: () => (
      <div className="h-64 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const AdminAiBroadcasterCard = dynamic(
  () =>
    import("@/components/AdminAiBroadcasterCard").then(
      (m) => m.AdminAiBroadcasterCard
    ),
  {
    loading: () => (
      <div className="h-56 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const AdminStudentAccountsCard = dynamic(
  () =>
    import("@/components/AdminStudentAccountsCard").then(
      (m) => m.AdminStudentAccountsCard
    ),
  {
    loading: () => (
      <div className="h-56 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const AdminSharedSummariesTab = dynamic(
  () =>
    import("@/components/AdminSharedSummariesTab").then(
      (m) => m.AdminSharedSummariesTab
    ),
  {
    loading: () => (
      <div className="h-64 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const AdminPollsTab = dynamic(
  () => import("@/components/AdminPollsTab").then((m) => m.AdminPollsTab),
  {
    loading: () => (
      <div className="h-64 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const AdminFeedbackTab = dynamic(
  () => import("@/components/AdminFeedbackTab").then((m) => m.AdminFeedbackTab),
  {
    loading: () => (
      <div className="h-64 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const AdminAppUpdateCard = dynamic(
  () =>
    import("@/components/AdminAppUpdateCard").then((m) => m.AdminAppUpdateCard),
  {
    loading: () => (
      <div className="h-48 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const PRIMARY_ADMIN_EMAIL = "ahmadhussienahmad5@gmail.com";

export default function AdminPanelPage() {
  const {
    isAdmin,
    userEmail,
    userProfile,
    isDemoMode,
    allProfiles,
    courses,
    resources,
    weeklySchedule,
    announcements,
    exams,
    pendingSharedSummariesCount,
    updateUserRole,
    removeProfileLocally,
    addCourse,
    updateCourse,
    importSemester8Courses,
  } = useUniFlow();

  const isPrimaryAdmin =
    (userEmail ?? userProfile?.email ?? "").toLowerCase() ===
    PRIMARY_ADMIN_EMAIL;
  const supabaseReady = isSupabaseConfigured();

  const [adminTab, setAdminTab] = useState<
    "overview" | "announcements" | "exams" | "summaries" | "polls" | "feedback"
  >("overview");

  const [driveCourseId, setDriveCourseId] = useState("");
  const [driveUrl, setDriveUrl] = useState("");
  const [quickCourseName, setQuickCourseName] = useState("");
  const [quickCourseCode, setQuickCourseCode] = useState("");
  const [quickCourseInstructor, setQuickCourseInstructor] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const effectiveDriveCourseId =
    driveCourseId && courses.some((c) => c.id === driveCourseId)
      ? driveCourseId
      : (courses[0]?.id ?? "");

  const stats = useMemo(() => {
    const totalUsers = allProfiles.length;
    const studentsOnly = allProfiles.filter((p) => p.role === "student").length;
    const groupA = allProfiles.filter((p) => p.student_group === "A").length;
    const groupB = allProfiles.filter((p) => p.student_group === "B").length;
    const adminsCount = allProfiles.filter((p) => p.role === "admin").length;
    const officialResources = resources.filter((r) => r.is_official).length;

    return {
      totalUsers,
      studentsOnly,
      groupA,
      groupB,
      adminsCount,
      officialResources,
    };
  }, [allProfiles, resources]);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const handleAssignDriveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveDriveCourseId || !driveUrl.trim()) return;
    await updateCourse(effectiveDriveCourseId, {
      drive_folder_url: driveUrl.trim(),
    });
    setDriveUrl("");
    showNotice("تم ربط مجلد Google Drive بالمادة بنجاح.");
  };

  const handleQuickAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCourseName.trim() || !quickCourseCode.trim()) return;
    await addCourse({
      name: quickCourseName.trim(),
      code: quickCourseCode.trim().toUpperCase(),
      instructor: quickCourseInstructor.trim(),
      color: COURSE_COLORS[courses.length % COURSE_COLORS.length],
      credit_hours: 3,
      drive_folder_url: "",
    });
    setQuickCourseName("");
    setQuickCourseCode("");
    setQuickCourseInstructor("");
    showNotice("تمت إضافة المادة الجديدة بنجاح.");
  };

  const handleToggleRole = async (profileId: string, currentRole: "admin" | "student") => {
    setBusyId(profileId);
    try {
      const nextRole = currentRole === "admin" ? "student" : "admin";
      await updateUserRole(profileId, nextRole);
      showNotice(
        nextRole === "admin"
          ? "تمت ترقية الطالب إلى مسؤول مساعد."
          : "تمت إعادة الصلاحية إلى طالب."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteTarget || !isPrimaryAdmin) return;
    const target = deleteTarget;
    setDeletingUserId(target.id);
    setDeleteError(null);

    try {
      if (!supabaseReady || isDemoMode) {
        removeProfileLocally(target.id);
        setDeleteTarget(null);
        showNotice(
          `تم حذف حساب «${target.full_name || target.email}» في وضع المعاينة.`
        );
        return;
      }

      const supabase = createClient();
      let accessToken = supabase
        ? (await supabase.auth.getSession()).data.session?.access_token
        : null;
      if (!accessToken && supabase) {
        accessToken =
          (await supabase.auth.refreshSession()).data.session?.access_token ??
          null;
      }

      if (!accessToken) {
        throw new Error(
          "تعذّر العثور على توكن جلسة المسؤول الرئيسي؛ يرجى إعادة تسجيل الدخول."
        );
      }

      const res = await fetch(resolveApiEndpoint("/api/admin/delete-user"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ userId: target.id }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
      };

      if (!res.ok || !data.success) {
        throw new Error(data.error || "تعذّر حذف الحساب من الخادم.");
      }

      removeProfileLocally(target.id);
      setDeleteTarget(null);
      showNotice(
        `تم حذف حساب «${target.full_name || target.email}» وجميع بياناته نهائياً.`
      );
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "حدث خطأ غير متوقع أثناء الحذف."
      );
    } finally {
      setDeletingUserId(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 rounded-2xl border border-red-500/35 bg-white dark:bg-[#131C31] p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-red-500/15 text-red-500 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-extrabold text-[#0F172A] dark:text-[#F8FAFC]">صفحة مخصصة لمسؤول الدفعة فقط</h1>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          ليس لديك صلاحية الوصول إلى لوحة المسؤول. يمكنك إدارة موادك وتكاليفك ومراجعك الشخصية من القائمة الرئيسية.
        </p>
        <Link
          href="/"
          className="inline-flex px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold"
        >
          العودة إلى لوحة التحكم
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2 text-[#0F172A] dark:text-[#F8FAFC]">
            <ShieldCheck className="w-6 h-6 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>لوحة المسؤول (Admin Panel)</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
            إدارة طلاب الدفعة (مجموعة A و B)، صلاحيات المساعدين، المواد، ومجلدات Google Drive.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/courses"
            className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs font-bold flex items-center gap-1.5"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>المواد</span>
          </Link>
          <Link
            href="/schedule"
            className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs font-bold flex items-center gap-1.5"
          >
            <CalendarDays className="w-3.5 h-3.5 text-emerald-500" />
            <span>الجدول ({weeklySchedule.length})</span>
          </Link>
          <Link
            href="/resources"
            className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs font-bold flex items-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-500" />
            <span>المراجع</span>
          </Link>
        </div>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* تبويبات لوحة المسؤول */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31]">
        <button
          type="button"
          onClick={() => setAdminTab("overview")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
            adminTab === "overview"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>الطلاب والمقررات</span>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab("announcements")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
            adminTab === "announcements"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          <Megaphone className="w-3.5 h-3.5" />
          <span>إدارة الإعلانات ({announcements.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab("exams")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
            adminTab === "exams"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          <CalendarCheck2 className="w-3.5 h-3.5" />
          <span>إدارة الاختبارات ({exams.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab("summaries")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
            adminTab === "summaries"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>مراجعة ملخصات الدفعة</span>
          {pendingSharedSummariesCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
              {pendingSharedSummariesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setAdminTab("polls")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
            adminTab === "polls"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          <Vote className="w-3.5 h-3.5" />
          <span>التصويتات</span>
        </button>

        <button
          type="button"
          onClick={() => setAdminTab("feedback")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
            adminTab === "feedback"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          <MessageSquareWarning className="w-3.5 h-3.5" />
          <span>البلاغات والاقتراحات</span>
        </button>
      </div>

      {adminTab === "announcements" ? (
        <AdminAnnouncementsTab onNotice={showNotice} />
      ) : adminTab === "exams" ? (
        <AdminExamsTab onNotice={showNotice} />
      ) : adminTab === "summaries" ? (
        <AdminSharedSummariesTab onNotice={showNotice} />
      ) : adminTab === "polls" ? (
        <AdminPollsTab onNotice={showNotice} />
      ) : adminTab === "feedback" ? (
        <AdminFeedbackTab onNotice={showNotice} />
      ) : (
        <>
      {/* بطاقة المذيع الذكي للإشعارات والتكاليف */}
      <AdminAiBroadcasterCard onNotice={showNotice} />

      {/* بطاقة إدارة تحديثات التطبيق (In-App Update) */}
      <AdminAppUpdateCard onNotice={showNotice} />

      {/* إحصائيات سريعة للدفعة */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <span className="text-xs text-[#475569] dark:text-[#94A3B8]">المستخدمون المسجلون</span>
          <p className="text-2xl font-extrabold mt-1 text-[#0F172A] dark:text-[#F8FAFC]">{stats.totalUsers}</p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
            {stats.studentsOnly} طالب • {stats.adminsCount} مسؤول
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <span className="text-xs text-[#475569] dark:text-[#94A3B8]">توزيع المجموعات</span>
          <p className="text-2xl font-extrabold mt-1 text-[#0F172A] dark:text-[#F8FAFC]">
            {stats.groupA} / {stats.groupB}
          </p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">مجموعة A / مجموعة B</p>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <span className="text-xs text-[#475569] dark:text-[#94A3B8]">مواد الدفعة</span>
          <p className="text-2xl font-extrabold mt-1 text-[#0F172A] dark:text-[#F8FAFC]">{courses.length}</p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">مواد الفصل المشتركة</p>
        </div>
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <span className="text-xs text-[#475569] dark:text-[#94A3B8]">المراجع الرسمية</span>
          <p className="text-2xl font-extrabold mt-1 text-[#0F172A] dark:text-[#F8FAFC]">{stats.officialResources}</p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">متاحة لجميع الطلاب</p>
        </div>
      </div>

      {/* إجراءات سريعة: إضافة مادة + ربط مجلد Google Drive */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleQuickAddCourse}
          className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold flex items-center gap-2 text-[#0F172A] dark:text-[#F8FAFC]">
              <Plus className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
              <span>إضافة مادة سريعة للدفعة</span>
            </h2>
            <button
              type="button"
              onClick={async () => {
                const { added } = await importSemester8Courses();
                showNotice(
                  added > 0
                    ? `تم إدراج ${added} مادة من الفصل بنجاح.`
                    : "المواد الـ 8 مسجلة بالفعل."
                );
              }}
              className="text-[11px] font-bold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB] flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل المواد الـ 8</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={quickCourseName}
              onChange={(e) => setQuickCourseName(e.target.value)}
              placeholder="اسم المادة"
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            />
            <input
              type="text"
              required
              dir="ltr"
              value={quickCourseCode}
              onChange={(e) => setQuickCourseCode(e.target.value)}
              placeholder="CS205"
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left uppercase"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <input
              type="text"
              value={quickCourseInstructor}
              onChange={(e) => setQuickCourseInstructor(e.target.value)}
              placeholder="اسم الدكتور / المحاضر"
              className="flex-1 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold shrink-0"
            >
              إضافة
            </button>
          </div>
        </form>

        <form
          onSubmit={handleAssignDriveFolder}
          className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-3.5"
        >
          <h2 className="text-sm font-bold flex items-center gap-2 text-[#0F172A] dark:text-[#F8FAFC]">
            <FolderGit2 className="w-4 h-4 text-emerald-500" />
            <span>ربط مجلد Google Drive بمادة</span>
          </h2>

          <select
            value={effectiveDriveCourseId}
            onChange={(e) => setDriveCourseId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} - {c.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2.5">
            <input
              type="url"
              required
              dir="ltr"
              value={driveUrl}
              onChange={(e) => setDriveUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="flex-1 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left"
            />
            <button
              type="submit"
              disabled={!effectiveDriveCourseId}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shrink-0"
            >
              ربط المجلد
            </button>
          </div>
        </form>
      </div>

      {/* إدارة حسابات الطلاب (حصري للمسؤول الرئيسي فقط) */}
      {isPrimaryAdmin && <AdminStudentAccountsCard onNotice={showNotice} />}

      {/* قائمة الطلاب المسجلين */}
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">قائمة الطلاب والمسؤولين المسجلين</h2>
          </div>
          <span className="text-xs text-[#475569] dark:text-[#94A3B8]">{allProfiles.length} حساب</span>
        </div>

        {allProfiles.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
            لا توجد حسابات مسجلة في جدول profiles بعد.
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {allProfiles.map((p) => {
              const isRowPrimaryAdmin =
                p.email.toLowerCase() === PRIMARY_ADMIN_EMAIL;
              return (
                <div
                  key={p.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                        {p.full_name || "بدون اسم"}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          p.role === "admin"
                            ? "bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] border border-[#1E40AF]/25 dark:border-[#3B82F6]/30"
                            : "bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                        }`}
                      >
                        {p.role === "admin" ? "مسؤول" : "طالب"}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        مجموعة {p.student_group}
                      </span>
                    </div>
                    <p
                      className="text-xs text-[#475569] dark:text-[#94A3B8] truncate"
                      dir="ltr"
                    >
                      {p.email}
                    </p>
                    <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                      تاريخ التسجيل:{" "}
                      {new Intl.DateTimeFormat("ar-SA", {
                        dateStyle: "medium",
                      }).format(new Date(p.created_at))}
                    </p>
                  </div>

                  {!isRowPrimaryAdmin ? (
                    <div className="flex items-center gap-2 flex-wrap shrink-0 self-start sm:self-center">
                      <button
                        type="button"
                        disabled={busyId === p.id || deletingUserId === p.id}
                        onClick={() => void handleToggleRole(p.id, p.role)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                          p.role === "admin"
                            ? "border border-[#D97706]/35 dark:border-[#F59E0B]/35 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] hover:opacity-90"
                            : "border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] hover:opacity-90"
                        }`}
                      >
                        {p.role === "admin" ? (
                          <>
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>إزالة الإشراف</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>ترقية لمسؤول مساعد</span>
                          </>
                        )}
                      </button>

                      {isPrimaryAdmin && (
                        <button
                          type="button"
                          disabled={busyId === p.id || deletingUserId === p.id}
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(p);
                          }}
                          className="px-3 py-1.5 rounded-xl border border-rose-500/40 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف الحساب</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] font-bold text-[#1E40AF] dark:text-[#3B82F6] shrink-0">
                      المسؤول الرئيسي
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* نافذة تأكيد حذف الحساب (للمسؤول الرئيسي فقط) */}
      {isPrimaryAdmin && deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد حذف الحساب نهائياً"
          onClick={() => {
            if (!deletingUserId) setDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-rose-500/35 bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-[#F8FAFC]">
                    تأكيد حذف الحساب نهائياً
                  </h3>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    هذا الإجراء نهائي ولا يمكن التراجع عنه.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingUserId)}
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3 space-y-1 text-xs">
              <p className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {deleteTarget.full_name || "بدون اسم"}
              </p>
              <p className="text-[#475569] dark:text-[#94A3B8]" dir="ltr">
                {deleteTarget.email}
              </p>
              <p className="text-[11px] text-rose-500 pt-1">
                تحذير: سيتم حذف الحساب نهائياً من نظام المصادقة وجميع بياناته وملاحظاته وتكاليفه ورسائله المرتبطة.
              </p>
            </div>

            {deleteError && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(deletingUserId)}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#0F172A] dark:text-[#F8FAFC] text-xs font-bold hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={Boolean(deletingUserId)}
                onClick={() => void handleConfirmDeleteAccount()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                {deletingUserId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {deletingUserId ? "جارٍ الحذف..." : "تأكيد الحذف النهائي"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
