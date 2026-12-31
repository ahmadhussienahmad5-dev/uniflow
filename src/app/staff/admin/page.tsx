"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpenCheck,
  Building2,
  FileSearch,
  FileSpreadsheet,
  GraduationCap,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  StaffPortalShell,
  type StaffContextInfo,
} from "@/components/StaffPortalShell";
import {
  AdminTermsProgramsManager,
} from "@/components/staff/AdminTermsProgramsManager";
import {
  AdminStaffManager,
  type StaffMemberItem,
} from "@/components/staff/AdminStaffManager";
import {
  AdminSectionAssignmentManager,
  type CourseSectionItem,
} from "@/components/staff/AdminSectionAssignmentManager";
import { AuditLogsPanel } from "@/components/staff/AuditLogsPanel";
import { AdminSecurityPanel } from "@/components/staff/AdminSecurityPanel";
import { StaffAnnouncementsManager } from "@/components/staff/StaffAnnouncementsManager";
import type {
  ProgramOption,
  TermOption,
} from "@/components/staff/CoordinatorExcelImporter";
import { staffFetch } from "@/lib/staff-api-client";
import { isStaffMode } from "@/lib/app-mode";

type AdminTab =
  | "staff"
  | "sections"
  | "structure"
  | "announcements"
  | "security"
  | "audit";

function StaffAdminDashboardContent({ info }: { info: StaffContextInfo }) {
  const [activeTab, setActiveTab] = useState<AdminTab>("staff");
  const [terms, setTerms] = useState<TermOption[]>([]);
  const [programs, setPrograms] = useState<ProgramOption[]>([]);
  const [staff, setStaff] = useState<StaffMemberItem[]>([]);
  const [sections, setSections] = useState<CourseSectionItem[]>([]);
  const [selectedTermId, setSelectedTermId] = useState("");
  const [selectedProgramId, setSelectedProgramId] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAllAdminData = useCallback(
    async (termFilter: string, progFilter: string) => {
      setErrorMsg(null);
      const secParams = new URLSearchParams();
      if (termFilter) secParams.set("termId", termFilter);
      if (progFilter) secParams.set("programId", progFilter);
      const secQuery = secParams.toString() ? `?${secParams.toString()}` : "";

      const [termsRes, progsRes, staffRes, secRes] = await Promise.all([
        staffFetch<{ terms: TermOption[] }>("/api/staff/admin/terms"),
        staffFetch<{ programs: ProgramOption[] }>("/api/staff/admin/programs"),
        staffFetch<{ staff: StaffMemberItem[] }>("/api/staff/admin/staff"),
        staffFetch<{ sections: CourseSectionItem[] }>(
          `/api/staff/admin/sections${secQuery}`
        ),
      ]);

      const firstError =
        termsRes.error || progsRes.error || staffRes.error || secRes.error;
      if (firstError) {
        setErrorMsg(firstError);
      }

      if (termsRes.ok && termsRes.data) setTerms(termsRes.data.terms ?? []);
      if (progsRes.ok && progsRes.data)
        setPrograms(progsRes.data.programs ?? []);
      if (staffRes.ok && staffRes.data) setStaff(staffRes.data.staff ?? []);
      if (secRes.ok && secRes.data) setSections(secRes.data.sections ?? []);
    },
    []
  );

  useEffect(() => {
    let active = true;
    const secParams = new URLSearchParams();
    if (selectedTermId) secParams.set("termId", selectedTermId);
    if (selectedProgramId) secParams.set("programId", selectedProgramId);
    const secQuery = secParams.toString() ? `?${secParams.toString()}` : "";

    void Promise.all([
      staffFetch<{ terms: TermOption[] }>("/api/staff/admin/terms"),
      staffFetch<{ programs: ProgramOption[] }>("/api/staff/admin/programs"),
      staffFetch<{ staff: StaffMemberItem[] }>("/api/staff/admin/staff"),
      staffFetch<{ sections: CourseSectionItem[] }>(
        `/api/staff/admin/sections${secQuery}`
      ),
    ]).then(([termsRes, progsRes, staffRes, secRes]) => {
      if (!active) return;
      const firstError =
        termsRes.error || progsRes.error || staffRes.error || secRes.error;
      if (firstError) setErrorMsg(firstError);
      if (termsRes.ok && termsRes.data) setTerms(termsRes.data.terms ?? []);
      if (progsRes.ok && progsRes.data)
        setPrograms(progsRes.data.programs ?? []);
      if (staffRes.ok && staffRes.data) setStaff(staffRes.data.staff ?? []);
      if (secRes.ok && secRes.data) setSections(secRes.data.sections ?? []);
    });

    return () => {
      active = false;
    };
  }, [selectedTermId, selectedProgramId]);

  const activeTerm = terms.find((t) => t.is_active);

  return (
    <div className="space-y-5">
      {/* شريط الحالة والصلاحية المزدوجة */}
      <div className="rounded-2xl border border-[#BFDBFE] dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.1)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              لوحة التشغيل الإدارية العليا (Zero-Trust + MFA AAL2)
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              الفصل النشط:{" "}
              <strong>{activeTerm?.name ?? "غير محدد بعد"}</strong> • البرامج:{" "}
              <strong>{programs.length}</strong> • الكادر:{" "}
              <strong>{staff.length}</strong> • الشعب:{" "}
              <strong>{sections.length}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/staff/coordinator"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] dark:bg-[#F59E0B] text-white dark:text-[#0B1120] text-xs font-bold transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>استيراد الإكسل وكشوفات الطلبة</span>
          </Link>
          {!isStaffMode() && (
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] text-white text-xs font-bold transition-colors"
            >
              <GraduationCap className="w-4 h-4" />
              <span>واجهة الطالب</span>
            </Link>
          )}
        </div>
      </div>

      {/* تبويبات لوحة المشرف الأعلى */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("staff")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === "staff"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8]"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>الكادر والأدوار ({staff.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("sections")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === "sections"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8]"
          }`}
        >
          <BookOpenCheck className="w-4 h-4" />
          <span>إسناد الشعب ({sections.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("structure")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === "structure"
              ? "bg-[#D97706] dark:bg-[#F59E0B] text-white dark:text-[#0B1120]"
              : "text-[#475569] dark:text-[#94A3B8]"
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>الفصول والبرامج</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("announcements")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === "announcements"
              ? "bg-[#D97706] dark:bg-[#F59E0B] text-white dark:text-[#0B1120]"
              : "text-[#475569] dark:text-[#94A3B8]"
          }`}
        >
          <Megaphone className="w-4 h-4" />
          <span>أخبار الاختبارات والإعلانات</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("security")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === "security"
              ? "bg-rose-600 text-white"
              : "text-[#475569] dark:text-[#94A3B8]"
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          <span>الأمان والتنبيهات</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("audit")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === "audit"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8]"
          }`}
        >
          <FileSearch className="w-4 h-4" />
          <span>سجل التدقيق</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs leading-relaxed break-words">
          {errorMsg}
        </div>
      )}

      {activeTab === "staff" && (
        <AdminStaffManager
          currentUserId={info.userId}
          staff={staff}
          programs={programs}
          onRefresh={() =>
            void loadAllAdminData(selectedTermId, selectedProgramId)
          }
        />
      )}

      {activeTab === "sections" && (
        <AdminSectionAssignmentManager
          sections={sections}
          staff={staff}
          terms={terms}
          programs={programs}
          selectedTermId={selectedTermId}
          selectedProgramId={selectedProgramId}
          onTermChange={setSelectedTermId}
          onProgramChange={setSelectedProgramId}
          onRefresh={() =>
            void loadAllAdminData(selectedTermId, selectedProgramId)
          }
        />
      )}

      {activeTab === "structure" && (
        <AdminTermsProgramsManager
          terms={terms}
          programs={programs}
          onRefresh={() =>
            void loadAllAdminData(selectedTermId, selectedProgramId)
          }
        />
      )}

      {activeTab === "announcements" && (
        <StaffAnnouncementsManager role={info.role} />
      )}

      {activeTab === "security" && (
        <AdminSecurityPanel currentUserId={info.userId} />
      )}

      {activeTab === "audit" && <AuditLogsPanel />}
    </div>
  );
}

export default function StaffAdminDashboardPage() {
  return (
    <StaffPortalShell
      allowedRoles={["super_admin"]}
      title="لوحة المشرف الأعلى للنظام"
      subtitle="إدارة الفصول الدراسية، البرامج الأكاديمية، حسابات الكادر والأدوار، وإسناد الشعب الدراسية برقابة Zero-Trust."
    >
      {(info) => <StaffAdminDashboardContent info={info} />}
    </StaffPortalShell>
  );
}
