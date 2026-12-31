"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  IdCard,
  KeyRound,
  Lock,
  Moon,
  Sparkles,
  Sun,
  User,
  WifiOff,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DEMO_PREVIEW_COOKIE, isSupabaseConfigured } from "@/lib/supabase/config";
import { useUniFlow } from "@/context/UniFlowContext";
import { validateQuadrupleName } from "@/lib/validation";
import {
  cleanAcademicId,
  isAcademicId,
  parseStudentIdentifier,
  STUDENT_UNIVERSITY_DOMAIN,
  translateAuthErrorAr,
} from "@/lib/attendance-auth";
import { getOrCreateDeviceId } from "@/lib/device-id";
import { setExplicitSignOutFlag } from "@/lib/supabase-storage";
import { resolveApiEndpoint } from "@/lib/capacitor-native";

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
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [studentGroup, setStudentGroup] = useState<"A" | "B">("A");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unactivatedId, setUnactivatedId] = useState<string | null>(null);
  const [isOfflineError, setIsOfflineError] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const cleanedDigits = cleanAcademicId(identifier);
  const looksLikeAcademicId =
    mode === "signin" &&
    !identifier.includes("@") &&
    isAcademicId(cleanedDigits);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setUnactivatedId(null);
    setIsOfflineError(false);

    if (!supabaseReady) {
      setErrorMsg("لم يتم ربط مفاتيح Supabase في ملف .env.local بعد.");
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOfflineError(true);
      setErrorMsg(
        "لا يوجد اتصال بالإنترنت حالياً. تحقق من الشبكة ثم حاول تسجيل الدخول مرة أخرى."
      );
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

      const parsedSignup = parseStudentIdentifier(identifier);
      if (!parsedSignup) {
        setErrorMsg("يرجى إدخال بريد إلكتروني صحيح أو رقم أكاديمي من 12 رقماً.");
        return;
      }

      setLoading(true);
      try {
        const { data, error } = await supabase.auth.signUp({
          email: parsedSignup.email,
          password,
          options: {
            data: {
              full_name: nameCheck.normalized,
              student_group: studentGroup,
              ...(parsedSignup.academicId
                ? { academic_id: parsedSignup.academicId }
                : {}),
            },
          },
        });
        if (error) {
          setErrorMsg(translateAuthErrorAr(error));
          return;
        }
        if (data.session) {
          await setExplicitSignOutFlag(false);
          await refreshAll();
          router.push("/");
          router.refresh();
        } else {
          setInfoMsg(
            "تم إنشاء الحساب! راجع بريدك الإلكتروني لتأكيد الحساب ثم سجّل الدخول."
          );
          setMode("signin");
        }
      } catch (err) {
        setErrorMsg(translateAuthErrorAr(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === "forgot") {
      const parsedForgot = parseStudentIdentifier(identifier);
      if (!parsedForgot) {
        setErrorMsg("يرجى إدخال الرقم الأكاديمي (12 رقماً) أو البريد الإلكتروني أولاً.");
        return;
      }
      setLoading(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(
          parsedForgot.email,
          {
            redirectTo: "https://uniflow-blond.vercel.app/reset-password",
          }
        );
        if (error) {
          setErrorMsg(translateAuthErrorAr(error));
          return;
        }
        setInfoMsg(
          "تم إرسال رابط استعادة كلمة السر بنجاح! يرجى تفقد بريدك الإلكتروني ومجلد الرسائل غير المرغوب فيها (Spam) لفتح الرابط."
        );
      } catch (err) {
        setErrorMsg(translateAuthErrorAr(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    // --- تسجيل الدخول (بوابة الطلاب: يدعم الرقم الأكاديمي 12 رقماً أو البريد الإلكتروني) ---
    const parsed = parseStudentIdentifier(identifier);
    if (!parsed) {
      setErrorMsg(
        "يرجى إدخال رقم أكاديمي صحيح مكوّن من 12 رقماً، أو بريد إلكتروني صالح."
      );
      return;
    }

    setLoading(true);
    try {
      if (parsed.kind === "academic_id" && parsed.academicId) {
        const deviceId = await getOrCreateDeviceId();
        let fallbackToDirectEmail = false;

        try {
          const res = await fetch(
            resolveApiEndpoint("/api/auth/academic-login"),
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                academicId: parsed.academicId,
                password,
                deviceId,
              }),
            }
          );

          const payload = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            code?: string;
            error?: string;
            session?: { access_token: string; refresh_token: string };
          };

          if (res.ok && payload.ok && payload.session) {
            const { error: setSessionError } = await supabase.auth.setSession({
              access_token: payload.session.access_token,
              refresh_token: payload.session.refresh_token,
            });
            if (setSessionError) {
              setErrorMsg(translateAuthErrorAr(setSessionError));
              return;
            }
            await setExplicitSignOutFlag(false);
            await refreshAll();
            router.push("/");
            router.refresh();
            return;
          }

          if (res.status === 403 && payload.code === "ACCOUNT_NOT_ACTIVATED") {
            setUnactivatedId(parsed.academicId);
            setErrorMsg(
              payload.error ??
                "حسابك غير مفعّل بعد. يرجى تفعيل الحساب لأول مرة أولاً."
            );
            return;
          }

          if (res.status === 503 && payload.code === "SERVER_UNCONFIGURED") {
            fallbackToDirectEmail = true;
          } else if (res.status === 401 || res.status === 429 || res.status === 400) {
            setErrorMsg(
              payload.error ??
                "كلمة المرور أو الرقم الأكاديمي غير صحيح. تأكد من بياناتك وحاول مجدداً."
            );
            return;
          } else {
            fallbackToDirectEmail = true;
          }
        } catch {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            setIsOfflineError(true);
            setErrorMsg(translateAuthErrorAr(new Error("network offline")));
            return;
          }
          fallbackToDirectEmail = true;
        }

        if (fallbackToDirectEmail) {
          const { error } = await supabase.auth.signInWithPassword({
            email: parsed.email,
            password,
          });
          if (error) {
            const msgLower = (error.message ?? "").toLowerCase();
            if (msgLower.includes("email not confirmed")) {
              setUnactivatedId(parsed.academicId);
            }
            setErrorMsg(translateAuthErrorAr(error));
            return;
          }
          await setExplicitSignOutFlag(false);
          await refreshAll();
          router.push("/");
          router.refresh();
        }
        return;
      }

      // تسجيل الدخول بالبريد الإلكتروني مباشرة (يحافظ على توافق حسابات Gmail الحالية)
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.email,
        password,
      });

      if (error) {
        const msgLower = (error.message ?? "").toLowerCase();
        if (
          msgLower.includes("fetch") ||
          msgLower.includes("network") ||
          error.name === "AuthRetryableFetchError"
        ) {
          setIsOfflineError(true);
        }
        setErrorMsg(translateAuthErrorAr(error));
        return;
      }

      await setExplicitSignOutFlag(false);
      await refreshAll();
      router.push("/");
      router.refresh();
    } catch (err) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOfflineError(true);
      }
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEnterDemoPreview = async () => {
    if (supabaseReady) return;
    document.cookie = `${DEMO_PREVIEW_COOKIE}=1; path=/; max-age=86400; SameSite=Lax`;
    await setExplicitSignOutFlag(false);
    await refreshAll();
    router.push("/");
    router.refresh();
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-[#F5F7FA] dark:bg-[#0B1120] relative overflow-hidden">
      <div className="w-full max-w-md relative z-10 space-y-5">
        {/* شريط علوي بسيط */}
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
                بوابة الطلاب • إدارة الحياة الجامعية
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

        {/* بطاقة تسجيل الدخول */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 sm:p-7">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              {mode === "signin"
                ? "تسجيل الدخول لحسابك"
                : mode === "signup"
                  ? "إنشاء حساب طالب جديد"
                  : "استعادة كلمة السر"}
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
              {mode === "forgot"
                ? "أدخل الرقم الأكاديمي أو البريد الإلكتروني وسنرسل لك رابطاً آمناً لتعيين كلمة مرور جديدة."
                : "سجّل الدخول بالرقم الأكاديمي (12 رقماً) أو ببريدك الإلكتروني."}
            </p>
          </div>

          {/* تبديل تسجيل الدخول / حساب جديد */}
          {mode !== "forgot" ? (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setUnactivatedId(null);
                  setIsOfflineError(false);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                  mode === "signin"
                    ? "bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] border border-[#E2E8F0] dark:border-[#1E293B]"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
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
                  setUnactivatedId(null);
                  setIsOfflineError(false);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                  mode === "signup"
                    ? "bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] border border-[#E2E8F0] dark:border-[#1E293B]"
                    : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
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
                setUnactivatedId(null);
                setIsOfflineError(false);
              }}
              className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB]"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة لتسجيل الدخول</span>
            </button>
          )}

          {errorMsg && (
            <div
              className={`mb-4 p-3 rounded-xl border text-xs flex flex-col gap-2 ${
                isOfflineError
                  ? "bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border-[#D97706]/30 dark:border-[#F59E0B]/30 text-[#92400E] dark:text-[#F59E0B]"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300"
              }`}
            >
              <div className="flex items-start gap-2">
                {isOfflineError ? (
                  <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
              {unactivatedId && (
                <Link
                  href={`/activate?id=${encodeURIComponent(unactivatedId)}`}
                  className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E40AF] dark:bg-[#3B82F6] text-white font-semibold text-[11px] hover:opacity-90 transition-opacity"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>الانتقال لتفعيل الحساب الآن</span>
                </Link>
              )}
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
                  <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                    الاسم الرباعي الكامل
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="مثال: أحمد محمد عبد الله الحسن"
                      className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] transition-colors"
                    />
                  </div>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-1">
                    اكتب 4 أسماء على الأقل (مثال: عبد الله محمد علي صالح) بدون أرقام أو رموز.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                    المجموعة الدراسية
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setStudentGroup("A")}
                      className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                        studentGroup === "A"
                          ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                      }`}
                    >
                      مجموعة A
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentGroup("B")}
                      className={`py-2 rounded-xl border text-xs font-bold transition-colors ${
                        studentGroup === "B"
                          ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
                      }`}
                    >
                      مجموعة B
                    </button>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                الرقم الأكاديمي (12 رقماً) أو البريد الإلكتروني
              </label>
              <div className="relative">
                <IdCard className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="email"
                  autoComplete="username"
                  required
                  dir="ltr"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="202530100072 أو student@gmail.com"
                  className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] transition-colors text-left"
                />
              </div>
              {looksLikeAcademicId && (
                <p className="text-[11px] text-[#1E40AF] dark:text-[#60A5FA] mt-1.5 font-medium">
                  سيتم التحقق تلقائياً عبر البريد الجامعي{" "}
                  <span dir="ltr" className="font-mono">
                    {cleanedDigits}@{STUDENT_UNIVERSITY_DOMAIN}
                  </span>{" "}
                  أو البريد المرتبط بحسابك.
                </p>
              )}
            </div>

            {mode !== "forgot" && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
                    كلمة المرور
                  </label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setUnactivatedId(null);
                      }}
                      className="text-[11px] font-semibold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB] transition-colors"
                    >
                      نسيت كلمة السر؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    autoComplete={
                      mode === "signin" ? "current-password" : "new-password"
                    }
                    required
                    minLength={6}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] transition-colors text-left"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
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

          {/* رابط تفعيل الحساب الهجين لأول مرة */}
          {mode === "signin" && (
            <div className="mt-5 pt-4 border-t border-[#E2E8F0] dark:border-[#1E293B]">
              <Link
                href="/activate"
                className="w-full py-2.5 px-4 rounded-xl border border-[#D97706]/35 dark:border-[#F59E0B]/35 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] hover:opacity-90 text-[#92400E] dark:text-[#F59E0B] text-xs font-bold flex items-center justify-center gap-2 transition-opacity"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>تفعيل الحساب الجامعي لأول مرة (بالرقم الأكاديمي)</span>
              </Link>
            </div>
          )}

          {!supabaseReady && (
            <div className="mt-5 pt-5 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-3">
              <div className="p-3 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-xs text-[#92400E] dark:text-[#F59E0B] leading-relaxed">
                <strong>تنبيه الإعداد:</strong> متغيرات{" "}
                <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> غير مضبوطة
                بعد. يمكنك معاينة النظام محلياً الآن أو إضافة مفاتيح Supabase في{" "}
                <code className="font-mono">.env.local</code>.
              </div>
              <button
                type="button"
                onClick={() => void handleEnterDemoPreview()}
                className="w-full py-2.5 px-4 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 text-[#1E40AF] dark:text-[#3B82F6] text-xs font-semibold flex items-center justify-center gap-2 transition-opacity"
              >
                <GraduationCap className="w-4 h-4" />
                <span>الدخول بوضع المعاينة المحلي (Demo Preview)</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
