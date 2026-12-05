"use client";

import React, { useState } from "react";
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
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Wifi,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import LoginPage from "@/app/login/page";
import { NotificationBell } from "./NotificationBell";

const CommandPalette = dynamic(
  () => import("./CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);

const MOBILE_BOTTOM_NAV_ITEMS = [
  { href: "/", label: "الرئيسية", fullLabel: "لوحة التحكم", icon: LayoutDashboard },
  { href: "/courses", label: "المواد", fullLabel: "المواد الدراسية", icon: BookOpen },
  { href: "/assignments", label: "التكاليف", fullLabel: "التكاليف والمهام", icon: CheckSquare },
  { href: "/lectures", label: "المحاضرات", fullLabel: "المحاضرات والملاحظات", icon: CalendarClock },
  { href: "/schedule", label: "الجدول", fullLabel: "الجدول الأسبوعي", icon: CalendarDays },
  { href: "/resources", label: "المراجع", fullLabel: "مكتبة المراجع", icon: FolderOpen },
  { href: "/grades", label: "الدرجات", fullLabel: "الدرجات والمعدل", icon: Award },
  { href: "/assistant", label: "المساعد", fullLabel: "المساعد الذكي", icon: Bot },
];

const DESKTOP_NAV_ITEMS = [
  ...MOBILE_BOTTOM_NAV_ITEMS,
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
    isAdmin,
    studentGroup,
    isDemoMode,
    isLoading,
    isOfflineActive,
    manualOfflineMode,
    pendingSyncCount,
    syncToast,
    dismissSyncToast,
    signOut,
  } = useUniFlow();
  const [collapsed, setCollapsed] = useState(false);

  if (pathname === "/login" || pathname.startsWith("/auth")) {
    return <>{children}</>;
  }

  // بوابة التحقق الأولية: لا يتم عرض أي شريط أو محتوى رئيسي قبل التحقق من الجلسة
  if (isLoading && !userId) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#f8fafc] dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100">
        <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-600/25 animate-pulse">
          <GraduationCap className="w-6 h-6" />
        </div>
        <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
          جارٍ التحقق من الجلسة...
        </p>
      </div>
    );
  }

  // بوابة تسجيل الدخول الإجبارية (للويب وCapacitor Android): إخفاء الأشرطة والصفحة الرئيسية بالكامل
  if (!userId) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen flex bg-[#f8fafc] dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100">
      {/* الشريط الجانبي لسطح المكتب (Desktop Sidebar) */}
      <aside
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-screen border-e border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#111114] transition-all duration-200 ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        {/* الشعار وزر الطي */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="font-extrabold text-lg tracking-tight block leading-none">
                  UniFlow
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  إدارة الحياة الجامعية
                </span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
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
            } py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-zinc-500 dark:text-zinc-400 hover:border-indigo-500/50 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors text-xs`}
            title="بحث شامل (Ctrl+K)"
          >
            <span className="flex items-center gap-2">
              <Search className="w-4 h-4 shrink-0" />
              {!collapsed && <span>بحث شامل...</span>}
            </span>
            {!collapsed && (
              <kbd className="px-1.5 py-0.5 text-[10px] rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-mono">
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
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.fullLabel}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  collapsed ? "justify-center" : ""
                } ${
                  active
                    ? "bg-indigo-600/12 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25"
                    : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-900 dark:hover:text-zinc-100 border border-transparent"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.fullLabel}</span>}
              </Link>
            );
          })}

          {isAdmin && (
            <Link
              href="/admin"
              title="لوحة المسؤول"
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                collapsed ? "justify-center" : ""
              } ${
                pathname.startsWith("/admin")
                  ? "bg-indigo-600/12 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-900 dark:hover:text-zinc-100 border border-transparent"
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">لوحة المسؤول</span>}
            </Link>
          )}

          <Link
            href="/settings"
            title="الإعدادات والنسخ الاحتياطي"
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
              collapsed ? "justify-center" : ""
            } ${
              pathname.startsWith("/settings")
                ? "bg-indigo-600/12 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25"
                : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-900 dark:hover:text-zinc-100 border border-transparent"
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">الإعدادات</span>}
          </Link>
        </nav>

        {/* تذييل الشريط الجانبي */}
        <div className="p-3 border-t border-zinc-200 dark:border-zinc-800/80 space-y-2">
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
            } px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
              isOfflineActive
                ? "border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                : "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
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
            <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-300 text-[11px] font-medium">
              معاينة: {isAdmin ? "مسؤول" : "طالب"} • مجموعة {studentGroup}
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className={`w-full flex items-center ${
              collapsed ? "justify-center" : "justify-between"
            } px-3 py-2 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors`}
            title="تبديل المظهر"
          >
            <span className="flex items-center gap-2.5">
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-500 shrink-0" />
              )}
              {!collapsed && (
                <span>{theme === "dark" ? "الوضع الفاتح" : "الوضع الداكن"}</span>
              )}
            </span>
          </button>

          <div
            className={`flex items-center ${
              collapsed ? "justify-center" : "justify-between"
            } px-2 py-1.5 rounded-xl bg-zinc-50 dark:bg-[#18181B] border border-zinc-200 dark:border-zinc-800`}
          >
            {!collapsed && (
              <span className="text-xs text-zinc-600 dark:text-zinc-300 truncate max-w-[145px]">
                {userEmail ?? "حساب الطالب"}
              </span>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-red-500 hover:bg-red-500/10 transition-colors"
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
        <header className="hidden md:flex sticky top-0 z-30 h-14 px-6 items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 bg-white/85 dark:bg-[#09090B]/85 backdrop-blur-md">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-bold text-zinc-800 dark:text-zinc-200">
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
            <span className="text-[11px] font-semibold text-indigo-500">
              مجموعة {studentGroup}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <NotificationBell />
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-zinc-600 dark:text-zinc-300 hover:border-indigo-500/50 transition-colors"
              aria-label="بحث"
              title="بحث شامل (Ctrl+K)"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* شريط علوي للهواتف */}
        <header className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800/80 bg-white/90 dark:bg-[#09090B]/90 backdrop-blur-md">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
              <GraduationCap className="w-4 h-4" />
            </div>
            <span className="font-extrabold text-base">UniFlow</span>
          </Link>

          <div className="flex items-center gap-1.5">
            <Link
              href="/settings#offline"
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border text-[10px] font-bold ${
                isOfflineActive
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
              }`}
              aria-label={isOfflineActive ? "وضع بدون إنترنت" : "متصل"}
            >
              {isOfflineActive ? (
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Wifi className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden xs:inline">
                {isOfflineActive ? "أوفلاين" : "متصل"}
              </span>
              {pendingSyncCount > 0 && (
                <span className="rounded-full bg-amber-500/25 px-1 text-[9px]">
                  {pendingSyncCount}
                </span>
              )}
            </Link>

            <Link
              href="/chat"
              className={`inline-flex items-center gap-1 p-2 sm:px-2.5 rounded-xl border transition-colors ${
                pathname.startsWith("/chat")
                  ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-500"
                  : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-zinc-600 dark:text-zinc-300"
              }`}
              aria-label="دردشة الدفعة"
              title="دردشة الدفعة"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline text-[11px] font-bold">
                الدردشة
              </span>
            </Link>

            <NotificationBell />

            {isAdmin && (
              <Link
                href="/admin"
                className={`p-2 rounded-xl border ${
                  pathname.startsWith("/admin")
                    ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-500"
                    : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-indigo-400"
                }`}
                aria-label="لوحة المسؤول"
              >
                <ShieldCheck className="w-4 h-4" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-zinc-600 dark:text-zinc-300"
              aria-label="بحث"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-zinc-600 dark:text-zinc-300"
              aria-label="تبديل المظهر"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-500" />
              )}
            </button>
            <Link
              href="/settings"
              className={`p-2 rounded-xl border ${
                pathname.startsWith("/settings")
                  ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-500"
                  : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-zinc-600 dark:text-zinc-300"
              }`}
              aria-label="الإعدادات"
            >
              <Settings className="w-4 h-4" />
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 md:pb-8">
          {syncToast && (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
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
          {children}
        </main>
      </div>

      {/* شريط تنقل سفلي ثابت على الهواتف */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-[#111114]/95 backdrop-blur-md px-1 flex items-center justify-between"
        aria-label="التنقل السفلي"
      >
        {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 rounded-xl transition-colors ${
                active
                  ? "text-indigo-600 dark:text-indigo-400"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-[8.5px] font-semibold truncate max-w-full leading-tight">
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>

      <CommandPalette />
    </div>
  );
}
