"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  IdCard,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useUniFlow } from "@/context/UniFlowContext";
import {
  ACADEMIC_ID_REGEX,
  buildUniversityEmail,
  cleanAcademicId,
  translateAuthErrorAr,
} from "@/lib/attendance-auth";
import { getOrCreateDeviceId } from "@/lib/device-id";
import { setExplicitSignOutFlag } from "@/lib/supabase-storage";
import { resolveApiEndpoint } from "@/lib/capacitor-native";

type ActivationStep = "check" | "activate";
type ActivationMethod = "otp" | "code";

export default function ActivateAccountPage() {
  const router = useRouter();
  const { theme, toggleTheme, refreshAll } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();

  const [step, setStep] = useState<ActivationStep>("check");
  const [method, setMethod] = useState<ActivationMethod>("code");

  const [academicId, setAcademicId] = useState(() => {
    if (typeof window === "undefined") return "";
    const params = new URLSearchParams(window.location.search);
    const idParam = cleanAcademicId(params.get("id") ?? "");
    return ACADEMIC_ID_REGEX.test(idParam) ? idParam : "";
  });
  const [hasCoordinatorCode, setHasCoordinatorCode] = useState(false);

  // OTP flow state
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");

  // Coordinator code flow state
  const [coordinatorCode, setCoordinatorCode] = useState("");
  const [recoveryEmail, setRecoveryEmail] = useState("");

  // Shared new password fields
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [alreadyActivated, setAlreadyActivated] = useState(false);

  const normalizedId = cleanAcademicId(academicId);
  const universityEmail = ACADEMIC_ID_REGEX.test(normalizedId)
    ? buildUniversityEmail(normalizedId)
    : "";

  const handleCheckRoster = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setAlreadyActivated(false);

    if (!ACADEMIC_ID_REGEX.test(normalizedId)) {
      setErrorMsg("يرجى إدخال رقم أكاديمي صحيح مكوّن من 12 رقماً.");
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setErrorMsg("لا يوجد اتصال بالإنترنت. يرجى الاتصال بالشبكة لإتمام التفعيل.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(resolveApiEndpoint("/api/auth/check-roster"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ academicId: normalizedId }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        eligible?: boolean;
        isActivated?: boolean;
        hasCoordinatorCode?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.error ?? "تعذر التحقق من الرقم الأكاديمي حالياً.");
        return;
      }

      if (!data.eligible) {
        setErrorMsg(
          "هذا الرقم الأكاديمي غير مسجّل في كشوفات الطلبة حالياً. يرجى مراجعة منسق التخصص."
        );
        return;
      }

      if (data.isActivated) {
        setAlreadyActivated(true);
        setInfoMsg(
          "حسابك مفعّل مسبقاً! يمكنك تسجيل الدخول مباشرة برقمك الأكاديمي وكلمة المرور."
        );
        return;
      }

      setHasCoordinatorCode(Boolean(data.hasCoordinatorCode));
      setMethod("code");
      setStep("activate");
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const validatePasswords = (): string | null => {
    const cleanPassword = password.trim();
    const cleanConfirm = confirmPassword.trim();
    if (cleanPassword.length < 8) {
      return "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.";
    }
    if (!/[A-Za-z]/.test(cleanPassword) || !/\d/.test(cleanPassword)) {
      return "يجب أن تحتوي كلمة المرور على حروف إنجليزية وأرقام معاً.";
    }
    if (cleanPassword !== cleanConfirm) {
      return "كلمتا المرور غير متطابقتين.";
    }
    return null;
  };

  const handleSendOtp = async () => {
    setErrorMsg(null);
    setInfoMsg(null);

    if (!supabaseReady) {
      setErrorMsg("إعدادات Supabase غير مكتملة.");
      return;
    }
    const supabase = createClient();
    if (!supabase) return;

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: universityEmail,
        options: {
          shouldCreateUser: true,
        },
      });
      if (error) {
        setErrorMsg(translateAuthErrorAr(error));
        return;
      }
      setOtpSent(true);
      setInfoMsg(
        `تم إرسال رمز التحقق (OTP) إلى بريدك الجامعي ${universityEmail}. تفقد صندوق الوارد وأدخل الرمز أدناه.`
      );
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtpAndActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanToken = cleanAcademicId(otpCode);
    if (cleanToken.length < 6) {
      setErrorMsg("يرجى إدخال رمز التحقق المرسل إلى بريدك الجامعي.");
      return;
    }

    const pwdErr = validatePasswords();
    if (pwdErr) {
      setErrorMsg(pwdErr);
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    setLoading(true);
    try {
      const { data: verifyData, error: verifyErr } =
        await supabase.auth.verifyOtp({
          email: universityEmail,
          token: cleanToken,
          type: "email",
        });

      if (verifyErr || !verifyData.session) {
        setErrorMsg(translateAuthErrorAr(verifyErr));
        return;
      }

      const cleanPassword = password.trim();
      const { error: pwdUpdateErr } = await supabase.auth.updateUser({
        password: cleanPassword,
      });
      if (pwdUpdateErr) {
        setErrorMsg(translateAuthErrorAr(pwdUpdateErr));
        return;
      }

      const deviceId = await getOrCreateDeviceId();
      const completeRes = await fetch(
        resolveApiEndpoint("/api/auth/complete-otp-activation"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${verifyData.session.access_token}`,
          },
          body: JSON.stringify({
            academicId: normalizedId,
            deviceId,
          }),
        }
      );

      const completeData = (await completeRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!completeRes.ok || !completeData.ok) {
        setErrorMsg(
          completeData.error ??
            "تم التحقق من البريد ولكن تعذر إكمال ربط الحساب. تواصل مع المنسق."
        );
        return;
      }

      await setExplicitSignOutFlag(false);
      await refreshAll();
      router.replace("/");
      router.refresh();
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleActivateWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedCode = coordinatorCode.replace(/[\s-]+/g, "").trim();
    if (trimmedCode.length !== 6) {
      setErrorMsg("كود المنسق المؤقت يجب أن يتكون من 6 خانات.");
      return;
    }

    const pwdErr = validatePasswords();
    if (pwdErr) {
      setErrorMsg(pwdErr);
      return;
    }

    const cleanPassword = password.trim();
    setLoading(true);
    try {
      const deviceId = await getOrCreateDeviceId();
      const res = await fetch(
        resolveApiEndpoint("/api/auth/activate-with-code"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            academicId: normalizedId,
            activationCode: trimmedCode,
            password: cleanPassword,
            recoveryEmail: recoveryEmail.trim() || undefined,
            deviceId,
          }),
        }
      );

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        email?: string;
        error?: string;
        message?: string;
      };

      if (!res.ok || !payload.ok) {
        setErrorMsg(
          payload.error ??
            `تعذر تفعيل الحساب (HTTP ${res.status}). تحقق من الكود وحاول مرة أخرى.`
        );
        return;
      }

      // تسجيل الدخول الفوري بعد التفعيل الناجح
      const supabase = createClient();
      if (supabase && payload.email) {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: payload.email,
          password: cleanPassword,
        });
        if (!signInErr) {
          await setExplicitSignOutFlag(false);
          await refreshAll();
          router.replace("/");
          router.refresh();
          return;
        }
        setAlreadyActivated(true);
        setInfoMsg(
          "تم تفعيل حسابك بنجاح! لكن تعذر تسجيل الدخول التلقائي؛ اضغط على «تسجيل الدخول الآن» للدخول برقمك الأكاديمي وكلمة المرور الجديدة."
        );
        setErrorMsg(translateAuthErrorAr(signInErr));
        return;
      }

      setInfoMsg(
        payload.message ??
          "تم تفعيل حسابك بنجاح! يمكنك الآن تسجيل الدخول برقمك الأكاديمي."
      );
      router.replace("/login");
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-[#F5F7FA] dark:bg-[#0B1120]">
      <div className="w-full max-w-md space-y-5">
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
                تفعيل الحساب الجامعي لأول مرة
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

        {/* بطاقة التفعيل الهجين */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB]"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة لتسجيل الدخول</span>
            </Link>

            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
              {step === "check" ? "الخطوة 1 من 2" : "الخطوة 2 من 2"}
            </span>
          </div>

          <div>
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              {step === "check"
                ? "التحقق من الرقم الأكاديمي"
                : "اختر طريقة تفعيل حسابك"}
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 leading-relaxed">
              {step === "check"
                ? "أدخل رقمك الأكاديمي المكوّن من 12 رقماً للتحقق من أهليتك في كشوفات الكلية دون كشف أي بيانات شخصية."
                : "أدخل كود التفعيل المؤقت الصادر من منسق التخصص لتفعيل حسابك فوراً بدون الحاجة للبريد الجامعي، أو استخدم خيار OTP إن كان بريدك الجامعي مفعّلاً لديك."}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex flex-col gap-2 leading-relaxed">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
              {alreadyActivated && (
                <Link
                  href="/login"
                  className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E40AF] dark:bg-[#3B82F6] text-white font-semibold text-[11px]"
                >
                  <span>تسجيل الدخول الآن</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          )}

          {step === "check" ? (
            <form onSubmit={handleCheckRoster} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  الرقم الأكاديمي (12 رقماً)
                </label>
                <div className="relative">
                  <IdCard className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={14}
                    dir="ltr"
                    value={academicId}
                    onChange={(e) => setAcademicId(e.target.value)}
                    placeholder="202530100072"
                    className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm font-mono outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] transition-colors text-left"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>{loading ? "جارٍ التحقق..." : "التحقق والمتابعة"}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {/* شارة الرقم الأكاديمي المؤكد */}
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
                <div className="flex items-center gap-2 text-xs">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-mono font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    {normalizedId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep("check");
                    setOtpSent(false);
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="text-[11px] font-semibold text-[#1E40AF] dark:text-[#3B82F6] hover:underline"
                >
                  تغيير الرقم
                </button>
              </div>

              {/* اختيار طريقة التفعيل الهجين — كود المنسق أولاً بشكل افتراضي */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => {
                    setMethod("code");
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                    method === "code"
                      ? "bg-white dark:bg-[#131C31] text-[#D97706] dark:text-[#F59E0B] border border-[#E2E8F0] dark:border-[#1E293B]"
                      : "text-[#475569] dark:text-[#94A3B8]"
                  }`}
                >
                  كود المنسق المؤقت
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMethod("otp");
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                    method === "otp"
                      ? "bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] border border-[#E2E8F0] dark:border-[#1E293B]"
                      : "text-[#475569] dark:text-[#94A3B8]"
                  }`}
                >
                  البريد الجامعي (OTP)
                </button>
              </div>

              {method === "otp" ? (
                <div className="space-y-4">
                  <div className="p-3 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-[11px] text-[#92400E] dark:text-[#F59E0B] leading-relaxed flex flex-col gap-2">
                    <span>
                      ملاحظة لطلاب المستوى الأول: إذا لم يكن لديك وصول إلى البريد الجامعي بعد، استخدم خيار «كود المنسق المؤقت» للتفعيل الفوري دون الحاجة للبريد الإلكتروني.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMethod("code");
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="self-start text-[11px] font-bold underline"
                    >
                      الانتقال إلى التفعيل بكود المنسق المؤقت
                    </button>
                  </div>

                  <div className="p-3 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.12)] border border-[#BFDBFE] dark:border-[#3B82F6]/30 text-xs text-[#1E40AF] dark:text-[#93C5FD] leading-relaxed">
                    سيُرسل رمز التحقق إلى بريدك الجامعي الرسمي:{" "}
                    <span dir="ltr" className="font-mono font-bold block mt-1">
                      {universityEmail}
                    </span>
                  </div>

                  {!otpSent ? (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleSendOtp()}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      <Mail className="w-4 h-4" />
                      <span>
                        {loading ? "جارٍ الإرسال..." : "إرسال رمز التحقق (OTP)"}
                      </span>
                    </button>
                  ) : (
                    <form
                      onSubmit={handleVerifyOtpAndActivate}
                      className="space-y-3.5"
                    >
                      <div>
                        <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                          رمز التحقق المرسل للبريد (6 أرقام)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          dir="ltr"
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                          placeholder="123456"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm font-mono tracking-widest text-center outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                          تعيين كلمة مرور قوية
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="password"
                            required
                            minLength={8}
                            dir="ltr"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="8 أحرف وأرقام على الأقل"
                            className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-sm text-left outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                          تأكيد كلمة المرور
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="password"
                            required
                            minLength={8}
                            dir="ltr"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="أعد إدخال كلمة المرور"
                            className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-sm text-left outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        <span>
                          {loading ? "جارٍ التفعيل..." : "تأكيد الرمز وتفعيل الحساب"}
                        </span>
                        <ArrowLeft className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleSendOtp()}
                        className="w-full text-center text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
                      >
                        إعادة إرسال رمز التحقق
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <form onSubmit={handleActivateWithCode} className="space-y-3.5">
                  {!hasCoordinatorCode && (
                    <div className="p-3 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] border border-[#D97706]/30 dark:border-[#F59E0B]/30 text-[11px] text-[#92400E] dark:text-[#F59E0B] leading-relaxed">
                      ملاحظة: لم يتم إصدار كود تفعيل مؤقت لهذا الرقم بعد. يرجى التواصل مع منسق التخصص لإصدار كود من 6 خانات وتفعيل حسابك فوراً بدون بريد جامعي.
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                      كود التفعيل المؤقت (6 خانات)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B] absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        maxLength={8}
                        dir="ltr"
                        value={coordinatorCode}
                        onChange={(e) => setCoordinatorCode(e.target.value.toUpperCase())}
                        placeholder="A1B2C3"
                        className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm font-mono tracking-widest uppercase text-left outline-none focus:border-[#D97706] dark:focus:border-[#F59E0B]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                      كلمة المرور الجديدة (8 أحرف وأرقام على الأقل)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={8}
                        dir="ltr"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-sm text-left outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                      تأكيد كلمة المرور
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={8}
                        dir="ltr"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-sm text-left outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                      بريد استرداد إلكتروني (اختياري)
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        dir="ltr"
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        placeholder="name@gmail.com"
                        className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-sm text-left outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                      />
                    </div>
                  </div>

                  <div className="flex items-start gap-2 p-2.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    <Smartphone className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6] shrink-0 mt-0.5" />
                    <span>
                      سيتم ربط هذا الجهاز تلقائياً بحسابك لضمان أمان التحضير الجامعي.
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>
                      {loading ? "جارٍ التفعيل..." : "تفعيل الحساب وربط الجهاز"}
                    </span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
