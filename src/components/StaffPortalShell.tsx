"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  Clock,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  UserCog,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useUniFlow } from "@/context/UniFlowContext";
import {
  getRoleLabelAr,
  getStaffDashboardPath,
  isStaffRole,
  requiresMfaForRole,
  type StaffRole,
} from "@/lib/attendance-auth";
import { isStaffMode, isStudentMode } from "@/lib/app-mode";

export interface StaffContextInfo {
  userId: string;
  email: string;
  role: StaffRole;
  programId: string | null;
  mfaVerified: boolean;
}

interface StaffPortalShellProps {
  allowedRoles: StaffRole[];
  title: string;
  subtitle: string;
  children: (info: StaffContextInfo) => React.ReactNode;
}

const STAFF_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const STAFF_IDLE_WARNING_MS = 2 * 60 * 1000; // warn during last 2 minutes

export function StaffPortalShell({
  allowedRoles,
  title,
  subtitle,
  children,
}: StaffPortalShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, toggleTheme, signOut } = useUniFlow();
  const [staffInfo, setStaffInfo] = useState<StaffContextInfo | null>(null);
  const [checking, setChecking] = useState(true);
  const [idleWarningSecs, setIdleWarningSecs] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(0);

  useEffect(() => {
    let active = true;

    const verifyAccess = async () => {
      if (isStudentMode()) {
        router.replace("/");
        return;
      }
      if (!isSupabaseConfigured()) {
        router.replace("/login");
        return;
      }

      const supabase = createClient();
      if (!supabase) {
        router.replace("/login");
        return;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!active) return;
      if (!user) {
        router.replace("/login");
        return;
      }

      const { data: roleRow } = await supabase
        .from("user_roles")
        .select("role, program_id, is_suspended")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!active) return;

      if (roleRow?.is_suspended === true) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
        router.replace("/staff/login?suspended=1");
        return;
      }

      const role = roleRow?.role ?? null;
      if (!isStaffRole(role)) {
        router.replace("/");
        return;
      }

      const { data: aalData } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!active) return;

      const currentAal = aalData?.currentLevel ?? "aal1";
      const nextAal = aalData?.nextLevel ?? "aal1";
      const mfaVerified = currentAal === "aal2";

      if (
        (requiresMfaForRole(role) && !mfaVerified) ||
        (nextAal === "aal2" && !mfaVerified)
      ) {
        router.replace("/staff/login?mfa=required");
        return;
      }

      if (!allowedRoles.includes(role)) {
        const target = getStaffDashboardPath(role) ?? "/";
        router.replace(target);
        return;
      }

      setStaffInfo({
        userId: user.id,
        email: user.email ?? "",
        role,
        programId: roleRow?.program_id ?? null,
        mfaVerified,
      });
      setChecking(false);
    };

    void verifyAccess();

    return () => {
      active = false;
    };
  }, [allowedRoles, router]);

  // 30-Minute Idle Session Timeout for Anti-Takeover Hardening
  useEffect(() => {
    if (!staffInfo) return;
    lastActivityRef.current = Date.now();

    const recordActivity = () => {
      lastActivityRef.current = Date.now();
      setIdleWarningSecs((prev) => (prev !== null ? null : prev));
    };

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "keydown",
      "click",
      "scroll",
      "touchstart",
    ];
    for (const ev of events) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = STAFF_IDLE_TIMEOUT_MS - elapsed;
      if (remaining <= 0) {
        window.clearInterval(interval);
        const supabase = createClient();
        void (supabase?.auth.signOut({ scope: "local" }).catch(() => undefined) ?? Promise.resolve()).finally(
          () => {
            router.replace("/staff/login?idle=1");
          }
        );
      } else if (remaining <= STAFF_IDLE_WARNING_MS) {
        setIdleWarningSecs(Math.ceil(remaining / 1000));
      } else {
        setIdleWarningSecs((prev) => (prev !== null ? null : prev));
      }
    }, 10_000);

    return () => {
      window.clearInterval(interval);
      for (const ev of events) {
        window.removeEventListener(ev, recordActivity);
      }
    };
  }, [router, staffInfo]);

  if (checking || !staffInfo) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]">
        <div className="w-12 h-12 rounded-2xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white animate-pulse">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <p className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
          جارٍ التحقق من صلاحيات بوابة الكادر الأكاديمي...
        </p>
      </div>
    );
  }

  const navItems: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    {
      href: "/staff/admin",
      label: "لوحة المشرف الأعلى",
      icon: ShieldCheck,
      visible: staffInfo.role === "super_admin",
    },
    {
      href: "/staff/coordinator",
      label: "لوحة منسق التخصص",
      icon: UserCog,
      visible:
        staffInfo.role === "coordinator" || staffInfo.role === "super_admin",
    },
    {
      href: "/staff/lecturer",
      label: "لوحة عضو هيئة التدريس",
      icon: Users,
      visible:
        staffInfo.role === "lecturer" || staffInfo.role === "super_admin",
    },
  ].filter((item) => item.visible);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]">
      {/* الشريط العلوي لبوابة الكادر */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-base tracking-tight truncate">
                  UniFlow Staff
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] border border-[#D97706]/25">
                  {getRoleLabelAr(staffInfo.role)}
                </span>
              </div>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">
                {staffInfo.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* الصلاحية المزدوجة الحصرية لـ super_admin للدخول لواجهة الطالب (تُخفى في وضع بوابة الكادر المستقلة staff) */}
            {staffInfo.role === "super_admin" && !isStaffMode() && (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                <GraduationCap className="w-4 h-4" />
                <span className="hidden sm:inline">واجهة الطالب</span>
              </Link>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] transition-colors"
              aria-label="تبديل المظهر"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-[#F59E0B]" />
              ) : (
                <Moon className="w-4 h-4 text-[#1E40AF]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-semibold hover:bg-rose-500/15 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>

        {/* شريط التنقل الداخلي لبوابة الكادر */}
        {navItems.length > 1 && (
          <div className="border-t border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0F172A]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2 overflow-x-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors ${
                      active
                        ? "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6] dark:border-[#3B82F6]/30"
                        : "border-transparent text-[#475569] dark:text-[#94A3B8] hover:bg-white dark:hover:bg-[#131C31]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* محتوى اللوحة */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1E40AF] dark:text-[#3B82F6] mb-1">
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>نظام الحضور والغياب الجامعي — بوابة التشغيل الآمنة</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              {title}
            </h1>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
              {subtitle}
            </p>
          </div>

          <div className="inline-flex items-center gap-2 self-start px-3 py-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {staffInfo.mfaVerified
                ? "محمي بالمصادقة الثنائية (MFA AAL2)"
                : "جلسة كادر موثّقة"}
            </span>
          </div>
        </div>

        {idleWarningSecs !== null && (
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-2">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              تنبيه أمان: سيتم تسجيل خروجك تلقائياً خلال {idleWarningSecs} ثانية بسبب الخمول (30 دقيقة). حرّك المؤشر أو انقر في الصفحة للمتابعة.
            </span>
          </div>
        )}

        {children(staffInfo)}
      </main>
    </div>
  );
}
