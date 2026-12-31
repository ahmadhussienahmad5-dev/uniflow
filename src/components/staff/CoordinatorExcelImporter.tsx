"use client";

import React, { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  ShieldCheck,
  Upload,
  Users,
} from "lucide-react";
import { staffFetch } from "@/lib/staff-api-client";
import type { StaffRole } from "@/lib/attendance-auth";

export interface ProgramOption {
  id: string;
  college_name: string;
  program_name: string;
  study_type: string;
}

export interface TermOption {
  id: string;
  name: string;
  is_active: boolean;
}

interface PreviewErrorItem {
  sheetName: string;
  rowNumber: number;
  field: string;
  message: string;
  rawValue?: string;
}

interface PreviewStudentSample {
  rowNumber: number;
  academic_id: string;
  full_name: string;
  level: string;
  theory_group: string;
  practical_group: string;
}

interface PreviewSectionSample {
  rowNumber: number;
  course_code: string;
  course_name: string;
  section_type: string;
  target_group: string;
  lecturer_name: string;
  room: string;
}

interface DetectedStudentColumnsInfo {
  headerRowNumber: number | null;
  detectionMode: "headers" | "fallback_values" | "none";
  rawHeaders: string[];
  mappedColumns: {
    academic_id: string | null;
    full_name: string | null;
    theory_group: string | null;
    practical_group: string | null;
    level: string | null;
  };
}

interface ReadStudentSheetSummary {
  sheetName: string;
  isMasterSheet: boolean;
  validStudents: number;
  detectionMode: "headers" | "fallback_values" | "none";
  headerRowNumber: number | null;
}

interface PreviewPayload {
  fileName: string;
  programId: string;
  termId: string;
  preview: {
    studentsSheetName: string | null;
    studentsSheetsRead?: ReadStudentSheetSummary[];
    scheduleSheetName: string | null;
    sheetNames: string[];
    detectedStudentColumns?: DetectedStudentColumnsInfo;
    quickPreviewStudents?: PreviewStudentSample[];
    rawStudentPreviewRows?: string[][];
    studentsSample: PreviewStudentSample[];
    courses: Array<{ code: string; name: string; level: string }>;
    sections: PreviewSectionSample[];
    errors: PreviewErrorItem[];
    warnings: string[];
    existingCount: number;
    newStudentsCount: number;
    preservedActivatedCount: number;
    stats: {
      totalStudentRows: number;
      validStudents: number;
      validCourses: number;
      validSections: number;
      estimatedEnrollments: number;
      theoryGroupCounts: Record<string, number>;
      practicalGroupCounts: Record<string, number>;
    };
  };
}

interface CommitPayload {
  ok: boolean;
  message: string;
  summary: {
    upsertedStudentsCount: number;
    newStudentsCount: number;
    preservedActivatedCount: number;
    coursesCreated: number;
    coursesUpdated: number;
    sectionsCreated: number;
    sectionsUpdated: number;
    enrollmentsLinked: number;
    skippedErrors: number;
  };
}

interface CoordinatorExcelImporterProps {
  role: StaffRole;
  programs: ProgramOption[];
  terms: TermOption[];
  selectedProgramId: string;
  onProgramChange: (programId: string) => void;
  onImportCommitted: () => void;
}

const SECTION_TYPE_LABELS: Record<string, string> = {
  theory: "نظري",
  practical: "عملي",
  tutorial: "تمارين",
  remedial: "تكميلي",
  activity: "نشاط",
};

export function CoordinatorExcelImporter({
  role,
  programs,
  terms,
  selectedProgramId,
  onProgramChange,
  onImportCommitted,
}: CoordinatorExcelImporterProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedTermId, setSelectedTermId] = useState<string>(
    () => terms.find((t) => t.is_active)?.id ?? terms[0]?.id ?? ""
  );
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<PreviewPayload | null>(null);
  const [commitResult, setCommitResult] = useState<CommitPayload | null>(null);

  const effectiveTermId =
    selectedTermId || terms.find((t) => t.is_active)?.id || terms[0]?.id || "";

  const handleFilePicked = (file: File | null) => {
    setSelectedFile(file);
    setPreviewData(null);
    setCommitResult(null);
    setErrorMsg(null);
  };

  const runImportRequest = async (mode: "preview" | "commit") => {
    if (!selectedFile) {
      setErrorMsg("يرجى اختيار ملف إكسل (.xlsx أو .xls) أولاً.");
      return;
    }
    if (!selectedProgramId) {
      setErrorMsg("يرجى تحديد البرنامج الأكاديمي المستهدف.");
      return;
    }
    if (!effectiveTermId) {
      setErrorMsg("يرجى تحديد الفصل الدراسي المستهدف.");
      return;
    }

    setErrorMsg(null);
    if (mode === "preview") {
      setLoadingPreview(true);
      setCommitResult(null);
    } else {
      setCommitting(true);
    }

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("mode", mode);
      formData.append("programId", selectedProgramId);
      formData.append("termId", effectiveTermId);

      if (mode === "preview") {
        const res = await staffFetch<PreviewPayload>(
          "/api/staff/coordinator/import",
          {
            method: "POST",
            body: formData,
          }
        );
        if (!res.ok || !res.data) {
          setErrorMsg(res.error ?? "تعذر فحص ملف الإكسل.");
          return;
        }
        setPreviewData(res.data);
      } else {
        const res = await staffFetch<CommitPayload>(
          "/api/staff/coordinator/import",
          {
            method: "POST",
            body: formData,
          }
        );
        if (!res.ok || !res.data) {
          setErrorMsg(res.error ?? "فشل اعتماد الاستيراد.");
          return;
        }
        setCommitResult(res.data);
        setPreviewData(null);
        onImportCommitted();
      }
    } finally {
      setLoadingPreview(false);
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* بطاقة رفع الملف وإعدادات الاستيراد */}
      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                استيراد ملف الإكسل الموحّد (كشف الطلبة + الجدول والمقررات)
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 leading-relaxed">
                يدعم القراءة المرنة للأوراق والأعمدة العربية والإنجليزية مع فحص
                مسبق (Dry-Run Preview) قبل الحفظ، ويحافظ تلقائياً على جميع
                الحسابات المفعّلة مسبقاً دون المساس بها.
              </p>
            </div>
          </div>
        </div>

        {/* اختيار البرنامج والفصل */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
              البرنامج الأكاديمي
            </label>
            <select
              value={selectedProgramId}
              disabled={role === "coordinator"}
              onChange={(e) => onProgramChange(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] disabled:opacity-70 outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.program_name} — {p.college_name} ({p.study_type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#475569] dark:text-[#94A3B8] mb-1.5">
              الفصل الدراسي المستهدف
            </label>
            <select
              value={effectiveTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} {t.is_active ? "(الفصل النشط)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* منطقة اختيار الملف */}
        <div
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-2xl border-2 border-dashed border-[#CBD5E1] dark:border-[#334155] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] bg-[#F8FAFC] dark:bg-[#0B1120] p-6 text-center transition-colors space-y-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => handleFilePicked(e.target.files?.[0] ?? null)}
          />
          <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center mx-auto">
            <Upload className="w-6 h-6" />
          </div>
          {selectedFile ? (
            <div>
              <p className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {selectedFile.name}
              </p>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                {(selectedFile.size / 1024).toFixed(1)} كيلوبايت — انقر لاختيار
                ملف آخر
              </p>
            </div>
          ) : (
            <div>
              <p className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                اختر ملف الإكسل الموحّد (.xlsx / .xls)
              </p>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                يدعم ورقة كشف الطلبة (الرقم الأكاديمي، الاسم، م1/م2، A/B/C/D)
                وورقة المقررات والشعب في ملف واحد
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!selectedFile || loadingPreview || committing}
            onClick={() => void runImportRequest("preview")}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>
              {loadingPreview
                ? "جارٍ فحص وتدقيق الملف..."
                : "معاينة وتدقيق قبل الاعتماد (Dry-Run)"}
            </span>
          </button>

          {previewData && (
            <button
              type="button"
              disabled={
                committing ||
                (previewData.preview.stats.validStudents === 0 &&
                  previewData.preview.stats.validCourses === 0)
              }
              onClick={() => void runImportRequest("commit")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] dark:bg-[#F59E0B] dark:hover:bg-[#D97706] disabled:opacity-50 text-white dark:text-[#0B1120] text-xs font-bold transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {committing
                  ? "جارٍ الحفظ والربط الذري..."
                  : "اعتماد الاستيراد وحفظ البيانات"}
              </span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-start gap-2 leading-relaxed break-words">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{errorMsg}</span>
          </div>
        )}
      </div>

      {/* نتيجة الاعتماد الناجح */}
      {commitResult && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5" />
            <span>{commitResult.message}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-white/80 dark:bg-[#0B1120]/70 border border-emerald-500/20">
              <p className="text-[#475569] dark:text-[#94A3B8]">الطلبة المحفوظون</p>
              <p className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {commitResult.summary.upsertedStudentsCount}
              </p>
              <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                حسابات مفعّلة محمية: {commitResult.summary.preservedActivatedCount}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white/80 dark:bg-[#0B1120]/70 border border-emerald-500/20">
              <p className="text-[#475569] dark:text-[#94A3B8]">المقررات</p>
              <p className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {commitResult.summary.coursesCreated +
                  commitResult.summary.coursesUpdated}
              </p>
              <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                جديد: {commitResult.summary.coursesCreated} • محدّث:{" "}
                {commitResult.summary.coursesUpdated}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white/80 dark:bg-[#0B1120]/70 border border-emerald-500/20">
              <p className="text-[#475569] dark:text-[#94A3B8]">الشعب الدراسية</p>
              <p className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {commitResult.summary.sectionsCreated +
                  commitResult.summary.sectionsUpdated}
              </p>
              <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                جديد: {commitResult.summary.sectionsCreated} • محدّث:{" "}
                {commitResult.summary.sectionsUpdated}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white/80 dark:bg-[#0B1120]/70 border border-emerald-500/20">
              <p className="text-[#475569] dark:text-[#94A3B8]">
                التسجيلات المربوطة
              </p>
              <p className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {commitResult.summary.enrollmentsLinked}
              </p>
              <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                صفوف متجاوزة بأخطاء: {commitResult.summary.skippedErrors}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* شاشة المعاينة والتدقيق (Dry-Run Preview) */}
      {previewData && (
        <div className="rounded-2xl border border-[#BFDBFE] dark:border-[#3B82F6]/30 bg-white dark:bg-[#131C31] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                نتائج التدقيق المسبق (Dry-Run Preview) — {previewData.fileName}
              </h3>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                ورقة الطلبة:{" "}
                <strong>
                  {previewData.preview.studentsSheetName ?? "غير موجودة"}
                </strong>{" "}
                • ورقة المقررات/الجدول:{" "}
                <strong>
                  {previewData.preview.scheduleSheetName ?? "غير موجودة"}
                </strong>
              </p>
            </div>
            <span className="self-start px-3 py-1 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]">
              لم يُكتب شيء لقاعدة البيانات بعد
            </span>
          </div>

          {/* بطاقات ملخص الأرقام */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
              <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                <Users className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                <span>الطلبة الصالحون</span>
              </div>
              <p className="text-xl font-bold mt-1">
                {previewData.preview.stats.validStudents}
              </p>
              <p className="text-[10px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                جديد: {previewData.preview.newStudentsCount} • تحديث:{" "}
                {previewData.preview.existingCount}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
              <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                <BookOpen className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                <span>المقررات والشعب</span>
              </div>
              <p className="text-xl font-bold mt-1">
                {previewData.preview.stats.validCourses} /{" "}
                {previewData.preview.stats.validSections}
              </p>
              <p className="text-[10px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                مقرر • شعبة
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
              <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                <Layers className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F59E0B]" />
                <span>تسجيلات الشعب التلقائية</span>
              </div>
              <p className="text-xl font-bold mt-1">
                {previewData.preview.stats.estimatedEnrollments}
              </p>
              <p className="text-[10px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                حسب المجموعة النظرية والعملية
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
              <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                <span>صفوف بها أخطاء</span>
              </div>
              <p
                className={`text-xl font-bold mt-1 ${
                  previewData.preview.errors.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {previewData.preview.errors.length}
              </p>
              <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                حسابات مفعّلة محمية: {previewData.preview.preservedActivatedCount}
              </p>
            </div>
          </div>

          {/* أوراق الطلبة التي قُرئت + توزيع المجموعات */}
          <div className="space-y-2.5">
            {(previewData.preview.studentsSheetsRead?.length ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  أوراق الطلبة المقروءة:
                </span>
                {previewData.preview.studentsSheetsRead?.map((sh) => (
                  <span
                    key={sh.sheetName}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-semibold"
                  >
                    <span>{sh.sheetName}</span>
                    <span className="font-mono">({sh.validStudents})</span>
                    {sh.isMasterSheet && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-600/20 text-[9px]">
                        كشف موحّد
                      </span>
                    )}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 text-[11px]">
              {Object.entries(previewData.preview.stats.theoryGroupCounts).map(
                ([g, count]) => (
                  <span
                    key={`t-${g}`}
                    className="px-2.5 py-1 rounded-lg bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] font-semibold"
                  >
                    نظري {g}: {count}
                  </span>
                )
              )}
              {Object.entries(
                previewData.preview.stats.practicalGroupCounts
              ).map(([g, count]) => (
                <span
                  key={`p-${g}`}
                  className="px-2.5 py-1 rounded-lg bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] font-semibold"
                >
                  عملي {g}: {count}
                </span>
              ))}
            </div>
          </div>

          {/* التنبيهات */}
          {previewData.preview.warnings.length > 0 && (
            <div className="p-3 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.14)] border border-[#D97706]/30 text-[#92400E] dark:text-[#F59E0B] text-xs space-y-1 leading-relaxed">
              {previewData.preview.warnings.map((w, idx) => (
                <p key={idx}>• {w}</p>
              ))}
            </div>
          )}

          {/* الأعمدة المكتشفة في ورقة الطلبة + معاينة سريعة لأول 3 صفوف */}
          {previewData.preview.detectedStudentColumns && (
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  الأعمدة المكتشفة في ورقة الطلبة
                  {previewData.preview.detectedStudentColumns.headerRowNumber
                    ? ` (صف العناوين #${previewData.preview.detectedStudentColumns.headerRowNumber})`
                    : ""}
                </h4>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                  {previewData.preview.detectedStudentColumns.detectionMode ===
                  "headers"
                    ? "مطابقة العناوين"
                    : previewData.preview.detectedStudentColumns
                          .detectionMode === "fallback_values"
                      ? "كشف تلقائي بالقيم (Fallback)"
                      : "غير مكتشف"}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="px-2 py-1 rounded-lg bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]">
                  الرقم الأكاديمي:{" "}
                  <strong>
                    {previewData.preview.detectedStudentColumns.mappedColumns
                      .academic_id ?? "غير موجود"}
                  </strong>
                </span>
                <span className="px-2 py-1 rounded-lg bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]">
                  الاسم:{" "}
                  <strong>
                    {previewData.preview.detectedStudentColumns.mappedColumns
                      .full_name ?? "غير موجود"}
                  </strong>
                </span>
                <span className="px-2 py-1 rounded-lg bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]">
                  النظري:{" "}
                  <strong>
                    {previewData.preview.detectedStudentColumns.mappedColumns
                      .theory_group ?? "غير موجود"}
                  </strong>
                </span>
                <span className="px-2 py-1 rounded-lg bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]">
                  العملي:{" "}
                  <strong>
                    {previewData.preview.detectedStudentColumns.mappedColumns
                      .practical_group ?? "غير موجود"}
                  </strong>
                </span>
              </div>

              {previewData.preview.detectedStudentColumns.rawHeaders.length >
                0 && (
                <p className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                  العناوين المقروءة:{" "}
                  {previewData.preview.detectedStudentColumns.rawHeaders.join(
                    " • "
                  )}
                </p>
              )}

              {previewData.preview.stats.validStudents === 0 &&
                (previewData.preview.rawStudentPreviewRows?.length ?? 0) > 0 && (
                  <div className="pt-2 space-y-1.5">
                    <p className="text-[11px] font-bold text-[#92400E] dark:text-[#F59E0B]">
                      معاينة أول 3 صفوف خام من ورقة الطلبة للتشخيص:
                    </p>
                    <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31]">
                      <table className="w-full text-[11px] text-right">
                        <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                          {previewData.preview.rawStudentPreviewRows?.map(
                            (rawRow, rIdx) => (
                              <tr key={rIdx}>
                                {rawRow.slice(0, 8).map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="p-2 border-e border-[#E2E8F0] dark:border-[#1E293B] whitespace-nowrap"
                                  >
                                    {cell || "—"}
                                  </td>
                                ))}
                              </tr>
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
            </div>
          )}

          {/* معاينة سريعة لأول 3 طلاب للتأكد البصري قبل الاعتماد */}
          {(previewData.preview.quickPreviewStudents?.length ?? 0) > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                معاينة سريعة لأول{" "}
                {previewData.preview.quickPreviewStudents?.length} صفوف طلبة
                للتأكد البصري قبل الاعتماد
              </h4>
              <div className="overflow-x-auto rounded-xl border border-emerald-500/25">
                <table className="w-full text-xs text-right">
                  <thead className="bg-emerald-500/10 text-emerald-800 dark:text-emerald-300">
                    <tr>
                      <th className="p-2">الصف</th>
                      <th className="p-2">الرقم الأكاديمي</th>
                      <th className="p-2">الاسم</th>
                      <th className="p-2">نظري</th>
                      <th className="p-2">عملي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {previewData.preview.quickPreviewStudents?.map((s) => (
                      <tr key={`qp-${s.academic_id}`}>
                        <td className="p-2 font-mono text-[11px]">
                          #{s.rowNumber}
                        </td>
                        <td className="p-2 font-mono font-bold" dir="ltr">
                          {s.academic_id}
                        </td>
                        <td className="p-2 font-semibold">{s.full_name}</td>
                        <td className="p-2">{s.theory_group || "—"}</td>
                        <td className="p-2">{s.practical_group || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* جدول الأخطاء إن وُجدت */}
          {previewData.preview.errors.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-rose-600 dark:text-rose-400">
                الصفوف المستبعدة بسبب أخطاء ({previewData.preview.errors.length})
              </h4>
              <div className="max-h-48 overflow-y-auto rounded-xl border border-rose-500/25">
                <table className="w-full text-xs text-right">
                  <thead className="bg-rose-500/10 text-rose-700 dark:text-rose-300 sticky top-0">
                    <tr>
                      <th className="p-2">الورقة</th>
                      <th className="p-2">الصف</th>
                      <th className="p-2">الحقل</th>
                      <th className="p-2">القيمة</th>
                      <th className="p-2">السبب</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {previewData.preview.errors.slice(0, 50).map((err, i) => (
                      <tr key={i}>
                        <td className="p-2">{err.sheetName}</td>
                        <td className="p-2 font-mono">{err.rowNumber}</td>
                        <td className="p-2 font-mono">{err.field}</td>
                        <td className="p-2 font-mono" dir="ltr">
                          {err.rawValue ?? "—"}
                        </td>
                        <td className="p-2">{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* عينة الطلبة */}
          {previewData.preview.studentsSample.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                عينة من الطلبة الصالحين (أول {previewData.preview.studentsSample.length} طالباً)
              </h4>
              <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
                <table className="w-full text-xs text-right">
                  <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
                    <tr>
                      <th className="p-2.5">الرقم الأكاديمي</th>
                      <th className="p-2.5">الاسم</th>
                      <th className="p-2.5">المستوى</th>
                      <th className="p-2.5">نظري</th>
                      <th className="p-2.5">عملي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {previewData.preview.studentsSample.map((s) => (
                      <tr key={s.academic_id}>
                        <td className="p-2.5 font-mono" dir="ltr">
                          {s.academic_id}
                        </td>
                        <td className="p-2.5 font-medium">{s.full_name}</td>
                        <td className="p-2.5">{s.level}</td>
                        <td className="p-2.5">{s.theory_group || "—"}</td>
                        <td className="p-2.5">{s.practical_group || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ملخص المقررات الموحّدة وجدول الشعب المكتشفة */}
          {previewData.preview.courses.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                المقررات الموحّدة المكتشفة ({previewData.preview.courses.length})
              </h4>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {previewData.preview.courses.map((c) => (
                  <span
                    key={c.code}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]"
                  >
                    <span className="font-mono text-[10px] text-[#1E40AF] dark:text-[#3B82F6] font-bold">
                      {c.code}
                    </span>
                    <span className="font-medium">{c.name}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {previewData.preview.sections.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                جدول الشعب المكتشفة للمراجعة البصرية ({previewData.preview.sections.length})
              </h4>
              <div className="max-h-64 overflow-y-auto overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-[#1E293B]">
                <table className="w-full text-xs text-right">
                  <thead className="bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] sticky top-0">
                    <tr>
                      <th className="p-2.5">الرمز</th>
                      <th className="p-2.5">المقرر</th>
                      <th className="p-2.5">النوع</th>
                      <th className="p-2.5">المجموعة المستهدفة</th>
                      <th className="p-2.5">المدرس</th>
                      <th className="p-2.5">القاعة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {previewData.preview.sections.map((sec, idx) => (
                      <tr key={`${sec.course_code}-${idx}`}>
                        <td className="p-2.5 font-mono" dir="ltr">
                          {sec.course_code}
                        </td>
                        <td className="p-2.5 font-medium">{sec.course_name}</td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              sec.section_type === "practical"
                                ? "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]"
                                : "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]"
                            }`}
                          >
                            {SECTION_TYPE_LABELS[sec.section_type] ??
                              sec.section_type}
                          </span>
                        </td>
                        <td className="p-2.5 font-semibold">
                          {sec.target_group || "الكل"}
                        </td>
                        <td className="p-2.5">{sec.lecturer_name || "—"}</td>
                        <td className="p-2.5">{sec.room || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
