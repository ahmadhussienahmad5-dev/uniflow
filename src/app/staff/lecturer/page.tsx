"use client";

import React from "react";
import {
  CalendarClock,
  ClipboardCheck,
  QrCode,
  TrendingUp,
} from "lucide-react";
import { StaffPortalShell } from "@/components/StaffPortalShell";

const LECTURER_MODULES = [
  {
    title: "الشعب المسندة إليك",
    description:
      "عرض المقررات والشعب النظرية والعملية المسندة لك في الفصل النشط مع كشف الطلبة المسجلين.",
    phase: "جاهز للمرحلة 2",
    icon: CalendarClock,
    tone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
  },
  {
    title: "فتح جلسة تحضير ذكية (Dynamic QR & Code)",
    description:
      "إطلاق جلسة حضور مؤمّنة بمفتاح سري محصور بالخادم (secret_seed) ورمز متجدد يمنع التحضير بالنيابة.",
    phase: "جاهز للمرحلة 2",
    icon: QrCode,
    tone: "bg-[#FEF3C7] text-[#92400E] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B]",
  },
  {
    title: "كشف التحضير اليدوي والتعديل",
    description:
      "تسجيل الحضور أو الغياب أو الأعذار يدوياً مع إصدار إيصال موثّق ومنع التكرار تلقائياً.",
    phase: "جاهز للمرحلة 2",
    icon: ClipboardCheck,
    tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
  },
  {
    title: "تقارير نسب الحضور والغياب",
    description:
      "إحصائيات فورية لنسب حضور كل شعبة والطلبة المعرّضين لتجاوز نسبة الغياب المسموحة.",
    phase: "جاهز للمرحلة 3",
    icon: TrendingUp,
    tone: "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]",
  },
];

export default function StaffLecturerDashboardPage() {
  return (
    <StaffPortalShell
      allowedRoles={["lecturer", "super_admin"]}
      title="لوحة عضو هيئة التدريس"
      subtitle="إدارة جلسات الحضور والغياب للشعب المسندة إليك فقط بأمان Zero-Trust."
    >
      {() => (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {LECTURER_MODULES.map((mod) => {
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
      )}
    </StaffPortalShell>
  );
}
