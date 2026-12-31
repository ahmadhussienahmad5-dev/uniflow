"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Search,
  Smartphone,
  Unlink,
  Users,
  X,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";

export interface RosterStudentItem {
  academic_id: string;
  full_name: string;
  university_email: string;
  program_id: string | null;
  level: string;
  theory_group: string;
  practical_group: string;
  is_activated: boolean;
  has_linked_account: boolean;
  has_bound_device: boolean;
  bound_device_preview: string | null;
  has_activation_code: boolean;
  activation_code_generated_at: string | null;
  last_device_reset_at: string | null;
  last_device_reset_reason: string | null;
}

export interface RosterStats {
  total: number;
  activatedCount: number;
  pendingCount: number;
  activationRate: number;
  boundDeviceCount: number;
  theoryGroupCounts: Record<string, number>;
  practicalGroupCounts: Record<string, number>;
}

interface CoordinatorRosterManagerProps {
  students: RosterStudentItem[];
  stats: RosterStats;
  loading: boolean;
  onRefresh: () => void;
}

export function CoordinatorRosterManager({
  students,
  stats,
  loading,
  onRefresh,
}: CoordinatorRosterManagerProps) {
  const [search, setSearch] = useState("");
  const [theoryFilter, setTheoryFilter] = useState("all");
  const [practicalFilter, setPracticalFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "activated" | "pending"
  >("all");

  // Edit group modal state
  const [editingStudent, setEditingStudent] =
    useState<RosterStudentItem | null>(null);
  const [editTheory, setEditTheory] = useState("");
  const [editPractical, setEditPractical] = useState("");
  const [editLevel, setEditLevel] = useState("");
  const [syncEnrollments, setSyncEnrollments] = useState(true);

  // Reset device modal state
  const [resetTarget, setResetTarget] = useState<RosterStudentItem | null>(
    null
  );
  const [resetReason, setResetReason] = useState("");

  // Reset password modal state
  const [resetPasswordTarget, setResetPasswordTarget] =
    useState<RosterStudentItem | null>(null);

  // Generated code one-time modal
  const [generatedCodeModal, setGeneratedCodeModal] = useState<{
    academicId: string;
    studentName: string;
    code: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [busyAction, setBusyAction] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const theoryOptions = useMemo(() => {
    return Array.from(
      new Set(students.map((s) => s.theory_group).filter(Boolean))
    ).sort();
  }, [students]);

  const practicalOptions = useMemo(() => {
    return Array.from(
      new Set(students.map((s) => s.practical_group).filter(Boolean))
    ).sort();
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (theoryFilter !== "all" && s.theory_group !== theoryFilter) {
        return false;
      }
      if (practicalFilter !== "all" && s.practical_group !== practicalFilter) {
        return false;
      }
      if (statusFilter === "activated" && !s.is_activated) return false;
      if (statusFilter === "pending" && s.is_activated) return false;
      if (q) {
        return (
          s.academic_id.toLowerCase().includes(q) ||
          s.full_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, search, theoryFilter, practicalFilter, statusFilter]);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  const openEditModal = (student: RosterStudentItem) => {
    setEditingStudent(student);
    setEditTheory(student.theory_group);
    setEditPractical(student.practical_group);
    setEditLevel(student.level || "الأول");
    setSyncEnrollments(true);
  };

  const handleSaveGroupEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setBusyAction(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/coordinator/roster",
        {
          method: "PATCH",
          body: {
            action: "update_groups",
            academicId: editingStudent.academic_id,
            theoryGroup: editTheory,
            practicalGroup: editPractical,
            level: editLevel,
            syncEnrollments,
          },
        }
      );
      if (!res.ok) {
        showToast("error", res.error ?? "تعذر تحديث مجموعة الطالب.");
        return;
      }
      setEditingStudent(null);
      showToast("success", res.data?.message ?? "تم تحديث المجموعات بنجاح.");
      onRefresh();
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateCode = async (student: RosterStudentItem) => {
    setBusyAction(true);
    try {
      const res = await staffFetch<{
        ok: boolean;
        activationCode: string;
        academicId: string;
        studentName: string;
        message: string;
      }>("/api/staff/coordinator/roster", {
        method: "PATCH",
        body: {
          action: "generate_activation_code",
          academicId: student.academic_id,
        },
      });
      if (!res.ok || !res.data) {
        showToast("error", res.error ?? "تعذر توليد رمز التفعيل.");
        return;
      }
      setCopiedCode(false);
      setGeneratedCodeModal({
        academicId: res.data.academicId,
        studentName: res.data.studentName,
        code: res.data.activationCode,
      });
      onRefresh();
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetReason.trim().length < 5) {
      showToast("error", "يرجى كتابة سبب واضح (5 أحرف على الأقل).");
      return;
    }

    setBusyAction(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/coordinator/roster",
        {
          method: "PATCH",
          body: {
            action: "reset_device",
            academicId: resetTarget.academic_id,
            reason: resetReason.trim(),
          },
        }
      );
      if (!res.ok) {
        showToast("error", res.error ?? "تعذر فك ارتباط الجهاز.");
        return;
      }
      setResetTarget(null);
      setResetReason("");
      showToast(
        "success",
        res.data?.message ?? "تم فك ارتباط الجهاز وتوثيق السبب."
      );
      onRefresh();
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetPasswordTarget) return;
    setBusyAction(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/coordinator/roster",
        {
          method: "PATCH",
          body: {
            action: "reset_password",
            academicId: resetPasswordTarget.academic_id,
          },
        }
      );
      if (!res.ok) {
        showToast("error", res.error ?? "تعذر إعادة تعيين كلمة مرور الطالب.");
        return;
      }
      setResetPasswordTarget(null);
      showToast(
        "success",
        res.data?.message ??
          "تمت إعادة تعيين كلمة مرور الطالب إلى رقمه الأكاديمي بنجاح."
      );
      onRefresh();
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyCode = async () => {
    if (!generatedCodeModal) return;
    try {
      await navigator.clipboard.writeText(generatedCodeModal.code);
      setCopiedCode(true);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      {/* إحصائيات سريعة */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#94A3B8]">
            <span>إجمالي الطلبة</span>
            <Users className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
          </div>
          <p className="text-2xl font-bold mt-2">{stats.total}</p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
            في كشف التخصص الحالي
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#94A3B8]">
            <span>نسبة التفعيل</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {stats.activationRate}%
            </p>
            <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              ({stats.activatedCount} مفعّل • {stats.pendingCount} بانتظار)
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#1E293B] mt-2 overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
              style={{ width: `${stats.activationRate}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4">
          <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#94A3B8]">
            <span>الأجهزة المرتبطة</span>
            <Smartphone className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B]" />
          </div>
          <p className="text-2xl font-bold mt-2">{stats.boundDeviceCount}</p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
            أجهزة مربوطة بـ device_id
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 space-y-2">
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            توزيع المجموعات
          </p>
          <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
            {Object.entries(stats.theoryGroupCounts).map(([k, v]) => (
              <span
                key={`st-t-${k}`}
                className="px-2 py-0.5 rounded-md bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
              >
                {k}: {v}
              </span>
            ))}
            {Object.entries(stats.practicalGroupCounts).map(([k, v]) => (
              <span
                key={`st-p-${k}`}
                className="px-2 py-0.5 rounded-md bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]"
              >
                {k}: {v}
              </span>
            ))}
          </div>
        </div>
      </div>

      {toast && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            toast.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* شريط البحث والفلاتر */}
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالرقم الأكاديمي أو اسم الطالب..."
              className="w-full ps-9 pe-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            />
          </div>

          <select
            value={theoryFilter}
            onChange={(e) => setTheoryFilter(e.target.value)}
            className="md:col-span-2 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="all">النظري: الكل</option>
            {theoryOptions.map((opt) => (
              <option key={opt} value={opt}>
                نظري {opt}
              </option>
            ))}
          </select>

          <select
            value={practicalFilter}
            onChange={(e) => setPracticalFilter(e.target.value)}
            className="md:col-span-2 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="all">العملي: الكل</option>
            {practicalOptions.map((opt) => (
              <option key={opt} value={opt}>
                عملي {opt}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "activated" | "pending")
            }
            className="md:col-span-2 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
          >
            <option value="all">الحالة: الكل</option>
            <option value="activated">مفعّل</option>
            <option value="pending">غير مفعّل</option>
          </select>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="md:col-span-1 inline-flex items-center justify-center p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] transition-colors"
            title="تحديث الكشف"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
          عرض <strong>{filteredStudents.length}</strong> من أصل{" "}
          <strong>{students.length}</strong> طالباً
        </p>

        {/* جدول الطلبة */}
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
              <tr>
                <th className="p-3">الرقم الأكاديمي</th>
                <th className="p-3">اسم الطالب</th>
                <th className="p-3">المجموعات</th>
                <th className="p-3">حالة التفعيل</th>
                <th className="p-3">الجهاز المرتبط</th>
                <th className="p-3">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="p-8 text-center text-[#475569] dark:text-[#94A3B8]"
                  >
                    {loading
                      ? "جارٍ تحميل كشف الطلبة..."
                      : "لا توجد سجلات مطابقة لمعايير البحث أو الفلترة."}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => (
                  <tr
                    key={student.academic_id}
                    className="hover:bg-[#F8FAFC] dark:hover:bg-[#0B1120]/50 transition-colors"
                  >
                    <td className="p-3 font-mono font-semibold" dir="ltr">
                      {student.academic_id}
                    </td>
                    <td className="p-3">
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        {student.full_name}
                      </p>
                      <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                        المستوى: {student.level || "—"}
                      </p>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] font-bold text-[11px]">
                          {student.theory_group || "—"}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] font-bold text-[11px]">
                          {student.practical_group || "—"}
                        </span>
                      </div>
                    </td>
                    <td className="p-3">
                      {student.is_activated ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                          <CheckCircle2 className="w-3 h-3" />
                          مفعّل
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] font-bold text-[10px]">
                          {student.has_activation_code
                            ? "كود مؤقت جاهز"
                            : "غير مفعّل"}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      {student.has_bound_device ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 self-start px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#60A5FA] font-bold text-[10px]">
                            <Smartphone className="w-3 h-3" />
                            مرتبط بجهاز
                          </span>
                          <span
                            dir="ltr"
                            className="font-mono text-[10px] text-[#475569] dark:text-[#94A3B8]"
                          >
                            {student.bound_device_preview}
                          </span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-500/10 text-[#475569] dark:text-[#94A3B8] font-semibold text-[10px]">
                          غير مرتبط
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => openEditModal(student)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] text-[11px] font-semibold transition-colors"
                          title="تعديل المجموعة"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>مجموعة</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => setResetPasswordTarget(student)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#60A5FA] text-[11px] font-semibold hover:opacity-90 transition-opacity"
                          title="إعادة تعيين كلمة المرور إلى الرقم الأكاديمي"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>إعادة كلمة المرور</span>
                        </button>

                        {!student.is_activated && (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleGenerateCode(student)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D97706]/35 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] text-[#92400E] dark:text-[#F59E0B] text-[11px] font-semibold hover:opacity-90 transition-opacity"
                            title="توليد/إعادة توليد رمز التفعيل المؤقت"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>كود تفعيل</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busyAction || !student.has_bound_device}
                          onClick={() => {
                            setResetTarget(student);
                            setResetReason("");
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 disabled:opacity-40 text-[11px] font-semibold hover:bg-rose-500/15 transition-colors"
                          title="فك ارتباط الجهاز"
                        >
                          <Unlink className="w-3 h-3" />
                          <span>فك ارتباط الجهاز</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* نافذة تعديل المجموعة */}
      {editingStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setEditingStudent(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">تعديل مجموعات الطالب</h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-1.5 rounded-lg hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] text-xs">
              <p className="font-bold">{editingStudent.full_name}</p>
              <p className="font-mono text-[#475569] dark:text-[#94A3B8]">
                {editingStudent.academic_id}
              </p>
            </div>

            <form onSubmit={handleSaveGroupEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                    المجموعة النظرية
                  </label>
                  <input
                    type="text"
                    value={editTheory}
                    onChange={(e) => setEditTheory(e.target.value)}
                    placeholder="م1 أو م2"
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                    المجموعة العملية
                  </label>
                  <input
                    type="text"
                    value={editPractical}
                    onChange={(e) => setEditPractical(e.target.value)}
                    placeholder="A / B / C / D"
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                  المستوى الدراسي
                </label>
                <input
                  type="text"
                  value={editLevel}
                  onChange={(e) => setEditLevel(e.target.value)}
                  placeholder="الأول"
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                <input
                  type="checkbox"
                  checked={syncEnrollments}
                  onChange={(e) => setSyncEnrollments(e.target.checked)}
                />
                <span>ربط الطالب تلقائياً بشعب المجموعة الجديدة للفصل النشط</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold disabled:opacity-50"
                >
                  {busyAction ? "جارٍ الحفظ..." : "حفظ التغييرات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة فك ارتباط الجهاز مع سبب إلزامي */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setResetTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-rose-600 dark:text-rose-400">
                فك ارتباط الجهاز (Reset device_id)
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1.5 rounded-lg hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-rose-500/10 text-xs space-y-1">
              <p className="font-bold">{resetTarget.full_name}</p>
              <p className="font-mono text-[#475569] dark:text-[#94A3B8]">
                {resetTarget.academic_id} • الجهاز الحالي:{" "}
                {resetTarget.bound_device_preview}
              </p>
              <p className="text-[11px] text-rose-700 dark:text-rose-300 pt-1">
                سيتم تفريغ الجهاز المرتبط وإنهاء الجلسات النشطة للطالب فوراً، ليتمكن من تسجيل الدخول والربط على جهازه الجديد.
              </p>
            </div>

            <form onSubmit={handleResetDevice} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                  سبب فك الارتباط (إلزامي — يُوثّق في audit_logs)
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={resetReason}
                  onChange={(e) => setResetReason(e.target.value)}
                  placeholder="مثال: استبدال هاتف الطالب بعد تقديم إثبات الهوية الجامعية..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {busyAction ? "جارٍ الفك..." : "تأكيد فك ارتباط الجهاز"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة تأكيد إعادة تعيين كلمة المرور إلى الرقم الأكاديمي */}
      {resetPasswordTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setResetPasswordTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#1E40AF]/35 dark:border-[#3B82F6]/35 bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1E40AF] dark:text-[#60A5FA]">
                إعادة تعيين كلمة المرور (Reset Password)
              </h3>
              <button
                type="button"
                onClick={() => setResetPasswordTarget(null)}
                className="p-1.5 rounded-lg hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-xs space-y-1">
              <p className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {resetPasswordTarget.full_name}
              </p>
              <p className="font-mono text-[#475569] dark:text-[#94A3B8]">
                الرقم الأكاديمي: {resetPasswordTarget.academic_id}
              </p>
            </div>

            <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              سيتم إعادة تعيين كلمة مرور هذا الطالب لتطابق رقمه الأكاديمي (
              <span dir="ltr" className="font-mono font-bold">
                {resetPasswordTarget.academic_id}
              </span>
              ) مع تفعيل <code className="font-mono">must_change_password</code>{" "}
              لإجباره على تعيين كلمة مرور جديدة فور دخوله القادم، وسيُوثَّق الإجراء في سجل التدقيق.
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetPasswordTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleResetPassword()}
                className="px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold disabled:opacity-50"
              >
                {busyAction ? "جارٍ إعادة التعيين..." : "تأكيد إعادة التعيين"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة عرض كود التفعيل المؤقت مرة واحدة */}
      {generatedCodeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setGeneratedCodeModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#D97706]/35 bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#92400E] dark:text-[#F59E0B]">
                كود التفعيل المؤقت (يُعرض مرة واحدة)
              </h3>
              <button
                type="button"
                onClick={() => setGeneratedCodeModal(null)}
                className="p-1.5 rounded-lg hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] text-xs">
              <p className="font-bold">{generatedCodeModal.studentName}</p>
              <p className="font-mono text-[#475569] dark:text-[#94A3B8]">
                {generatedCodeModal.academicId}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 p-4 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border border-[#D97706]/30">
              <span
                dir="ltr"
                className="text-2xl font-mono font-bold tracking-[0.35em] text-[#92400E] dark:text-[#F59E0B]"
              >
                {generatedCodeModal.code}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#131C31] border border-[#D97706]/30 text-xs font-bold text-[#92400E] dark:text-[#F59E0B]"
              >
                {copiedCode ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copiedCode ? "تم النسخ" : "نسخ"}</span>
              </button>
            </div>

            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              الكود محفوظ بشكل مشفّر (scrypt hash) في قاعدة البيانات ولن يمكن
              استرجاعه لاحقاً. إذا فُقد يمكنك توليد كود جديد.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
