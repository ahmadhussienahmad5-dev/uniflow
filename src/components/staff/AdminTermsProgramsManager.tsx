"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Building2,
  CalendarRange,
  CheckCircle2,
  Edit3,
  Plus,
  Save,
  X,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";
import type {
  ProgramOption,
  TermOption,
} from "@/components/staff/CoordinatorExcelImporter";

interface AdminTermsProgramsManagerProps {
  terms: TermOption[];
  programs: ProgramOption[];
  onRefresh: () => void;
}

export function AdminTermsProgramsManager({
  terms,
  programs,
  onRefresh,
}: AdminTermsProgramsManagerProps) {
  // New Term
  const [newTermName, setNewTermName] = useState("");
  const [newTermActive, setNewTermActive] = useState(false);

  // Edit Term
  const [editingTermId, setEditingTermId] = useState<string | null>(null);
  const [editingTermName, setEditingTermName] = useState("");

  // New Program
  const [collegeName, setCollegeName] = useState(
    "كلية الحاسبات وتكنولوجيا المعلومات"
  );
  const [programName, setProgramName] = useState("");
  const [studyType, setStudyType] = useState("انتظام - بنين");

  // Edit Program
  const [editingProgram, setEditingProgram] = useState<ProgramOption | null>(
    null
  );

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const notify = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const handleAddTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newTermName.trim().length < 3) return;
    setBusy(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/admin/terms",
        {
          method: "POST",
          body: { name: newTermName.trim(), isActive: newTermActive },
        }
      );
      if (!res.ok) {
        notify("error", res.error ?? "تعذر إضافة الفصل الدراسي.");
        return;
      }
      setNewTermName("");
      setNewTermActive(false);
      notify("success", res.data?.message ?? "تمت إضافة الفصل الدراسي.");
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleActivateTerm = async (termId: string) => {
    setBusy(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/admin/terms",
        {
          method: "PATCH",
          body: { id: termId, setActive: true },
        }
      );
      if (!res.ok) {
        notify("error", res.error ?? "تعذر تفعيل الفصل.");
        return;
      }
      notify("success", res.data?.message ?? "تم تفعيل الفصل النشط.");
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTermName = async (termId: string) => {
    if (editingTermName.trim().length < 3) return;
    setBusy(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/admin/terms",
        {
          method: "PATCH",
          body: { id: termId, name: editingTermName.trim() },
        }
      );
      if (!res.ok) {
        notify("error", res.error ?? "تعذر تعديل اسم الفصل.");
        return;
      }
      setEditingTermId(null);
      notify("success", res.data?.message ?? "تم تحديث الفصل الدراسي.");
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleAddProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/admin/programs",
        {
          method: "POST",
          body: {
            collegeName: collegeName.trim(),
            programName: programName.trim(),
            studyType: studyType.trim(),
          },
        }
      );
      if (!res.ok) {
        notify("error", res.error ?? "تعذر إضافة البرنامج الأكاديمي.");
        return;
      }
      setProgramName("");
      notify("success", res.data?.message ?? "تمت إضافة البرنامج الأكاديمي.");
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProgramEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProgram) return;
    setBusy(true);
    try {
      const res = await staffFetch<{ ok: boolean; message: string }>(
        "/api/staff/admin/programs",
        {
          method: "PATCH",
          body: {
            id: editingProgram.id,
            collegeName: editingProgram.college_name,
            programName: editingProgram.program_name,
            studyType: editingProgram.study_type,
          },
        }
      );
      if (!res.ok) {
        notify("error", res.error ?? "تعذر تحديث البرنامج.");
        return;
      }
      setEditingProgram(null);
      notify("success", res.data?.message ?? "تم تحديث البرنامج الأكاديمي.");
      onRefresh();
    } finally {
      setBusy(false);
    }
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* إدارة الفصول الدراسية */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">الفصول الدراسية (academic_terms)</h3>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                إضافة وتعديل الفصول وتعيين الفصل الدراسي النشط للنظام
              </p>
            </div>
          </div>

          <form onSubmit={handleAddTerm} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={newTermName}
                onChange={(e) => setNewTermName(e.target.value)}
                placeholder="مثال: الفصل الدراسي الأول 2027-2028"
                className="flex-1 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة</span>
              </button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-[#475569] dark:text-[#94A3B8]">
              <input
                type="checkbox"
                checked={newTermActive}
                onChange={(e) => setNewTermActive(e.target.checked)}
              />
              <span>تعيينه كفصل نشط فور الإضافة</span>
            </label>
          </form>

          <div className="space-y-2">
            {terms.map((term) => (
              <div
                key={term.id}
                className="p-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-between gap-2"
              >
                {editingTermId === term.id ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={editingTermName}
                      onChange={(e) => setEditingTermName(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#1E40AF] bg-white dark:bg-[#131C31] text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveTermName(term.id)}
                      className="p-1.5 rounded-lg bg-[#1E40AF] text-white"
                      title="حفظ"
                    >
                      <Save className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTermId(null)}
                      className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B]"
                      title="إلغاء"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{term.name}</p>
                      {term.is_active && (
                        <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          الفصل النشط حالياً
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTermId(term.id);
                          setEditingTermName(term.name);
                        }}
                        className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF]"
                        title="تعديل الاسم"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {!term.is_active && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleActivateTerm(term.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] text-[11px] font-bold"
                        >
                          تفعيل
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* إدارة البرامج الأكاديمية */}
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">البرامج الأكاديمية (programs)</h3>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                إضافة وتعديل الكليات والتخصصات لربط المنسقين وكشوفات الطلبة
              </p>
            </div>
          </div>

          <form onSubmit={handleAddProgram} className="space-y-2.5">
            <input
              type="text"
              required
              value={collegeName}
              onChange={(e) => setCollegeName(e.target.value)}
              placeholder="اسم الكلية"
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={programName}
                onChange={(e) => setProgramName(e.target.value)}
                placeholder="اسم التخصص (مثل: أمن سيبراني)"
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
              />
              <input
                type="text"
                required
                value={studyType}
                onChange={(e) => setStudyType(e.target.value)}
                placeholder="نوع الدراسة (انتظام - بنين)"
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة برنامج أكاديمي</span>
            </button>
          </form>

          <div className="space-y-2">
            {programs.map((prog) => (
              <div
                key={prog.id}
                className="p-3 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">
                    {prog.program_name}
                  </p>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">
                    {prog.college_name} • {prog.study_type}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProgram(prog)}
                  className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF] shrink-0"
                  title="تعديل البرنامج"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* نافذة تعديل برنامج */}
      {editingProgram && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setEditingProgram(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">تعديل بيانات البرنامج الأكاديمي</h3>
              <button
                type="button"
                onClick={() => setEditingProgram(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProgramEdit} className="space-y-3">
              <input
                type="text"
                required
                value={editingProgram.college_name}
                onChange={(e) =>
                  setEditingProgram({
                    ...editingProgram,
                    college_name: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
              />
              <input
                type="text"
                required
                value={editingProgram.program_name}
                onChange={(e) =>
                  setEditingProgram({
                    ...editingProgram,
                    program_name: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
              />
              <input
                type="text"
                required
                value={editingProgram.study_type}
                onChange={(e) =>
                  setEditingProgram({
                    ...editingProgram,
                    study_type: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProgram(null)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white text-xs font-bold"
                >
                  حفظ التعديلات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
