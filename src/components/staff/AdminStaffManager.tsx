"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  KeyRound,
  Save,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";
import { getRoleLabelAr, type AttendanceRole } from "@/lib/attendance-auth";
import type { ProgramOption } from "@/components/staff/CoordinatorExcelImporter";

export interface StaffMemberItem {
  user_id: string;
  role: AttendanceRole;
  program_id: string | null;
  display_name: string;
  email: string;
  last_sign_in_at: string | null;
  assigned_sections_count: number;
  created_at: string;
}

interface AdminStaffManagerProps {
  currentUserId: string;
  staff: StaffMemberItem[];
  programs: ProgramOption[];
  onRefresh: () => void;
}

export function AdminStaffManager({
  currentUserId,
  staff,
  programs,
  onRefresh,
}: AdminStaffManagerProps) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"lecturer" | "coordinator">("lecturer");
  const [programId, setProgramId] = useState<string>(programs[0]?.id ?? "");
  const [customPassword, setCustomPassword] = useState("");

  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    fullName: string;
    role: string;
    password: string;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  const [editingRow, setEditingRow] = useState<{
    userId: string;
    role: AttendanceRole;
    programId: string;
    displayName: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const notify = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const effectiveProgramId = programId || programs[0]?.id || "";

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await staffFetch<{
        ok: boolean;
        initialPassword: string;
        message: string;
        staffMember: { email: string; display_name: string; role: string };
      }>("/api/staff/admin/staff", {
        method: "POST",
        body: {
          fullName: fullName.trim(),
          email: email.trim(),
          role,
          programId: effectiveProgramId || null,
          initialPassword: customPassword.trim() || undefined,
        },
      });

      if (!res.ok || !res.data) {
        notify("error", res.error ?? "تعذر إنشاء حساب الكادر.");
        return;
      }

      setCopiedPwd(false);
      setCreatedCredentials({
        email: res.data.staffMember.email,
        fullName: res.data.staffMember.display_name,
        role: res.data.staffMember.role,
        password: res.data.initialPassword,
      });
      setFullName("");
      setEmail("");
      setCustomPassword("");
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRoleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    setBusy(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/admin/staff",
        {
          method: "PATCH",
          body: {
            userId: editingRow.userId,
            role: editingRow.role,
            programId: editingRow.programId || null,
            displayName: editingRow.displayName,
          },
        }
      );

      if (!res.ok) {
        notify("error", res.error ?? "تعذر تعديل دور عضو الكادر.");
        return;
      }

      setEditingRow(null);
      notify("success", res.data?.message ?? "تم تحديث الصلاحية بنجاح.");
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPassword = async () => {
    if (!createdCredentials) return;
    try {
      await navigator.clipboard.writeText(
        `البريد: ${createdCredentials.email}\nكلمة المرور الأولية: ${createdCredentials.password}`
      );
      setCopiedPwd(true);
    } catch {
      // ignore
    }
  };

  const programNameById = (id: string | null) => {
    if (!id) return "عام / غير مقيد";
    const found = programs.find((p) => p.id === id);
    return found ? `${found.program_name} (${found.study_type})` : id.slice(0, 8);
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* نموذج إنشاء حساب دكتور أو منسق جديد */}
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
            <UserPlus className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold">
              إنشاء حساب عضو هيئة تدريس أو منسق جديد
            </h3>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              يُنشأ الحساب عبر الخادم (`auth.admin.createUser`) مع تأكيد البريد
              وتعيين كلمة مرور أولية قابلة للنسخ مرة واحدة.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleCreateStaff}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
        >
          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
              الاسم الكامل
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="مثال: د. وليد شاهر"
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
              البريد الإلكتروني الرسمي
            </label>
            <input
              type="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="lecturer@ust.edu.ye"
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs text-left outline-none focus:border-[#1E40AF]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
              الدور الوظيفي
            </label>
            <select
              value={role}
              onChange={(e) =>
                setRole(e.target.value as "lecturer" | "coordinator")
              }
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
            >
              <option value="lecturer">عضو هيئة تدريس (lecturer)</option>
              <option value="coordinator">منسق تخصص (coordinator)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
              البرنامج الأكاديمي
            </label>
            <select
              value={effectiveProgramId}
              onChange={(e) => setProgramId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
            >
              <option value="">غير مقيد ببرنامج</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.program_name} ({p.study_type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
              كلمة مرور أولية (اختياري — تُولّد تلقائياً إذا تُركت فارغة)
            </label>
            <input
              type="text"
              dir="ltr"
              value={customPassword}
              onChange={(e) => setCustomPassword(e.target.value)}
              placeholder="توليد تلقائي آمن..."
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs font-mono text-left outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>{busy ? "جارٍ الإنشاء..." : "إنشاء الحساب وتعيين الدور"}</span>
            </button>
          </div>
        </form>
      </div>

      {/* جدول الكادر المسجّل */}
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold">
              دليل الكادر الأكاديمي والصلاحيات ({staff.length})
            </h3>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              تعديل الأدوار والبرامج المسندة يتم حصراً عبر الخادم مع توثيق تلقائي في audit_logs.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
          <table className="w-full text-xs text-right">
            <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
              <tr>
                <th className="p-3">الاسم والبريد</th>
                <th className="p-3">الدور</th>
                <th className="p-3">البرنامج</th>
                <th className="p-3">الشعب المسندة</th>
                <th className="p-3">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {staff.map((member) => (
                <tr key={member.user_id}>
                  <td className="p-3">
                    <p className="font-bold">{member.display_name || "—"}</p>
                    <p
                      dir="ltr"
                      className="text-[11px] font-mono text-[#475569] dark:text-[#94A3B8]"
                    >
                      {member.email}
                    </p>
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                        member.role === "super_admin"
                          ? "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]"
                          : member.role === "coordinator"
                            ? "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]"
                            : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {getRoleLabelAr(member.role)}
                    </span>
                  </td>
                  <td className="p-3 text-[#475569] dark:text-[#94A3B8]">
                    {programNameById(member.program_id)}
                  </td>
                  <td className="p-3 font-mono font-bold">
                    {member.assigned_sections_count}
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingRow({
                          userId: member.user_id,
                          role: member.role,
                          programId: member.program_id ?? "",
                          displayName: member.display_name,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF] text-[11px] font-semibold"
                    >
                      تعديل الدور
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* نافذة عرض كلمة المرور الأولية مرة واحدة */}
      {createdCredentials && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setCreatedCredentials(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#D97706]/35 bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#92400E] dark:text-[#F59E0B] font-bold text-sm">
                <KeyRound className="w-4 h-4" />
                <span>بيانات الدخول الأولية (تُعرض مرة واحدة)</span>
              </div>
              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] space-y-2 text-xs">
              <p>
                <strong>الاسم:</strong> {createdCredentials.fullName} (
                {getRoleLabelAr(createdCredentials.role)})
              </p>
              <p>
                <strong>البريد:</strong>{" "}
                <code dir="ltr" className="font-mono">
                  {createdCredentials.email}
                </code>
              </p>
              <div className="pt-1">
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mb-1">
                  كلمة المرور الأولية:
                </p>
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border border-[#D97706]/30">
                  <code
                    dir="ltr"
                    className="font-mono text-sm font-bold text-[#92400E] dark:text-[#F59E0B]"
                  >
                    {createdCredentials.password}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyPassword()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#131C31] text-xs font-bold"
                  >
                    {copiedPwd ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedPwd ? "نُسخت" : "نسخ"}</span>
                  </button>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
              سيتم مطالبة المنسق بتفعيل التحقق بخطوتين (TOTP) تلقائياً عند أول
              تسجيل دخول عبر <code>/staff/login</code>.
            </p>
          </div>
        </div>
      )}

      {/* نافذة تعديل دور عضو الكادر */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setEditingRow(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">تعديل صلاحية عضو الكادر</h3>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRoleUpdate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                  الاسم المعروض
                </label>
                <input
                  type="text"
                  value={editingRow.displayName}
                  onChange={(e) =>
                    setEditingRow({ ...editingRow, displayName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                  الدور
                </label>
                <select
                  value={editingRow.role}
                  disabled={editingRow.userId === currentUserId}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      role: e.target.value as AttendanceRole,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs disabled:opacity-60"
                >
                  <option value="lecturer">عضو هيئة تدريس (lecturer)</option>
                  <option value="coordinator">منسق تخصص (coordinator)</option>
                  <option value="super_admin">مشرف أعلى (super_admin)</option>
                  <option value="student">طالب (student — إلغاء صلاحية الكادر)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1">
                  البرنامج الأكاديمي
                </label>
                <select
                  value={editingRow.programId}
                  onChange={(e) =>
                    setEditingRow({ ...editingRow, programId: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
                >
                  <option value="">غير مقيد ببرنامج</option>
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.program_name} ({p.study_type})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ الصلاحية</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
