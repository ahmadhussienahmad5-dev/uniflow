"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { Profile } from "@/types/uniflow";

const PRIMARY_ADMIN_EMAIL = "ahmadhussienahmad5@gmail.com";

export function AdminStudentAccountsCard({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const { userId, userEmail, allProfiles, isDemoMode, removeProfileLocally } =
    useUniFlow();
  const isPrimaryAdmin =
    (userEmail ?? "").toLowerCase() === PRIMARY_ADMIN_EMAIL;
  const supabaseReady = isSupabaseConfigured();

  const [users, setUsers] = useState<Profile[]>(allProfiles);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<Profile | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const supabase = createClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      return data.session.access_token;
    }
    const { data: refreshed } = await supabase.auth.refreshSession();
    return refreshed.session?.access_token ?? null;
  }, []);

  const fetchStudents = useCallback(async () => {
    if (!supabaseReady || isDemoMode) {
      setUsers(allProfiles);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        throw new Error(
          "تعذّر العثور على توكن جلسة المسؤول؛ يرجى إعادة تسجيل الدخول."
        );
      }

      const res = await fetch(resolveApiEndpoint("/api/admin/users"), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await res.json()) as {
        users?: Profile[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "تعذّر جلب قائمة الطلاب.");
      }

      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر تحميل حسابات الطلاب."
      );
      setUsers(allProfiles);
    } finally {
      setLoading(false);
    }
  }, [allProfiles, getAccessToken, isDemoMode, supabaseReady]);

  useEffect(() => {
    void fetchStudents();
  }, [fetchStudents]);

  const studentAccounts = useMemo(() => {
    return users.filter(
      (u) =>
        u.id !== userId &&
        u.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL &&
        u.role === "student"
    );
  }, [userId, users]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return studentAccounts;
    return studentAccounts.filter(
      (u) =>
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [searchQuery, studentAccounts]);

  const handleConfirmDelete = async () => {
    if (!confirmTarget) return;
    const target = confirmTarget;
    setDeletingId(target.id);
    setErrorMsg(null);

    try {
      if (!supabaseReady || isDemoMode) {
        setUsers((prev) => prev.filter((u) => u.id !== target.id));
        removeProfileLocally(target.id);
        setConfirmTarget(null);
        onNotice(`تم حذف حساب الطالب «${target.full_name || target.email}» في وضع المعاينة.`);
        return;
      }

      const token = await getAccessToken();
      if (!token) {
        throw new Error(
          "تعذّر العثور على توكن جلسة المسؤول؛ يرجى إعادة تسجيل الدخول."
        );
      }

      const res = await fetch(resolveApiEndpoint("/api/admin/delete-user"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId: target.id }),
      });

      const data = (await res.json()) as {
        success?: boolean;
        error?: string;
      };

      if (!res.ok || !data.success) {
        throw new Error(data.error || "تعذّر حذف حساب الطالب.");
      }

      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      removeProfileLocally(target.id);
      setConfirmTarget(null);
      onNotice(
        `تم حذف حساب الطالب «${target.full_name || target.email}» وجميع بياناته نهائياً.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "حدث خطأ أثناء حذف الحساب."
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
            <UserMinus className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold">إدارة حسابات الطلاب</h2>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                {studentAccounts.length} طالب
              </span>
            </div>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              البحث عن الطلاب المسجلين وحذف الحسابات الوهمية أو غير المصرح لها نهائياً.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchStudents()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs font-semibold hover:border-[#1E40AF] dark:hover:border-[#3B82F6] transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>تحديث القائمة</span>
        </button>
      </div>

      {/* مربع البحث */}
      <div className="p-4 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120]">
        <div className="relative">
          <Search className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم أو البريد الإلكتروني..."
            className="w-full ps-10 pe-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs sm:text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] transition-colors"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="mx-4 mt-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      {loading && users.length === 0 ? (
        <div className="p-8 flex items-center justify-center gap-2 text-xs text-zinc-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>جارٍ تحميل قائمة الطلاب...</span>
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="p-8 text-center space-y-1.5 text-xs text-zinc-500">
          <Users className="w-6 h-6 mx-auto text-zinc-400" />
          <p>
            {searchQuery.trim()
              ? `لا توجد حسابات مطابقة لـ «${searchQuery.trim()}».`
              : "لا توجد حسابات طلاب مسجلة حالياً."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800 max-h-[420px] overflow-y-auto">
          {filteredStudents.map((student) => (
            <div
              key={student.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold">
                    {student.full_name || "بدون اسم"}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500">
                    مجموعة {student.student_group}
                  </span>
                </div>
                <p
                  className="text-xs text-zinc-500 dark:text-zinc-400 truncate"
                  dir="ltr"
                >
                  {student.email}
                </p>
                <p className="text-[11px] text-zinc-500">
                  تاريخ التسجيل:{" "}
                  {new Intl.DateTimeFormat("ar-SA", {
                    dateStyle: "medium",
                  }).format(new Date(student.created_at))}
                </p>
              </div>

              {isPrimaryAdmin && (
                <button
                  type="button"
                  disabled={deletingId === student.id}
                  onClick={() => {
                    setErrorMsg(null);
                    setConfirmTarget(student);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-bold flex items-center gap-1.5 shrink-0 self-start sm:self-center transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف الحساب</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* نافذة تأكيد الحذف النهائي */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد حذف حساب الطالب"
          onClick={() => {
            if (!deletingId) setConfirmTarget(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-rose-500/35 bg-white dark:bg-[#131C31] p-5 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold">
                    تأكيد حذف الحساب نهائياً
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    هذا الإجراء لا يمكن التراجع عنه أبداً.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmTarget(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-3 space-y-1 text-xs">
              <p className="font-bold">
                {confirmTarget.full_name || "طالب بدون اسم"}
              </p>
              <p className="text-zinc-500 dark:text-zinc-400" dir="ltr">
                {confirmTarget.email}
              </p>
              <p className="text-[11px] text-rose-500 pt-1">
                سيتم حذف الحساب من نظام المصادقة، ومن جدول الملفات الشخصية، وجميع بيانات الطالب وملاحظاته وتكاليفه المرتبطة.
              </p>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-bold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                {deletingId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{deletingId ? "جارٍ الحذف..." : "تأكيد الحذف النهائي"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
