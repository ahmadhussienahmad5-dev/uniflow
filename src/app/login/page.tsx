"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  IdCard,
  Info,
  KeyRound,
  Lock,
  Moon,
  Sun,
  WifiOff,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DEMO_PREVIEW_COOKIE, isSupabaseConfigured } from "@/lib/supabase/config";
import { useUniFlow } from "@/context/UniFlowContext";
import {
  ACADEMIC_ID_REGEX,
  cleanAcademicId,
  isAcademicId,
  parseStudentIdentifier,
  STUDENT_UNIVERSITY_DOMAIN,
  translateAuthErrorAr,
} from "@/lib/attendance-auth";
import {
  consumeDeviceLockNotice,
  getDeviceLabel,
  getOrCreateDeviceId,
} from "@/lib/device-id";
import {
  clearSupabaseAuthStorage,
  setExplicitSignOutFlag,
} from "@/lib/supabase-storage";
import { resolveApiEndpoint } from "@/lib/capacitor-native";

export default function LoginPage() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    theme,
    toggleTheme,
    refreshAll,
    userId,
    mustChangePassword,
    isLoading,
  } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();

  useEffect(() => {
    if (!isLoading && userId && pathname === "/login") {
      router.replace(mustChangePassword ? "/change-password" : "/");
    }
  }, [isLoading, mustChangePassword, pathname, router, userId]);

  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() =>
    consumeDeviceLockNotice()
  );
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

    if (mode === "forgot") {
      const parsedForgot = parseStudentIdentifier(identifier);
      if (!parsedForgot) {
        setErrorMsg("يرجى إدخال بريد إلكتروني صحيح أولاً.");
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

    // --- تسجيل الدخول الموحّد للطلاب (يدعم التفعيل التلقائي لأول دخول بالرقم الأكاديمي + توافق حسابات Gmail) ---
    const parsed = parseStudentIdentifier(identifier);
    if (!parsed) {
      setErrorMsg(
        "يرجى إدخال رقم أكاديمي صحيح مكوّن من 12 رقماً، أو بريد إلكتروني صالح."
      );
      return;
    }

    setLoading(true);
    try {
      const [deviceId, deviceLabel] = await Promise.all([
        getOrCreateDeviceId(),
        getDeviceLabel(),
      ]);

      // توجيه البريد الجامعي `<12digits>@student.ust.edu.ye` أيضاً عبر academic-login لمنع أي تجاوز لقفل الجهاز
      const inferredAcademicIdFromEmail =
        parsed.kind === "email" &&
        parsed.email.endsWith(`@${STUDENT_UNIVERSITY_DOMAIN}`)
          ? cleanAcademicId(parsed.email.split("@")[0] ?? "")
          : null;
      const targetAcademicId =
        parsed.kind === "academic_id"
          ? parsed.academicId
          : inferredAcademicIdFromEmail &&
              ACADEMIC_ID_REGEX.test(inferredAcademicIdFromEmail)
            ? inferredAcademicIdFromEmail
            : null;

      if (targetAcademicId) {
        let fallbackToDirectEmail = false;

        try {
          const res = await fetch(
            resolveApiEndpoint("/api/auth/academic-login"),
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                academicId: targetAcademicId,
                password,
                deviceId,
                deviceLabel,
              }),
            }
          );

          const payload = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            code?: string;
            error?: string;
            mustChangePassword?: boolean;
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
            router.replace(payload.mustChangePassword ? "/change-password" : "/");
            router.refresh();
            return;
          }

          if (res.status === 503 && payload.code === "SERVER_UNCONFIGURED") {
            fallbackToDirectEmail = true;
          } else {
            setErrorMsg(
              payload.error ??
                `تعذر تسجيل الدخول عبر الخادم (HTTP ${res.status}). يرجى التحقق من البيانات والمحاولة مجدداً.`
            );
            return;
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
          const { data: fallbackData, error } =
            await supabase.auth.signInWithPassword({
              email: parsed.email,
              password,
            });
          if (error) {
            setErrorMsg(translateAuthErrorAr(error));
            return;
          }
          const needsChange =
            fallbackData.user?.user_metadata?.must_change_password === true;
          await setExplicitSignOutFlag(false);
          await refreshAll();
          router.replace(needsChange ? "/change-password" : "/");
          router.refresh();
        }
        return;
      }

      // تسجيل الدخول بالبريد الإلكتروني مباشرة (حسابات Gmail القائمة) مع فرض تحقق قفل الجهاز
      const { data: emailSignInData, error } =
        await supabase.auth.signInWithPassword({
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

      const accessToken = emailSignInData.session?.access_token;
      if (accessToken) {
        try {
          const verifyRes = await fetch(
            resolveApiEndpoint("/api/auth/verify-device"),
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`,
              },
              body: JSON.stringify({
                deviceId,
                deviceLabel,
                isFreshSignIn: true,
              }),
            }
          );
          if (verifyRes.status === 403 || verifyRes.status === 426) {
            const verifyPayload = (await verifyRes.json().catch(() => ({}))) as {
              error?: string;
            };
            await setExplicitSignOutFlag(true);
            await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
            await clearSupabaseAuthStorage().catch(() => undefined);
            setErrorMsg(
              verifyPayload.error ??
                "هذا الحساب مرتبط بجهاز آخر بالفعل. لأسباب أمنية لا يمكن الدخول من جهازين؛ إذا غيّرت جهازك تواصل مع المنسق لفك الارتباط."
            );
            return;
          }
        } catch {
          // Allow login if verify-device is transiently unreachable
        }
      }

      const needsChange =
        emailSignInData.user?.user_metadata?.must_change_password === true;
      await setExplicitSignOutFlag(false);
      await refreshAll();
      router.replace(needsChange ? "/change-password" : "/");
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

        {/* بطاقة تسجيل الدخول الموحّدة */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 sm:p-7">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              {mode === "signin" ? "تسجيل الدخول" : "استعادة كلمة السر"}
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
              {mode === "forgot"
                ? "أدخل بريدك الإلكتروني المربوط بحسابك لإرسال رابط استعادة كلمة السر."
                : "أدخل رقمك الأكاديمي (12 رقماً) وكلمة المرور للدخول إلى حسابك."}
            </p>
          </div>

          {mode === "forgot" && (
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setErrorMsg(null);
                setInfoMsg(null);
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
              className={`mb-4 p-3 rounded-xl border text-xs flex items-start gap-2 leading-relaxed ${
                isOfflineError
                  ? "bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border-[#D97706]/30 dark:border-[#F59E0B]/30 text-[#92400E] dark:text-[#F59E0B]"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300"
              }`}
            >
              {isOfflineError ? (
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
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
            {mode === "forgot" && (
              <div className="p-3 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-[11px] text-[#92400E] dark:text-[#F59E0B] leading-relaxed">
                إذا نسيت كلمة المرور ولم يكن لديك بريد إلكتروني مربوط بحسابك، تواصل مع منسق التخصص لإعادة تعيين كلمة مرورك إلى رقمك الأكاديمي فوراً.
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                {mode === "signin"
                  ? "الرقم الأكاديمي (12 رقماً)"
                  : "البريد الإلكتروني"}
              </label>
              <div className="relative">
                <IdCard className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode={mode === "signin" ? "text" : "email"}
                  autoComplete="username"
                  required
                  dir="ltr"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    mode === "signin" ? "202530100072" : "student@gmail.com"
                  }
                  className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] transition-colors text-left"
                />
              </div>
              {looksLikeAcademicId && (
                <p className="text-[11px] text-[#1E40AF] dark:text-[#60A5FA] mt-1.5 font-medium">
                  رقم أكاديمي صالح ({cleanedDigits}) — جاهز للدخول المباشر.
                </p>
              )}
            </div>

            {mode !== "forgot" && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
                    كلمة المرور
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-[11px] font-semibold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB] transition-colors"
                  >
                    نسيت كلمة السر؟
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    autoComplete="current-password"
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

            {mode === "signin" && (
              <div className="p-3 rounded-xl border border-[#D97706]/30 dark:border-[#F59E0B]/30 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] text-[#92400E] dark:text-[#F59E0B] text-xs flex items-start gap-2 leading-relaxed">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  للدخول لأول مرة: اكتب رقمك الأكاديمي في خانة الرقم الأكاديمي وفي خانة كلمة المرور معاً، وسيُطلب منك تغييرها فوراً.
                </span>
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
                  ? "جارٍ تسجيل الدخول..."
                  : mode === "signin"
                    ? "تسجيل الدخول"
                    : "إرسال رابط استعادة كلمة السر"}
              </span>
              {mode !== "forgot" && <ArrowLeft className="w-4 h-4" />}
            </button>
          </form>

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
