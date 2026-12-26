"use client";

import React from "react";
import Link from "next/link";
import {
  Building2,
  CalendarRange,
  FileSearch,
  GraduationCap,
  KeyRound,
  ShieldCheck,
  Users,
} from "lucide-react";
import { StaffPortalShell } from "@/components/StaffPortalShell";

const ADMIN_MODULES = [
  {
    title: "الفصول الدراسية والبرامج الأكاديمية",
    description:
      "إدارة academic_terms وprograms وتفعيل الفصل الحالي وربط الكليات والتخصصات.",
    phase: "جاهز للمرحلة 2",
    icon: Building2,
    tone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
  },
  {
    title: "إدارة الأدوار والصلاحيات (Zero-Trust)",
    description:
      "تعيين وتعديل أدوار المنسقين والدكاترة عبر service_role فقط مع حماية RLS الكاملة.",
    phase: "جاهز للمرحلة 2",
    icon: KeyRound,
    tone: "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]",
  },
  {
    title: "كشوفات الطلبة والأجهزة المرتبطة",
    description:
      "الإشراف الشامل على students_roster، فك ارتباط الأجهزة المفقودة، ومتابعة نسب التفعيل.",
    phase: "جاهز للمرحلة 2",
    icon: Users,
    tone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
  },
  {
    title: "سجل التدقيق غير القابل للتعديل (Audit Logs)",
    description:
      "استعراض جميع عمليات التفعيل وتغيير الصلاحيات وتعديل التحضير بسجل Append-Only موثّق.",
    phase: "جاهز للمرحلة 3",
    icon: FileSearch,
    tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
  },
];

export default function StaffAdminDashboardPage() {
  return (
    <StaffPortalShell
      allowedRoles={["super_admin"]}
      title="لوحة المشرف الأعلى للنظام"
      subtitle="إدارة البنية المؤسسية والصلاحيات الكاملة لنظام الحضور والغياب الجامعي في UniFlow."
    >
      {(info) => (
        <div className="space-y-6">
          {/* بطاقة ملخص الصلاحية المزدوجة وحالة الأمان */}
          <div className="rounded-2xl border border-[#BFDBFE] dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.1)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#1E40AF] dark:bg-[#3B82F6] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  البنية الأساسية والأمان الصارم جاهزان (Phase 1)
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  حسابك ({info.email}) يملك صلاحية{" "}
                  <span className="font-mono font-bold">super_admin</span> مع
                  إمكانية التبديل الفوري إلى واجهة الطالب لاختبار التحضير بسجلك الأكاديمي.
                </p>
              </div>
            </div>

            <Link
              href="/"
              className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-semibold transition-colors"
            >
              <GraduationCap className="w-4 h-4" />
              <span>الانتقال لواجهة الطالب</span>
            </Link>
          </div>

          {/* شبكة الوحدات الجاهزة للمرحلة 2 و 3 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ADMIN_MODULES.map((mod) => {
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
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]">
                      <CalendarRange className="w-3 h-3" />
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
