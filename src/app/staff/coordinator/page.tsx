"use client";

import React from "react";
import {
  BookOpenCheck,
  FileSpreadsheet,
  KeyRound,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { StaffPortalShell } from "@/components/StaffPortalShell";

const COORDINATOR_MODULES = [
  {
    title: "استيراد كشوفات الطلبة (Roster Import)",
    description:
      "رفع وتحديث قوائم طلاب التخصص وتوزيع المجموعات النظرية (م1/م2) والعملية (A/B/C/D).",
    phase: "جاهز للمرحلة 2",
    icon: FileSpreadsheet,
    tone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
  },
  {
    title: "إصدار أكواد التفعيل المؤقتة",
    description:
      "توليد أكواد تفعيل آمنة (6 خانات مشفّرة بـ Hash) للطلبة الذين لم يصلهم بريد OTP الجامعي.",
    phase: "جاهز للمرحلة 2",
    icon: KeyRound,
    tone: "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]",
  },
  {
    title: "إدارة الشعب والتسجيلات",
    description:
      "إنشاء شعب المقررات (نظري، عملي، تمارين، تكميلي) وإسنادها لأعضاء هيئة التدريس وتسجيل الطلبة.",
    phase: "جاهز للمرحلة 2",
    icon: BookOpenCheck,
    tone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
  },
  {
    title: "إنذارات الغياب والحرمان والأعذار",
    description:
      "متابعة الطلبة المقتربين من نسبة الحرمان (25%) واعتماد الأعذار الطبية وتدقيق سجل التخصص.",
    phase: "جاهز للمرحلة 3",
    icon: ShieldAlert,
    tone: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400",
  },
];

export default function StaffCoordinatorDashboardPage() {
  return (
    <StaffPortalShell
      allowedRoles={["coordinator", "super_admin"]}
      title="لوحة منسق التخصص"
      subtitle="إدارة كشوفات الطلبة، الشعب الدراسية، وأكواد التفعيل ضمن نطاق تخصصك الأكاديمي فقط."
    >
      {(info) => (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                نطاق العزل الأكاديمي مفعّل (Program-Scoped RLS)
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                جميع استعلاماتك محصورة تلقائياً بتخصصك المسجّل في قاعدة البيانات
                {info.programId ? (
                  <>
                    {" "}
                    (معرّف البرنامج:{" "}
                    <code dir="ltr" className="font-mono text-[11px]">
                      {info.programId.slice(0, 8)}...
                    </code>
                    )
                  </>
                ) : (
                  ""
                )}
                . ستُفعّل أدوات الاستيراد وإدارة الشعب هنا في المرحلة الثانية.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {COORDINATOR_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.title}
                  className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${mod.tone}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]">
                      {mod.phase}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {mod.title}
                    </h3>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 leading-relaxed">
                      {mod.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </StaffPortalShell>
  );
}
