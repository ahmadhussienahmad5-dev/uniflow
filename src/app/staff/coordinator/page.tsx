"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileSearch, FileSpreadsheet, Megaphone, Users } from "lucide-react";
import {
  StaffPortalShell,
  type StaffContextInfo,
} from "@/components/StaffPortalShell";
import {
  CoordinatorExcelImporter,
  type ProgramOption,
  type TermOption,
} from "@/components/staff/CoordinatorExcelImporter";
import {
  CoordinatorRosterManager,
  type RosterStats,
  type RosterStudentItem,
} from "@/components/staff/CoordinatorRosterManager";
import { AuditLogsPanel } from "@/components/staff/AuditLogsPanel";
import { StaffAnnouncementsManager } from "@/components/staff/StaffAnnouncementsManager";
import { staffFetch } from "@/lib/staff-api-client";

interface RosterApiResponse {
  students: RosterStudentItem[];
  stats: RosterStats;
  programs: ProgramOption[];
  terms: TermOption[];
  effectiveProgramId: string | null;
}

const EMPTY_STATS: RosterStats = {
  total: 0,
  activatedCount: 0,
  pendingCount: 0,
  activationRate: 0,
  boundDeviceCount: 0,
  theoryGroupCounts: {},
  practicalGroupCounts: {},
};

function CoordinatorDashboardContent({ info }: { info: StaffContextInfo }) {
  const [activeTab, setActiveTab] = useState<
    "roster" | "import" | "announcements" | "audit"
  >("roster");
  const [students, setStudents] = useState<RosterStudentItem[]>([]);
  const [stats, setStats] = useState<RosterStats>(EMPTY_STATS);
  const [programs, setPrograms] = useState<ProgramOption[]>([]);
  const [terms, setTerms] = useState<TermOption[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string>(
    info.programId ?? ""
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRoster = useCallback(async (programFilter: string) => {
    setLoading(true);
    setErrorMsg(null);
    const qs = programFilter
      ? `?programId=${encodeURIComponent(programFilter)}`
      : "";
    const res = await staffFetch<RosterApiResponse>(
      `/api/staff/coordinator/roster${qs}`
    );
    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? "تعذر تحميل بيانات التخصص.");
      setLoading(false);
      return;
    }

    setStudents(res.data.students ?? []);
    setStats(res.data.stats ?? EMPTY_STATS);
    setPrograms(res.data.programs ?? []);
    setTerms(res.data.terms ?? []);

    if (!programFilter && res.data.effectiveProgramId) {
      setSelectedProgramId(res.data.effectiveProgramId);
    } else if (!programFilter && res.data.programs?.length > 0) {
      setSelectedProgramId(res.data.programs[0].id);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const qs = selectedProgramId
      ? `?programId=${encodeURIComponent(selectedProgramId)}`
      : "";
    void staffFetch<RosterApiResponse>(
      `/api/staff/coordinator/roster${qs}`
    ).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? "تعذر تحميل بيانات التخصص.");
        setLoading(false);
        return;
      }
      setStudents(res.data.students ?? []);
      setStats(res.data.stats ?? EMPTY_STATS);
      setPrograms(res.data.programs ?? []);
      setTerms(res.data.terms ?? []);
      if (!selectedProgramId) {
        const defaultProg =
          res.data.effectiveProgramId ?? res.data.programs?.[0]?.id ?? "";
        if (defaultProg) setSelectedProgramId(defaultProg);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [selectedProgramId]);

  return (
    <div className="space-y-5">
      {/* شريط التبويبات ومحدّد البرنامج للمشرف الأعلى */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1.5 p-1 rounded-2xl bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] self-start">
          <button
            type="button"
            onClick={() => setActiveTab("roster")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === "roster"
                ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>كشف الطلبة والأجهزة ({stats.total})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("import")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === "import"
                ? "bg-[#D97706] dark:bg-[#F59E0B] text-white dark:text-[#0B1120]"
                : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>استيراد الإكسل الموحّد</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("announcements")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === "announcements"
                ? "bg-[#D97706] dark:bg-[#F59E0B] text-white dark:text-[#0B1120]"
                : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
            }`}
          >
            <Megaphone className="w-4 h-4" />
            <span>أخبار الاختبارات والإعلانات</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("audit")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === "audit"
                ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
            }`}
          >
            <FileSearch className="w-4 h-4" />
            <span>سجل التدقيق</span>
          </button>
        </div>

        {info.role === "super_admin" && programs.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8]">
              عرض برنامج:
            </span>
            <select
              value={selectedProgramId}
              onChange={(e) => setSelectedProgramId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs font-semibold outline-none"
            >
              <option value="">جميع البرامج</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.program_name} ({p.study_type})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs leading-relaxed break-words">
          {errorMsg}
        </div>
      )}

      {activeTab === "roster" && (
        <CoordinatorRosterManager
          students={students}
          stats={stats}
          loading={loading}
          onRefresh={() => void loadRoster(selectedProgramId)}
        />
      )}

      {activeTab === "import" && (
        <CoordinatorExcelImporter
          role={info.role}
          programs={programs}
          terms={terms}
          selectedProgramId={selectedProgramId || programs[0]?.id || ""}
          onProgramChange={(pid) => setSelectedProgramId(pid)}
          onImportCommitted={() => void loadRoster(selectedProgramId)}
        />
      )}

      {activeTab === "announcements" && (
        <StaffAnnouncementsManager role={info.role} />
      )}

      {activeTab === "audit" && <AuditLogsPanel />}
    </div>
  );
}

export default function StaffCoordinatorDashboardPage() {
  return (
    <StaffPortalShell
      allowedRoles={["coordinator", "super_admin"]}
      title="لوحة تشغيل منسق التخصص"
      subtitle="استيراد ملف الإكسل الموحّد، إدارة كشوفات الطلبة وأكواد التفعيل المؤقتة، وفك ارتباط الأجهزة برقابة Zero-Trust."
    >
      {(info) => <CoordinatorDashboardContent info={info} />}
    </StaffPortalShell>
  );
}
