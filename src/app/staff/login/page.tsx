"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useUniFlow } from "@/context/UniFlowContext";
import {
  cleanAcademicId,
  getRoleLabelAr,
  getStaffDashboardPath,
  isStaffRole,
  requiresMfaForRole,
  translateAuthErrorAr,
  type StaffRole,
} from "@/lib/attendance-auth";
import { setExplicitSignOutFlag } from "@/lib/supabase-storage";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { isStudentMode } from "@/lib/app-mode";

type StaffAuthStage = "credentials" | "mfa-verify" | "mfa-enroll";

export default function StaffLoginPage() {
  const router = useRouter();
  const { theme, toggleTheme, refreshAll } = useUniFlow();
  const supabaseReady = isSupabaseConfigured();

  const [stage, setStage] = useState<StaffAuthStage>("credentials");
  const [resolvedRole, setResolvedRole] = useState<StaffRole | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // MFA TOTP state
  const [factorId, setFactorId] = useState<string>("");
  const [qrCodeSvg, setQrCodeSvg] = useState<string>("");
  const [totpSecret, setTotpSecret] = useState<string>("");
  const [totpCode, setTotpCode] = useState<string>("");
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [loading, setLoading] = useState(false);
  const [bootChecking, setBootChecking] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return params.get("suspended") === "1"
      ? "تم تجميد حسابك أمنياً بواسطة المشرف الأعلى وإنهاء جميع جلساتك. تواصل مع إدارة النظام."
      : null;
  });
  const [infoMsg, setInfoMsg] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return params.get("idle") === "1"
      ? "تم تسجيل خروجك تلقائياً لحماية الحساب بعد 30 دقيقة من الخمول. يرجى إعادة التحقق للمتابعة."
      : null;
  });

  const startTotpEnrollment = useCallback(async () => {
    const supabase = createClient();
    if (!supabase) return;

    setErrorMsg(null);
    setInfoMsg(null);

    const { data: factorsData } = await supabase.auth.mfa.listFactors();
    const unverifiedTotp = (factorsData?.all ?? []).filter(
      (f) => f.factor_type === "totp" && f.status === "unverified"
    );

    // تنظيف أي عوامل غير مكتملة سابقاً قبل تسجيل عامل جديد
    for (const stale of unverifiedTotp) {
      await supabase.auth.mfa.unenroll({ factorId: stale.id }).catch(() => undefined);
    }

    const { data: enrollData, error: enrollErr } =
      await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `UniFlow Staff (${new Date().toISOString().slice(0, 10)})`,
      });

    if (enrollErr || !enrollData) {
      setErrorMsg(
        enrollErr?.message ||
          "تعذر تهيئة إعداد التحقق بخطوتين (TOTP). تأكد من تفعيل MFA في إعدادات Supabase."
      );
      return;
    }

    setFactorId(enrollData.id);
    setQrCodeSvg(enrollData.totp.qr_code);
    setTotpSecret(enrollData.totp.secret);
    setTotpCode("");
    setStage("mfa-enroll");
    setInfoMsg(
      "امسح رمز الاستجابة السريعة (QR) بتطبيق المصادقة (Google Authenticator أو Microsoft Authenticator) ثم أدخل الرمز السداسي لتأكيد التفعيل."
    );
  }, []);

  const evaluateAuthenticatedStaff = useCallback(async () => {
    const supabase = createClient();
    if (!supabase) return false;

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const { data: roleRow } = await supabase
      .from("user_roles")
      .select("role, is_suspended")
      .eq("user_id", user.id)
      .maybeSingle();

    if (roleRow?.is_suspended === true) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      setErrorMsg(
        "تم تجميد حسابك أمنياً بواسطة المشرف الأعلى. تواصل مع الإدارة لاستعادة الصلاحية."
      );
      return true;
    }

    const role = roleRow?.role ?? null;
    if (!isStaffRole(role)) {
      setErrorMsg(
        "هذه البوابة مخصصة لأعضاء هيئة التدريس والمنسقين وإدارة النظام فقط."
      );
      router.replace("/");
      return true;
    }

    setResolvedRole(role);

    const { data: aalData } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const currentAal = aalData?.currentLevel ?? "aal1";
    const nextAal = aalData?.nextLevel ?? "aal1";

    const mustUseMfa =
      requiresMfaForRole(role) || nextAal === "aal2";

    if (!mustUseMfa || currentAal === "aal2") {
      // Record successful staff login + IP/User-Agent anomaly check on server
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (accessToken) {
        const guardRes = await fetch(resolveApiEndpoint("/api/staff/auth/guard"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            action: "record_success",
            email: user.email ?? "",
          }),
        }).catch(() => null);
        if (guardRes && guardRes.status === 403) {
          await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
          setErrorMsg(
            "تم تجميد حسابك أمنياً بواسطة المشرف الأعلى. لا يمكن إكمال الدخول."
          );
          return true;
        }
      }

      const target = getStaffDashboardPath(role) ?? "/staff/lecturer";
      await refreshAll();
      router.replace(target);
      router.refresh();
      return true;
    }

    // الحساب يتطلب MFA (coordinator / super_admin أو لديه عامل TOTP مفعّل)
    const { data: factorsData } = await supabase.auth.mfa.listFactors();
    const verifiedTotp = (factorsData?.totp ?? []).find(
      (f) => f.status === "verified"
    );

    if (verifiedTotp) {
      setFactorId(verifiedTotp.id);
      setTotpCode("");
      setStage("mfa-verify");
      setInfoMsg(
        "أدخل رمز التحقق السداسي من تطبيق المصادقة (Authenticator App) لإكمال الدخول."
      );
    } else {
      await startTotpEnrollment();
    }

    return true;
  }, [refreshAll, router, startTotpEnrollment]);

  // فحص الجلسة الحالية عند فتح /staff/login
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      if (!supabaseReady) {
        if (mounted) setBootChecking(false);
        return;
      }
      try {
        await evaluateAuthenticatedStaff();
      } finally {
        if (mounted) setBootChecking(false);
      }
    };
    void init();
    return () => {
      mounted = false;
    };
  }, [evaluateAuthenticatedStaff, supabaseReady]);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!supabaseReady) {
      setErrorMsg("إعدادات Supabase غير مكتملة.");
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setErrorMsg("لا يوجد اتصال بالإنترنت حالياً.");
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    const normalizedEmail = email.trim().toLowerCase();
    setLoading(true);
    try {
      // 1) Pre-check Anti-Takeover Lockout Guard (5 failed attempts -> 15 min lockout)
      const checkRes = await fetch(resolveApiEndpoint("/api/staff/auth/guard"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check", email: normalizedEmail }),
      }).catch(() => null);

      if (checkRes && checkRes.status === 429) {
        const lockJson = (await checkRes.json().catch(() => null)) as {
          error?: string;
        } | null;
        setErrorMsg(
          lockJson?.error ??
            "تم قفل تسجيل الدخول مؤقتاً لمدة 15 دقيقة بعد محاولات فاشلة متكررة."
        );
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        // Record failure & trigger lockout alert on 5th attempt
        const failRes = await fetch(resolveApiEndpoint("/api/staff/auth/guard"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "record_failure",
            email: normalizedEmail,
            reason: error.message,
          }),
        }).catch(() => null);

        const failJson = failRes
          ? ((await failRes.json().catch(() => null)) as {
              locked?: boolean;
              remainingAttempts?: number;
            } | null)
          : null;

        if (failJson?.locked) {
          setErrorMsg(
            "تم قفل تسجيل الدخول لمدة 15 دقيقة بعد 5 محاولات فاشلة متكررة وتوثيق المحاولة أمنياً."
          );
        } else if (
          typeof failJson?.remainingAttempts === "number" &&
          failJson.remainingAttempts <= 2
        ) {
          setErrorMsg(
            `${translateAuthErrorAr(error)} (متبقي ${failJson.remainingAttempts} محاولة قبل القفل المؤقت).`
          );
        } else {
          setErrorMsg(translateAuthErrorAr(error));
        }
        return;
      }

      await setExplicitSignOutFlag(false);
      await evaluateAuthenticatedStaff();
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const code = cleanAcademicId(totpCode);
    if (code.length !== 6) {
      setErrorMsg("يجب إدخال رمز تحقق مكوّن من 6 أرقام من تطبيق المصادقة.");
      return;
    }

    const supabase = createClient();
    if (!supabase || !factorId) return;

    setLoading(true);
    try {
      const { data: challengeData, error: challengeErr } =
        await supabase.auth.mfa.challenge({ factorId });

      if (challengeErr || !challengeData) {
        setErrorMsg("تعذر إنشاء جلسة تحقق MFA. حاول مرة أخرى.");
        return;
      }

      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challengeData.id,
        code,
      });

      if (verifyErr) {
        setErrorMsg("رمز المصادقة غير صحيح أو منتهي الصلاحية. تحقق من التطبيق وحاول مجدداً.");
        return;
      }

      // Record successful MFA-verified staff login + IP/User-Agent anomaly detection
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (accessToken) {
        await fetch(resolveApiEndpoint("/api/staff/auth/guard"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            action: "record_success",
            email: sessionData.session?.user?.email ?? email.trim().toLowerCase(),
          }),
        }).catch(() => undefined);
      }

      const target = getStaffDashboardPath(resolvedRole) ?? "/staff/admin";
      await refreshAll();
      router.replace(target);
      router.refresh();
    } catch (err) {
      setErrorMsg(translateAuthErrorAr(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCopySecret = async () => {
    if (!totpSecret) return;
    try {
      await navigator.clipboard.writeText(totpSecret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2500);
    } catch {
      // تجاهل
    }
  };

  const handleCancelMfaSignOut = async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    }
    setStage("credentials");
    setResolvedRole(null);
    setFactorId("");
    setQrCodeSvg("");
    setTotpSecret("");
    setTotpCode("");
    setErrorMsg(null);
    setInfoMsg(null);
  };

  if (isStudentMode()) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-2 bg-[#F5F7FA] dark:bg-[#0B1120] text-center p-6">
        <p className="text-3xl font-black text-[#1E40AF] dark:text-[#3B82F6]">
          404
        </p>
        <p className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          الصفحة غير موجودة
        </p>
      </div>
    );
  }

  if (bootChecking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F5F7FA] dark:bg-[#0B1120]">
        <div className="w-11 h-11 rounded-2xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white animate-pulse">
          <Building2 className="w-5 h-5" />
        </div>
        <p className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
          جارٍ تهيئة بوابة الكادر الأكاديمي...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-[#F5F7FA] dark:bg-[#0B1120]">
      <div className="w-full max-w-md space-y-5">
        {/* ترويسة بوابة الكادر المعزولة */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                UniFlow Staff
              </h1>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                بوابة أعضاء هيئة التدريس والمنسقين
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

        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 sm:p-7 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {stage === "credentials"
                  ? "تسجيل دخول الكادر الأكاديمي"
                  : stage === "mfa-enroll"
                    ? "إعداد التحقق بخطوتين (MFA)"
                    : "التحقق بخطوتين (TOTP)"}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 leading-relaxed">
                {stage === "credentials"
                  ? "دخول حصري للحسابات المعتمدة رسمياً بالبريد الرسمي وكلمة المرور."
                  : resolvedRole
                    ? `تأمين حساب ${getRoleLabelAr(resolvedRole)} عبر تطبيق المصادقة.`
                    : "أدخل رمز التحقق السداسي للمتابعة."}
              </p>
            </div>

            <span className="shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] border border-[#D97706]/25">
              Zero-Trust
            </span>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border border-[#BFDBFE] dark:border-[#3B82F6]/30 text-[#1E40AF] dark:text-[#93C5FD] text-xs flex items-start gap-2 leading-relaxed">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {stage === "credentials" && (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  البريد الإلكتروني الرسمي
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoComplete="username"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@ust.edu.ye"
                    className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] transition-colors text-left"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  كلمة المرور
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] transition-colors text-left"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>
                  {loading ? "جارٍ التحقق من الصلاحية..." : "دخول لبوابة الكادر"}
                </span>
                <ArrowLeft className="w-4 h-4" />
              </button>

              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] text-center leading-relaxed pt-1">
                يتم إنشاء حسابات الكادر وتحديد الأدوار إدارياً فقط. حسابات المنسقين والمشرف الأعلى تتطلب التحقق بخطوتين (TOTP).
              </p>
            </form>
          )}

          {stage === "mfa-enroll" && (
            <form onSubmit={handleVerifyTotp} className="space-y-4">
              {qrCodeSvg && (
                <div className="flex flex-col items-center gap-3 p-4 rounded-2xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    <QrCode className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
                    <span>امسح الرمز بتطبيق Authenticator</span>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-[#E2E8F0]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrCodeSvg}
                      alt="رمز QR للتحقق بخطوتين"
                      className="w-44 h-44"
                    />
                  </div>
                  {totpSecret && (
                    <div className="w-full space-y-1">
                      <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] text-center">
                        أو أدخل المفتاح يدوياً:
                      </p>
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]">
                        <code
                          dir="ltr"
                          className="text-xs font-mono text-[#0F172A] dark:text-[#F8FAFC] break-all"
                        >
                          {totpSecret}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopySecret()}
                          className="p-1.5 rounded-lg text-[#1E40AF] dark:text-[#3B82F6] hover:bg-[#EFF6FF] dark:hover:bg-[rgba(59,130,246,0.14)] shrink-0"
                          title="نسخ المفتاح"
                        >
                          {copiedSecret ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  الرمز السداسي من تطبيق المصادقة (6 أرقام)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B] absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    maxLength={6}
                    dir="ltr"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="000000"
                    className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-base font-mono tracking-[0.35em] text-center outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {loading ? "جارٍ التفعيل..." : "تفعيل المصادقة الثنائية والدخول"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleCancelMfaSignOut()}
                className="w-full py-2 text-xs font-semibold text-[#475569] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تسجيل الخروج واستخدام حساب آخر</span>
              </button>
            </form>
          )}

          {stage === "mfa-verify" && (
            <form onSubmit={handleVerifyTotp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
                  رمز التحقق السداسي (Authenticator App)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B] absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    maxLength={6}
                    dir="ltr"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="000000"
                    className="w-full ps-10 pe-3.5 py-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-lg font-mono tracking-[0.4em] text-center outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? "جارٍ التحقق..." : "تأكيد الرمز والدخول"}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCancelMfaSignOut()}
                className="w-full py-2 text-xs font-semibold text-[#475569] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تبديل الحساب</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
