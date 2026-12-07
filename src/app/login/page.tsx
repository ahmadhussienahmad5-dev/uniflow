"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DEMO_PREVIEW_COOKIE, isSupabaseConfigured } from "@/lib/supabase/config";
import { useUniFlow } from "@/context/UniFlowContext";
import { validateQuadrupleName } from "@/lib/validation";

export default function LoginPage() {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, toggleTheme, refreshAll, userId, isLoading } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();

  useEffect(() => {
    if (!isLoading && userId && pathname === "/login") {
      router.replace("/");
    }
  }, [isLoading, pathname, router, userId]);

  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [studentGroup, setStudentGroup] = useState<"A" | "B">("A");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!supabaseReady) {
      setErrorMsg("لم يتم ربط مفاتيح Supabase في ملف .env.local بعد.");
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    if (mode === "signup") {
      const nameCheck = validateQuadrupleName(fullName);
      if (!nameCheck.valid) {
        setErrorMsg(
          nameCheck.error ?? "يرجى كتابة الاسم الرباعي كاملاً (4 أسماء على الأقل)"
        );
        return;
      }

      setLoading(true);
      try {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: nameCheck.normalized,
              student_group: studentGroup,
            },
          },
        });
        if (error) {
          setErrorMsg(error.message || "تعذر إنشاء الحساب.");
          return;
        }
        if (data.session) {
          await refreshAll();
          router.push("/");
          router.refresh();
        } else {
          setInfoMsg(
            "تم إنشاء الحساب! راجع بريدك الإلكتروني لتأكيد الحساب ثم سجّل الدخول."
          );
          setMode("signin");
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === "forgot") {
      const targetEmail = email.trim();
      if (!targetEmail) {
        setErrorMsg("يرجى إدخال البريد الإلكتروني أولاً.");
        return;
      }
      setLoading(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
          redirectTo: "https://uniflow-blond.vercel.app/reset-password",
        });
        if (error) {
          setErrorMsg(error.message || "تعذر إرسال رابط استعادة كلمة السر.");
          return;
        }
        setInfoMsg(
          "تم إرسال رابط استعادة كلمة السر بنجاح! يرجى تفقد بريدك الإلكتروني ومجلد الرسائل غير المرغوب فيها (Spam) لفتح الرابط."
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setErrorMsg("تعذر تسجيل الدخول: تأكد من البريد الإلكتروني وكلمة المرور.");
        return;
      }
      await refreshAll();
      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  const handleEnterDemoPreview = async () => {
    if (supabaseReady) return;
    document.cookie = `${DEMO_PREVIEW_COOKIE}=1; path=/; max-age=86400; SameSite=Lax`;
    await refreshAll();
    router.push("/");
    router.refresh();
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-[#F4F7FB] dark:bg-[#08090F] relative overflow-hidden">
      {/* خلفية إضاءة خفيفة */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[320px] rounded-full bg-indigo-600/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-[380px] h-[240px] rounded-full bg-violet-600/15 blur-[110px]" />

      <div className="w-full max-w-md relative z-10 space-y-5">
        {/* شريط علوي بسيط */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl gradient-accent-bg flex items-center justify-center text-white shadow-lg shadow-indigo-600/25">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">UniFlow</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                منصة إدارة الحياة الجامعية
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="p-2.5 rounded-xl border glass-card text-slate-600 dark:text-slate-300 hover:border-indigo-500/40 transition-colors"
            aria-label="تبديل المظهر"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-500" />
            )}
          </button>
        </div>

        {/* بطاقة تسجيل الدخول */}
        <div className="rounded-3xl border glass-card p-6 sm:p-7 shadow-2xl">
          <div className="mb-5">
            <h2 className="text-lg font-bold">
              {mode === "signin"
                ? "تسجيل الدخول لحسابك"
                : mode === "signup"
                  ? "إنشاء حساب طالب جديد"
                  : "استعادة كلمة السر"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {mode === "forgot"
                ? "أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لتعيين كلمة مرور جديدة."
                : "بياناتك محمية ومشفّرة عبر Supabase RLS ولا يراها غيرك."}
            </p>
          </div>

          {/* تبديل تسجيل الدخول / حساب جديد */}
          {mode !== "forgot" ? (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                  mode === "signin"
                    ? "bg-white dark:bg-[#161926] text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                  mode === "signup"
                    ? "bg-white dark:bg-[#161926] text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                حساب جديد
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-500 hover:text-indigo-400"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة لتسجيل الدخول</span>
            </button>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-xs flex items-start gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    الاسم الرباعي الكامل
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="مثال: أحمد محمد عبد الله الحسن"
                      className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 text-sm outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    اكتب 4 أسماء على الأقل (مثال: عبد الله محمد علي صالح) بدون أرقام أو رموز.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    المجموعة الدراسية
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setStudentGroup("A")}
                      className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                        studentGroup === "A"
                          ? "border-indigo-500 bg-indigo-500/15 text-indigo-500"
                          : "border-slate-200 dark:border-slate-800 text-slate-500"
                      }`}
                    >
                      مجموعة A
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentGroup("B")}
                      className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                        studentGroup === "B"
                          ? "border-indigo-500 bg-indigo-500/15 text-indigo-500"
                          : "border-slate-200 dark:border-slate-800 text-slate-500"
                      }`}
                    >
                      مجموعة B
                    </button>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                البريد الإلكتروني الجامعي أو الشخصي
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 text-sm outline-none focus:border-indigo-500 transition-colors text-left"
                />
              </div>
            </div>

            {mode !== "forgot" && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    كلمة المرور
                  </label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-[11px] font-semibold text-indigo-500 hover:text-indigo-400 transition-colors"
                    >
                      نسيت كلمة السر؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 text-sm outline-none focus:border-indigo-500 transition-colors text-left"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl gradient-accent-bg hover:opacity-95 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-opacity shadow-md shadow-indigo-600/20"
            >
              {mode === "forgot" && <KeyRound className="w-4 h-4" />}
              <span>
                {loading
                  ? "جارٍ المعالجة..."
                  : mode === "signin"
                    ? "دخول إلى UniFlow"
                    : mode === "signup"
                      ? "إنشاء الحساب"
                      : "إرسال رابط استعادة كلمة السر"}
              </span>
              {mode !== "forgot" && <ArrowLeft className="w-4 h-4" />}
            </button>
          </form>

          {!supabaseReady && (
            <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                <strong>تنبيه الإعداد:</strong> متغيرات{" "}
                <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> غير مضبوطة
                بعد. يمكنك معاينة النظام محلياً الآن أو إضافة مفاتيح Supabase في{" "}
                <code className="font-mono">.env.local</code>.
              </div>
              <button
                type="button"
                onClick={() => void handleEnterDemoPreview()}
                className="w-full py-2.5 px-4 rounded-xl border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>الدخول بوضع المعاينة المحلي (Demo Preview)</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
