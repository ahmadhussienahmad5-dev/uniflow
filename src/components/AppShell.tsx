"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  BookOpen,
  Bot,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  CloudOff,
  FolderOpen,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Wifi,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import LoginPage from "@/app/login/page";
import ChangePasswordPage from "@/app/change-password/page";
import StaffLoginPage from "@/app/staff/login/page";
import { NotificationBell } from "./NotificationBell";
import { AppUpdateBanner } from "./AppUpdateBanner";
import { isStaffMode, isStudentMode } from "@/lib/app-mode";
import { staffFetch } from "@/lib/staff-api-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const CommandPalette = dynamic(
  () => import("./CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);

const MOBILE_PRIMARY_TABS: Array<{
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hasUnreadBadge?: boolean;
  isAttendanceCenter?: boolean;
}> = [
  { href: "/", label: "الرئيسية", icon: LayoutDashboard },
  { href: "/schedule", label: "الجدول", icon: CalendarDays },
  {
    href: "/attendance",
    label: "التحضير",
    icon: QrCode,
    isAttendanceCenter: true,
  },
  { href: "/chat", label: "الدردشة", icon: MessageSquare, hasUnreadBadge: true },
];

const DESKTOP_NAV_ITEMS = [
  { href: "/", label: "الرئيسية", fullLabel: "لوحة التحكم", icon: LayoutDashboard },
  { href: "/attendance", label: "الحضور", fullLabel: "الحضور والغياب", icon: QrCode },
  { href: "/schedule", label: "الجدول", fullLabel: "الجدول الأسبوعي", icon: CalendarDays },
  { href: "/courses", label: "المواد", fullLabel: "المواد الدراسية", icon: BookOpen },
  { href: "/lectures", label: "المحاضرات", fullLabel: "المحاضرات والملاحظات", icon: CalendarClock },
  { href: "/assignments", label: "التكاليف", fullLabel: "التكاليف والمهام", icon: CheckSquare },
  { href: "/resources", label: "المراجع", fullLabel: "المراجع وبنك الملخصات", icon: FolderOpen },
  { href: "/flashcards", label: "البطاقات", fullLabel: "بطاقات المراجعة", icon: Layers },
  { href: "/grades", label: "الدرجات", fullLabel: "الدرجات والمعدل", icon: Award },
  { href: "/assistant", label: "المساعد", fullLabel: "المساعد الذكي", icon: Bot },
  { href: "/chat", label: "الدردشة", fullLabel: "دردشة الدفعة", icon: MessageSquare },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    theme,
    toggleTheme,
    setCommandPaletteOpen,
    userId,
    userEmail,
    mustChangePassword,
    userProfile,
    isAdmin,
    studentGroup,
    isDemoMode,
    isLoading,
    isOfflineActive,
    manualOfflineMode,
    pendingSyncCount,
    syncToast,
    dismissSyncToast,
    unreadChatCount,
    chatToast,
    dismissChatToast,
    signOut,
  } = useUniFlow();
  const [collapsed, setCollapsed] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [hasOpenAttendance, setHasOpenAttendance] = useState(false);
  const hideAdminLinks = isStudentMode();

  // Check if any enrolled section currently has an open attendance session (drives pulsing green badge)
  useEffect(() => {
    if (!userId || !isSupabaseConfigured() || isStaffMode()) return;
    let active = true;

    const checkLiveAttendance = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      const res = await staffFetch<{ hasOpenAttendanceSession?: boolean }>(
        "/api/student/timetable"
      );
      if (active && res.ok && res.data) {
        setHasOpenAttendance(Boolean(res.data.hasOpenAttendanceSession));
      }
    };

    void checkLiveAttendance();
    const interval = window.setInterval(() => {
      void checkLiveAttendance();
    }, 45_000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [userId]);

  if (
    pathname === "/login" ||
    pathname === "/change-password" ||
    pathname.startsWith("/change-password/") ||
    pathname === "/activate" ||
    pathname.startsWith("/activate/") ||
    pathname.startsWith("/staff") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/reset-password")
  ) {
    return <>{children}</>;
  }

  // في نسخة الكادر المستقلة (UniFlow Staff APK / Web): فتح بوابة دخول الكادر مباشرة على المسار الجذري
  if (isStaffMode()) {
    return <StaffLoginPage />;
  }

  // بوابة التحقق الأولية: لا يتم عرض أي شريط أو محتوى رئيسي قبل التحقق من الجلسة
  if (isLoading && !userId) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]">
        <div className="w-12 h-12 rounded-2xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white animate-pulse">
          <GraduationCap className="w-6 h-6" />
        </div>
        <p className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
          جارٍ التحقق من الجلسة...
        </p>
      </div>
    );
  }

  // بوابة تسجيل الدخول الإجبارية (للويب وCapacitor Android)
  if (!userId) {
    return <LoginPage />;
  }

  // بوابة تغيير كلمة المرور الإجبارية بعد الدخول الأول أو إعادة التعيين
  if (mustChangePassword) {
    return <ChangePasswordPage />;
  }

  const moreSheetItems = [
    {
      href: "/assistant",
      label: "المساعد الذكي",
      subtitle: "شرح، ملخصات واختبارات ذكية",
      icon: Bot,
      iconTone: "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]",
    },
    {
      href: "/courses",
      label: "المواد",
      subtitle: "المقررات وروابط Drive",
      icon: BookOpen,
      iconTone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
    },
    {
      href: "/lectures",
      label: "المحاضرات",
      subtitle: "الملاحظات الذكية والوسائط",
      icon: CalendarClock,
      iconTone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
    },
    {
      href: "/assignments",
      label: "التكاليف",
      subtitle: "المهام والمواعيد النهائية",
      icon: CheckSquare,
      iconTone: "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]",
    },
    {
      href: "/resources",
      label: "المراجع وبنك الملخصات",
      subtitle: "الملفات وبنك ملخصات الدفعة",
      icon: FolderOpen,
      iconTone: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400",
    },
    {
      href: "/flashcards",
      label: "بطاقات المراجعة",
      subtitle: "بطاقات تعمل أوفلاين",
      icon: Layers,
      iconTone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
    },
    {
      href: "/grades",
      label: "الدرجات",
      subtitle: "المعدل ومحاكاة النهائي",
      icon: Award,
      iconTone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
    },
    {
      href: "/settings",
      label: "الإعدادات",
      subtitle: "الحساب والأوفلاين والإشعارات",
      icon: Settings,
      iconTone: "bg-slate-100 text-[#475569] dark:bg-slate-800 dark:text-[#94A3B8]",
    },
    ...(isAdmin && !hideAdminLinks
      ? [
          {
            href: "/admin",
            label: "لوحة المسؤول",
            subtitle: "إدارة الدفعة ومراجعة الملخصات",
            icon: ShieldCheck,
            iconTone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
          },
        ]
      : []),
  ];

  const isMoreRouteActive = moreSheetItems.some((item) =>
    pathname.startsWith(item.href)
  );

  return (
    <div className="min-h-screen flex bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]">
      {/* الشريط الجانبي لسطح المكتب (Desktop Sidebar) */}
      <aside
        className={`hidden md:flex print:hidden flex-col shrink-0 sticky top-0 h-screen border-e border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] transition-all duration-200 ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        {/* الشعار وزر الطي */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B]">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="font-bold text-lg tracking-tight block leading-none">
                  UniFlow
                </span>
                <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  إدارة الحياة الجامعية
                </span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] transition-colors"
            title={collapsed ? "توسيع القائمة" : "طي القائمة"}
            aria-label={collapsed ? "توسيع القائمة" : "طي القائمة"}
          >
            {collapsed ? (
              <PanelRightOpen className="w-4 h-4" />
            ) : (
              <PanelRightClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* زر البحث الشامل Ctrl+K */}
        <div className="p-3">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className={`w-full flex items-center ${
              collapsed ? "justify-center px-0" : "justify-between px-3"
            } py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors text-xs`}
            title="بحث شامل (Ctrl+K)"
          >
            <span className="flex items-center gap-2">
              <Search className="w-4 h-4 shrink-0" />
              {!collapsed && <span>بحث شامل...</span>}
            </span>
            {!collapsed && (
              <kbd className="px-1.5 py-0.5 text-[10px] rounded bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] font-mono">
                Ctrl+K
              </kbd>
            )}
          </button>
        </div>

        {/* روابط التنقل */}
        <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const showChatBadge = item.href === "/chat" && unreadChatCount > 0;
            const showAttendanceDot =
              item.href === "/attendance" && hasOpenAttendance;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.fullLabel}
                className={`relative flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors border ${
                  collapsed ? "justify-center" : ""
                } ${
                  active
                    ? "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6] dark:border-[#3B82F6]/30"
                    : "text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] border-transparent"
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.fullLabel}</span>}
                </span>
                {showAttendanceDot && (
                  <span
                    className={`${
                      collapsed ? "absolute top-1.5 end-1.5" : ""
                    } relative flex h-2.5 w-2.5`}
                    title="جلسة تحضير مفتوحة الآن"
                  >
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                  </span>
                )}
                {showChatBadge && (
                  <span
                    className={`${
                      collapsed ? "absolute -top-1 -end-1" : ""
                    } min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center`}
                  >
                    {unreadChatCount > 99 ? "99+" : unreadChatCount}
                  </span>
                )}
              </Link>
            );
          })}

          {isAdmin && !hideAdminLinks && (
            <Link
              href="/admin"
              title="لوحة المسؤول"
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors border ${
                collapsed ? "justify-center" : ""
              } ${
                pathname.startsWith("/admin")
                  ? "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6] dark:border-[#3B82F6]/30"
                  : "text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] border-transparent"
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">لوحة المسؤول</span>}
            </Link>
          )}

          <Link
            href="/settings"
            title="الإعدادات والنسخ الاحتياطي"
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors border ${
              collapsed ? "justify-center" : ""
            } ${
              pathname.startsWith("/settings")
                ? "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6] dark:border-[#3B82F6]/30"
                : "text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] border-transparent"
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">الإعدادات</span>}
          </Link>
        </nav>

        {/* تذييل الشريط الجانبي */}
        <div className="p-3 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2">
          <Link
            href="/settings#offline"
            title={
              isOfflineActive
                ? manualOfflineMode
                  ? "وضع بدون إنترنت مفعل يدوياً"
                  : "لا يوجد اتصال بالإنترنت"
                : "متصل بالسحابة"
            }
            className={`w-full flex items-center ${
              collapsed ? "justify-center" : "justify-between"
            } px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
              isOfflineActive
                ? "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B]/30 dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]"
                : "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {isOfflineActive ? (
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Wifi className="w-3.5 h-3.5 shrink-0" />
              )}
              {!collapsed && (
                <span className="truncate">
                  {isOfflineActive ? "وضع بدون إنترنت" : "متصل"}
                </span>
              )}
            </span>
            {!collapsed && pendingSyncCount > 0 && (
              <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold">
                {pendingSyncCount} للمزامنة
              </span>
            )}
          </Link>

          {isDemoMode && !collapsed && (
            <div className="px-2.5 py-1.5 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:border-[#F59E0B]/30 dark:text-[#F59E0B] text-[11px] font-medium">
              معاينة: {isAdmin ? "مسؤول" : "طالب"} • مجموعة {studentGroup}
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className={`w-full flex items-center ${
              collapsed ? "justify-center" : "justify-between"
            } px-3 py-2 rounded-xl text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors`}
            title="تبديل المظهر"
          >
            <span className="flex items-center gap-2.5">
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-[#F59E0B] shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-[#1E40AF] shrink-0" />
              )}
              {!collapsed && (
                <span>{theme === "dark" ? "الوضع الفاتح" : "الوضع الداكن"}</span>
              )}
            </span>
          </button>

          <div
            className={`flex items-center ${
              collapsed ? "justify-center" : "justify-between"
            } px-2.5 py-1.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]`}
          >
            {!collapsed && (
              <span className="text-xs text-[#475569] dark:text-[#94A3B8] truncate max-w-[145px]">
                {userProfile?.full_name || userEmail || "حساب الطالب"}
              </span>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* المحتوى الرئيسي + شريط الجوال */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* شريط علوي لسطح المكتب */}
        <header className="hidden md:flex print:hidden sticky top-0 z-30 h-14 px-6 items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31]">
          <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
            <span className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              {DESKTOP_NAV_ITEMS.find((i) =>
                i.href === "/" ? pathname === "/" : pathname.startsWith(i.href)
              )?.fullLabel ??
                (pathname.startsWith("/admin")
                  ? "لوحة المسؤول"
                  : pathname.startsWith("/settings")
                    ? "الإعدادات"
                    : "UniFlow")}
            </span>
            <span>•</span>
            <span className="text-[11px] font-semibold text-[#1E40AF] dark:text-[#3B82F6]">
              مجموعة {studentGroup}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <NotificationBell />
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] transition-colors"
              aria-label="بحث"
              title="بحث شامل (Ctrl+K)"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* شريط علوي للهواتف */}
        <header className="md:hidden print:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31]">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white">
              <GraduationCap className="w-4 h-4" />
            </div>
            <span className="font-bold text-base tracking-tight">UniFlow</span>
          </Link>

          <div className="flex items-center gap-1.5">
            <Link
              href="/settings#offline"
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border text-[10px] font-bold ${
                isOfflineActive
                  ? "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B]/30 dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              }`}
              aria-label={isOfflineActive ? "وضع بدون إنترنت" : "متصل"}
            >
              {isOfflineActive ? (
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Wifi className="w-3.5 h-3.5 shrink-0" />
              )}
              {pendingSyncCount > 0 && (
                <span className="rounded-full bg-amber-500/25 px-1 text-[9px]">
                  {pendingSyncCount}
                </span>
              )}
            </Link>

            <NotificationBell />

            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]"
              aria-label="بحث"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]"
              aria-label="تبديل المظهر"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-[#F59E0B]" />
              ) : (
                <Moon className="w-4 h-4 text-[#1E40AF]" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 md:pb-8 print:max-w-none print:p-0">
          <AppUpdateBanner />
          {syncToast && (
            <div className="print:hidden mb-4 flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{syncToast}</span>
              </span>
              <button
                type="button"
                onClick={dismissSyncToast}
                aria-label="إغلاق الإشعار"
                className="p-1 rounded-lg hover:bg-emerald-500/15"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {chatToast && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] dark:border-[#3B82F6]/30 dark:bg-[rgba(59,130,246,0.14)] px-4 py-2.5 text-xs">
              <Link
                href="/chat"
                onClick={dismissChatToast}
                className="flex items-center gap-2.5 min-w-0 flex-1"
              >
                <span className="w-7 h-7 rounded-lg bg-[#1E40AF] dark:bg-[#3B82F6] text-white flex items-center justify-center shrink-0">
                  <MessageSquare className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-[#1E40AF] dark:text-[#3B82F6] truncate">
                    رسالة جديدة من {chatToast.senderName}
                  </p>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">
                    {chatToast.preview}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={dismissChatToast}
                aria-label="إغلاق إشعار الدردشة"
                className="p-1 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      {/* شريط تنقل سفلي ثابت على الهواتف — 5 تبويبات رئيسية نظيفة */}
      <nav
        className="md:hidden print:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-2 flex items-center justify-around gap-1"
        aria-label="التنقل السفلي"
      >
        {MOBILE_PRIMARY_TABS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const showBadge = Boolean(item.hasUnreadBadge && unreadChatCount > 0);
          const isCenterQr = Boolean(item.isAttendanceCenter);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMoreSheetOpen(false)}
              className={`relative flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? "text-[#1E40AF] dark:text-[#3B82F6]"
                  : isCenterQr && hasOpenAttendance
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2px] bg-[#1E40AF] dark:bg-[#3B82F6] rounded-b-full"
                />
              )}
              <div
                className={`relative flex items-center justify-center ${
                  isCenterQr
                    ? `w-9 h-9 -mt-2 rounded-2xl shadow-sm border ${
                        hasOpenAttendance
                          ? "bg-emerald-600 border-emerald-500 text-white"
                          : active
                            ? "bg-[#1E40AF] dark:bg-[#3B82F6] border-[#1E40AF] dark:border-[#3B82F6] text-white"
                            : "bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.16)] border-[#BFDBFE] dark:border-[#3B82F6]/35 text-[#1E40AF] dark:text-[#60A5FA]"
                      }`
                    : ""
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {isCenterQr && hasOpenAttendance && (
                  <span
                    className="absolute -top-1 -end-1 flex h-3 w-3"
                    aria-label="جلسة تحضير مفتوحة الآن"
                  >
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border-2 border-white dark:border-[#131C31]" />
                  </span>
                )}
                {showBadge && (
                  <span className="absolute -top-1.5 -end-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                    {unreadChatCount > 99 ? "99+" : unreadChatCount}
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] leading-none ${
                  isCenterQr ? "font-extrabold" : "font-semibold"
                }`}
              >
                {item.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreSheetOpen((v) => !v)}
          aria-expanded={moreSheetOpen}
          aria-label="المزيد من الأقسام"
          className={`relative flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors ${
            moreSheetOpen || isMoreRouteActive
              ? "text-[#1E40AF] dark:text-[#3B82F6]"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          {(moreSheetOpen || isMoreRouteActive) && (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-3 h-[2px] bg-[#1E40AF] dark:bg-[#3B82F6] rounded-b-full"
            />
          )}
          <LayoutGrid className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-semibold leading-none">المزيد</span>
        </button>
      </nav>

      {/* قائمة سفلية نظيفة Bottom Sheet لبقية الأقسام */}
      {moreSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end bg-black/55"
          onClick={() => setMoreSheetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="المزيد من الأقسام"
        >
          <div
            className="w-full rounded-t-3xl border-t border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 pb-8 space-y-4 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] mx-auto" />

            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">جميع أقسام UniFlow</h2>
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  تنقّل سريع بين الأدوات والمقررات الدراسية
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="p-2 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                aria-label="إغلاق القائمة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {moreSheetItems.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreSheetOpen(false)}
                    className={`rounded-2xl border p-3.5 transition-colors flex flex-col gap-2 ${
                      active
                        ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)]"
                        : "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] hover:border-[#1E40AF]/40 dark:hover:border-[#3B82F6]/40"
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${item.iconTone}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {item.label}
                      </p>
                      <p className="text-[10px] text-[#475569] dark:text-[#94A3B8] truncate mt-0.5">
                        {item.subtitle}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <CommandPalette />
    </div>
  );
}
