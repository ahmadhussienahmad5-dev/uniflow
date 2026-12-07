"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  Sun,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useUniFlow } from "@/context/UniFlowContext";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const exchangedRef = useRef(false);

  useEffect(() => {
    if (!supabaseReady) {
      setCheckingSession(false);
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setCheckingSession(false);
      return;
    }

    let active = true;

    const initRecovery = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const code = params.get("code");
        if (code && !exchangedRef.current) {
          exchangedRef.current = true;
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error && active) {
            setErrorMsg(
              "رابط الاستعادة غير صالح أو منتهي الصلاحية. اطلب رابطاً جديداً من شاشة تسجيل الدخول."
            );
          }
        }

        const { data } = await supabase.auth.getSession();
        if (active && data.session) {
          setHasRecoverySession(true);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || session) {
        setHasRecoverySession(true);
        setCheckingSession(false);
      }
    });

    void initRecovery();

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, [supabaseReady]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (password.length < 6) {
      setErrorMsg("يجب أن لا تقل كلمة المرور الجديدة عن 6 أحرف.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg("كلمتا المرور غير متطابقتين.");
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setErrorMsg("إعدادات Supabase غير متوفرة.");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMsg(
          error.message ||
            "تعذّر تحديث كلمة المرور. تأكد من صلاحية رابط الاستعادة أو أعد طلب رابط جديد."
        );
        return;
      }

      setSuccessMsg(
        "تم تحديث كلمة المرور بنجاح! جارٍ توجيهك إلى شاشة تسجيل الدخول..."
      );
      await supabase.auth.signOut().catch(() => undefined);
      window.setTimeout(() => {
        router.replace("/login");
        router.refresh();
      }, 1500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-[#F5F7FA] dark:bg-[#0B1120] relative overflow-hidden">
      <div className="w-full max-w-md relative z-10 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">UniFlow</h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                إعادة تعيين كلمة المرور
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

        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">تعيين كلمة مرور جديدة</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                اختر كلمة مرور قوية مكونة من 6 أحرف على الأقل.
              </p>
            </div>
          </div>

          {checkingSession ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
              <Loader2 className="w-4 h-4 animate-spin text-[#1E40AF] dark:text-[#3B82F6]" />
              <span>جارٍ التحقق من رابط الاستعادة...</span>
            </div>
          ) : (
            <>
              {!hasRecoverySession && !successMsg && (
                <div className="p-3 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-[#92400E] dark:text-[#F59E0B] text-xs leading-relaxed">
                  افتح هذه الصفحة من رابط استعادة كلمة السر المرسل لبريدك الإلكتروني. إذا انتهت صلاحيته، اطلب رابطاً جديداً من شاشة الدخول.
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-xs flex items-start gap-2">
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
                      required
                      minLength={6}
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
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
                      required
                      minLength={6}
                      dir="ltr"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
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
                  <span>{saving ? "جارٍ الحفظ..." : "حفظ كلمة المرور الجديدة"}</span>
                </button>
              </form>
            </>
          )}

          <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB]"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>الانتقال إلى تسجيل الدخول</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
