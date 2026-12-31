"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Moon,
  ShieldAlert,
  Sun,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useUniFlow } from "@/context/UniFlowContext";
import { cleanAcademicId, translateAuthErrorAr } from "@/lib/attendance-auth";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { setExplicitSignOutFlag } from "@/lib/supabase-storage";

export default function ChangePasswordPage() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    theme,
    toggleTheme,
    userId,
    userEmail,
    academicId,
    mustChangePassword,
    isLoading,
    refreshAll,
    signOut,
  } = useUniFlow();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const inferredAcademicId =
    academicId ||
    (userEmail && userEmail.toLowerCase().endsWith("@student.ust.edu.ye")
      ? cleanAcademicId(userEmail.split("@")[0] ?? "")
      : null);

  useEffect(() => {
    if (isLoading) return;
    if (!userId) {
      if (pathname !== "/login") {
        router.replace("/login");
      }
      return;
    }
    if (!mustChangePassword && !successMsg && pathname === "/change-password") {
      router.replace("/");
    }
  }, [isLoading, mustChangePassword, pathname, router, successMsg, userId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanNew = newPassword.trim();
    const cleanConfirm = confirmPassword.trim();

    if (cleanNew.length < 6) {
      setErrorMsg("يجب أن لا تقل كلمة المرور الجديدة عن 6 خانات.");
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setErrorMsg("كلمتا المرور غير متطابقتين.");
      return;
    }

    if (
      inferredAcademicId &&
      (cleanNew === inferredAcademicId ||
        cleanAcademicId(cleanNew) === inferredAcademicId)
    ) {
      setErrorMsg(
        "يُمنع أن تطابق كلمة المرور الجديدة رقمك الأكاديمي. يرجى اختيار كلمة مرور خاصة بك."
      );
      return;
    }

    if (!isSupabaseConfigured()) {
      setErrorMsg("إعدادات Supabase غير متوفرة.");
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setErrorMsg(
        "لا يوجد اتصال بالإنترنت حالياً. يرجى الاتصال بالشبكة لإتمام تغيير كلمة المرور."
      );
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setErrorMsg("تعذر تهيئة عميل المصادقة.");
      return;
    }

    setSaving(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;

      if (!accessToken) {
        setErrorMsg("انتهت صلاحية جلستك. يرجى تسجيل الدخول مرة أخرى.");
        return;
      }

      const res = await fetch(resolveApiEndpoint("/api/auth/change-password"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          newPassword: cleanNew,
          confirmPassword: cleanConfirm,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        session?: { access_token: string; refresh_token: string } | null;
      };

      if (!res.ok || !payload.ok) {
        setErrorMsg(
          payload.error ??
            `تعذر تحديث كلمة المرور (HTTP ${res.status}). يرجى المحاولة مجدداً.`
        );
        return;
      }

      if (payload.session) {
        await supabase.auth.setSession({
          access_token: payload.session.access_token,
          refresh_token: payload.session.refresh_token,
        });
      } else {
        await supabase.auth.refreshSession().catch(() => undefined);
      }

      await setExplicitSignOutFlag(false);
      setSuccessMsg(
        payload.message ??
          "تم تعيين كلمة المرور الجديدة بنجاح! جارٍ نقلك إلى الصفحة الرئيسية..."
      );
      await refreshAll();
      router.replace("/");
      router.refresh();
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-[#F5F7FA] dark:bg-[#0B1120] relative overflow-hidden">
      <div className="w-full max-w-md relative z-10 space-y-5">
        {/* الترويسة */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                UniFlow
              </h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                تأمين حساب الطالب
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="p-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] transition-colors"
            aria-label="تبديل المظهر"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 text-[#F59E0B]" />
            ) : (
              <Moon className="w-4 h-4 text-[#1E40AF]" />
            )}
          </button>
        </div>

        {/* بطاقة تغيير كلمة المرور الإجبارية */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 sm:p-7 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#D97706] dark:text-[#F59E0B] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                تعيين كلمة مرور جديدة (إجباري)
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 leading-relaxed">
                لحماية حسابك الجامعي، يرجى تغيير كلمة المرور الافتراضية قبل المتابعة إلى UniFlow.
              </p>
            </div>
          </div>

          {inferredAcademicId && (
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-xs">
              <span className="text-[#475569] dark:text-[#94A3B8] font-medium">
                الرقم الأكاديمي
              </span>
              <span
                dir="ltr"
                className="font-mono font-bold text-[#0F172A] dark:text-[#F8FAFC]"
              >
                {inferredAcademicId}
              </span>
            </div>
          )}

          <div className="p-3 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.12)] border border-[#BFDBFE] dark:border-[#3B82F6]/30 text-[11px] text-[#1E40AF] dark:text-[#93C5FD] flex items-start gap-2 leading-relaxed">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              يجب أن تتكون كلمة المرور الجديدة من <strong>6 خانات على الأقل</strong>، ويُمنع أن تطابق رقمك الأكاديمي نفسه.
            </span>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-start gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                كلمة المرور الجديدة
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  dir="ltr"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="6 خانات على الأقل"
                  className="w-full ps-10 pe-10 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                  aria-label={showPassword ? "إخفاء" : "إظهار"}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                تأكيد كلمة المرور الجديدة
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  dir="ltr"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور الجديدة"
                  className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || Boolean(successMsg)}
              className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{saving ? "جارٍ الحفظ..." : "حفظ كلمة المرور والمتابعة"}</span>
            </button>
          </form>

          <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] flex justify-center">
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تسجيل الخروج والعودة لشاشة الدخول</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
