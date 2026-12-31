"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpLeft,
  Award,
  BookOpen,
  Bot,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Clock,
  Flame,
  FolderOpen,
  Layers,
  MapPin,
  MessageSquare,
  Radar,
  Settings,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { PomodoroTimer } from "@/components/PomodoroTimer";
import { AnnouncementsStrip } from "@/components/AnnouncementsStrip";
import { StaffAnnouncementsFeed } from "@/components/StaffAnnouncementsFeed";
import { HomeLiveAttendanceCard } from "@/components/HomeLiveAttendanceCard";
import { isStudentMode } from "@/lib/app-mode";
import { BatchPollsCard } from "@/components/BatchPollsCard";
import { ExamCountdownCard } from "@/components/ExamCountdownCard";
import { PullToRefresh } from "@/components/PullToRefresh";
import { SmartCurrentLectureCard } from "@/components/SmartCurrentLectureCard";
import { GROUP_LABELS, SESSION_TYPE_STYLES } from "@/lib/group-a-schedule";
import {
  findNextLecture,
  formatTime12Ar,
  getDayLabel,
  getRemainingTimeText,
  LECTURE_TYPE_LABELS,
  PRIORITY_LABELS,
  resolveEffectiveStatus,
  timeToMinutes,
} from "@/lib/utils";

export default function DashboardPage() {
  const {
    courses,
    lectures,
    assignments,
    studySessions,
    weeklySchedule,
    studentGroup,
    isAdmin,
    unreadChatCount,
    updateAssignment,
    refreshAll,
    isLoading,
  } = useUniFlow();

  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const courseMap = useMemo(() => {
    const map = new Map<string, (typeof courses)[number]>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const nextLectureInfo = useMemo(
    () => findNextLecture(lectures, now),
    [lectures, now]
  );

  const todaysSchedule = useMemo(() => {
    const day = now.getDay();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return weeklySchedule
      .filter((item) => {
        const grp = item.group_name || "all";
        return (
          item.day_of_week === day && (grp === "all" || grp === studentGroup)
        );
      })
      .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time))
      .map((item) => {
        const startM = timeToMinutes(item.start_time);
        const endM = timeToMinutes(item.end_time);
        const state: "ongoing" | "upcoming" | "ended" =
          nowMinutes >= startM && nowMinutes < endM
            ? "ongoing"
            : nowMinutes < startM
              ? "upcoming"
              : "ended";
        return { item, state };
      });
  }, [now, studentGroup, weeklySchedule]);

  // رادار التكاليف العاجلة (خلال 48 ساعة أو متأخرة وغير مكتملة)
  const urgentRadarAssignments = useMemo(() => {
    return assignments
      .filter((a) => resolveEffectiveStatus(a, now) !== "completed")
      .map((a) => ({
        assignment: a,
        timing: getRemainingTimeText(a.due_date, now),
        effectiveStatus: resolveEffectiveStatus(a, now),
      }))
      .filter((item) => item.timing.isWithin48Hours || item.timing.isOverdue)
      .sort(
        (a, b) =>
          new Date(a.assignment.due_date).getTime() -
          new Date(b.assignment.due_date).getTime()
      );
  }, [assignments, now]);

  // إحصائيات عامة وأسبوعية
  const stats = useMemo(() => {
    const totalAssignments = assignments.length;
    const completedAssignments = assignments.filter(
      (a) => a.status === "completed"
    ).length;
    const overdueCount = assignments.filter(
      (a) => resolveEffectiveStatus(a, now) === "overdue"
    ).length;
    const completionRate =
      totalAssignments > 0
        ? Math.round((completedAssignments / totalAssignments) * 100)
        : 0;

    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const weeklyMinutes = studySessions
      .filter((s) => new Date(s.started_at) >= sevenDaysAgo)
      .reduce((acc, s) => acc + s.duration_minutes, 0);

    return {
      totalAssignments,
      completedAssignments,
      overdueCount,
      completionRate,
      weeklyHours: (weeklyMinutes / 60).toFixed(1),
      weeklyMinutes,
    };
  }, [assignments, now, studySessions]);

  // توزيع دقائق المذاكرة آخر 7 أيام
  const weeklyBars = useMemo(() => {
    const bars: { label: string; minutes: number; dateKey: string }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dateKey = d.toISOString().slice(0, 10);
      const minutes = studySessions
        .filter((s) => s.started_at.slice(0, 10) === dateKey)
        .reduce((acc, s) => acc + s.duration_minutes, 0);
      bars.push({
        label: getDayLabel(d.getDay()).replace("ال", ""),
        minutes,
        dateKey,
      });
    }
    return bars;
  }, [now, studySessions]);

  const maxBarMinutes = Math.max(30, ...weeklyBars.map((b) => b.minutes));

  if (isLoading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-10 w-56 rounded-xl bg-[#E2E8F0] dark:bg-[#1E293B]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-[#E2E8F0] dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="h-64 lg:col-span-2 rounded-2xl bg-[#E2E8F0] dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]" />
          <div className="h-64 rounded-2xl bg-[#E2E8F0] dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]" />
        </div>
      </div>
    );
  }

  return (
    <PullToRefresh onRefresh={refreshAll}>
    <div className="space-y-6">
      {/* الترويسة */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            لوحة التحكم
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
            ملخص يومك الدراسي، المحاضرة القادمة، والتكاليف العاجلة في مكان واحد.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/assignments"
            className="px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-semibold transition-colors"
          >
            + إدارة التكاليف
          </Link>
          <Link
            href="/lectures"
            className="px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] text-xs font-semibold transition-colors"
          >
            الجدول والملاحظات
          </Link>
        </div>
      </div>

      {/* بطاقة التحضير السريع (مسح QR وقت المحاضرة) + المساعد الذكي */}
      <HomeLiveAttendanceCard />

      {/* بطاقة المحاضرة الحالية / القادمة الذكية */}
      <SmartCurrentLectureCard now={now} />

      {/* شريط الإعلانات الرسمية */}
      <AnnouncementsStrip />
      <StaffAnnouncementsFeed compact />

      {/* تصويتات الدفعة النشطة */}
      <BatchPollsCard />

      {/* بطاقات الوصول السريع لأقسام التطبيق */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            الوصول السريع للأقسام
          </h2>
          <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
            مجموعة {studentGroup}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
          {[
            { href: "/courses", label: "المواد", icon: BookOpen, tone: "text-[#1E40AF] dark:text-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border-[#1E40AF]/20 dark:border-[#3B82F6]/25" },
            { href: "/lectures", label: "المحاضرات والملاحظات", icon: CalendarClock, tone: "text-[#1E40AF] dark:text-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border-[#1E40AF]/20 dark:border-[#3B82F6]/25" },
            { href: "/assignments", label: "التكاليف", icon: CheckSquare, tone: "text-[#92400E] dark:text-[#F59E0B] bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border-[#D97706]/25 dark:border-[#F59E0B]/30" },
            { href: "/resources", label: "المراجع وبنك الملخصات", icon: FolderOpen, tone: "text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15 border-sky-200 dark:border-sky-500/25" },
            { href: "/flashcards", label: "بطاقات المراجعة", icon: Layers, tone: "text-[#1E40AF] dark:text-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border-[#1E40AF]/20 dark:border-[#3B82F6]/25" },
            { href: "/grades", label: "الدرجات", icon: Award, tone: "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/25" },
            { href: "/schedule", label: "الجدول", icon: CalendarDays, tone: "text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/15 border-sky-200 dark:border-sky-500/25" },
            { href: "/chat", label: "الدردشة", icon: MessageSquare, tone: "text-[#1E40AF] dark:text-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border-[#1E40AF]/20 dark:border-[#3B82F6]/25", badge: unreadChatCount },
            { href: "/assistant", label: "المساعد الذكي", icon: Bot, tone: "text-[#1E40AF] dark:text-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border-[#1E40AF]/20 dark:border-[#3B82F6]/25" },
            { href: "/settings", label: "الإعدادات", icon: Settings, tone: "text-[#475569] dark:text-[#94A3B8] bg-[#F5F7FA] dark:bg-[#0B1120] border-[#E2E8F0] dark:border-[#1E293B]" },
            ...(isAdmin && !isStudentMode()
              ? [{ href: "/admin", label: "لوحة المسؤول", icon: ShieldCheck, tone: "text-[#1E40AF] dark:text-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border-[#1E40AF]/30 dark:border-[#3B82F6]/30" }]
              : []),
          ].map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="relative rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3 flex items-center gap-2.5 hover:border-[#1E40AF] dark:hover:border-[#3B82F6] transition-colors"
              >
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${card.tone}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold truncate">{card.label}</span>
                {typeof card.badge === "number" && card.badge > 0 && (
                  <span className="ms-auto min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {card.badge > 99 ? "99+" : card.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      {/* مؤشرات سريعة */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border glass-card p-4">
          <div className="flex items-center justify-between text-[#475569] dark:text-[#94A3B8] text-xs">
            <span>المواد المسجلة</span>
            <BookOpen className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
          </div>
          <p className="text-2xl font-extrabold mt-2 text-[#0F172A] dark:text-[#F8FAFC]">{courses.length}</p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
            {courses.reduce((sum, c) => sum + c.credit_hours, 0)} ساعة معتمدة
          </p>
        </div>

        <div className="rounded-2xl border glass-card p-4">
          <div className="flex items-center justify-between text-[#475569] dark:text-[#94A3B8] text-xs">
            <span>نسبة الإنجاز</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-extrabold mt-2 text-[#0F172A] dark:text-[#F8FAFC]">{stats.completionRate}%</p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
            {stats.completedAssignments} من {stats.totalAssignments} تكليف
          </p>
        </div>

        <div className="rounded-2xl border glass-card p-4">
          <div className="flex items-center justify-between text-[#475569] dark:text-[#94A3B8] text-xs">
            <span>مذاكرة الأسبوع</span>
            <Flame className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B]" />
          </div>
          <p className="text-2xl font-extrabold mt-2 text-[#0F172A] dark:text-[#F8FAFC]">{stats.weeklyHours} س</p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
            {stats.weeklyMinutes} دقيقة مسجلة
          </p>
        </div>

        <div className="rounded-2xl border glass-card p-4">
          <div className="flex items-center justify-between text-[#475569] dark:text-[#94A3B8] text-xs">
            <span>مهام عاجلة / متأخرة</span>
            <AlertTriangle
              className={`w-4 h-4 ${
                stats.overdueCount > 0 ? "text-red-500" : "text-[#D97706] dark:text-[#F59E0B]"
              }`}
            />
          </div>
          <p className="text-2xl font-extrabold mt-2 text-[#0F172A] dark:text-[#F8FAFC]">
            {urgentRadarAssignments.length}
          </p>
          <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
            {stats.overdueCount > 0
              ? `${stats.overdueCount} متجاوزة للموعد`
              : "خلال الـ 48 ساعة القادمة"}
          </p>
        </div>
      </div>

      {/* الشبكة الرئيسية: المحاضرة القادمة + العدّاد التنازلي للاختبار + الرادار + المؤقت */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* العمود الأيمن: الاختبار القادم + المحاضرة القادمة + محاضرات اليوم + رادار التكاليف */}
        <div className="lg:col-span-2 space-y-4">
          {/* بطاقة الاختبار القادم بعدّاد تنازلي حي */}
          <ExamCountdownCard />

          {/* بطاقة المحاضرة القادمة */}
          <div className="rounded-2xl border glass-card p-5 relative overflow-hidden">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">المحاضرة القادمة</h2>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    تحديث تلقائي حسب اليوم والوقت الحالي
                  </p>
                </div>
              </div>

              <Link
                href="/lectures"
                className="text-xs font-semibold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB] flex items-center gap-1"
              >
                <span>الجدول الكامل</span>
                <ArrowUpLeft className="w-3.5 h-3.5" />
              </Link>
            </div>

            {nextLectureInfo ? (
              (() => {
                const { lecture, status, minutesUntilStart, minutesRemaining } =
                  nextLectureInfo;
                const course = courseMap.get(lecture.course_id);
                const hoursUntil = Math.floor(minutesUntilStart / 60);
                const minsUntil = minutesUntilStart % 60;

                return (
                  <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className="w-1.5 self-stretch rounded-full shrink-0"
                        style={{ backgroundColor: course?.color ?? "#1E40AF" }}
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                            style={{
                              backgroundColor: `${course?.color ?? "#1E40AF"}20`,
                              color: course?.color ?? "#3B82F6",
                            }}
                          >
                            {course?.code ?? "مادة"}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded-md bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                            {LECTURE_TYPE_LABELS[lecture.lecture_type]}
                          </span>
                          {status === "ongoing" && (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              جارية الآن • متبقي {minutesRemaining} د
                            </span>
                          )}
                          {status === "upcoming_today" && (
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] border border-[#D97706]/30 dark:border-[#F59E0B]/30">
                              اليوم بعد{" "}
                              {hoursUntil > 0
                                ? `${hoursUntil} س و ${minsUntil} د`
                                : `${minsUntil} دقيقة`}
                            </span>
                          )}
                          {status === "upcoming_week" && (
                            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                              {getDayLabel(lecture.day_of_week)} القادم
                            </span>
                          )}
                        </div>

                        <h3 className="text-base font-bold truncate text-[#0F172A] dark:text-[#F8FAFC]">
                          {lecture.title}
                        </h3>
                        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                          {course?.name}{" "}
                          {course?.instructor ? `• ${course.instructor}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 text-xs text-[#475569] dark:text-[#94A3B8] shrink-0">
                      <span className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        <Clock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                        {formatTime12Ar(lecture.start_time)} -{" "}
                        {formatTime12Ar(lecture.end_time)}
                      </span>
                      {lecture.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {lecture.location}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="rounded-xl border border-dashed border-[#E2E8F0] dark:border-[#1E293B] p-6 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
                لا توجد محاضرات مضافة بعد. أضف جدولك الأسبوعي من صفحة المحاضرات.
              </div>
            )}
          </div>

          {/* بطاقة محاضرات اليوم من الجدول الأسبوعي */}
          <div className="rounded-2xl border glass-card p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    محاضرات اليوم ({getDayLabel(now.getDay())}) • مجموعة {studentGroup}
                  </h2>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    المحاضرات المشتركة وحصص مجموعتك لليوم
                  </p>
                </div>
              </div>

              <Link
                href="/schedule"
                className="text-xs font-semibold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB] flex items-center gap-1"
              >
                <span>الجدول الأسبوعي</span>
                <ArrowUpLeft className="w-3.5 h-3.5" />
              </Link>
            </div>

            {todaysSchedule.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E2E8F0] dark:border-[#1E293B] p-5 text-center space-y-2">
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  لا توجد حصص مجدولة ليوم {getDayLabel(now.getDay())} في الجدول الأسبوعي.
                </p>
                <Link
                  href="/schedule"
                  className="inline-block text-xs font-bold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB]"
                >
                  افتح الجدول الأسبوعي لإضافة حصص أو تحميل جدول مجموعة A
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {todaysSchedule.map(({ item, state }) => {
                  const style = SESSION_TYPE_STYLES[item.session_type];
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      style={{
                        borderInlineStartWidth: "4px",
                        borderInlineStartColor: style.accent,
                      }}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${style.badge}`}
                          >
                            {item.session_type}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                            {GROUP_LABELS[item.group_name ?? "all"]}
                          </span>
                          {state === "ongoing" && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              جارية الآن
                            </span>
                          )}
                          {state === "upcoming" && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                              قادمة
                            </span>
                          )}
                          {state === "ended" && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8]">
                              انتهت
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold truncate text-[#0F172A] dark:text-[#F8FAFC]">
                          {item.subject_name}
                        </p>
                        <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                          {item.lecturer ? `${item.lecturer}` : ""}
                          {item.lecturer && item.room ? " • " : ""}
                          {item.room ? item.room : ""}
                        </p>
                      </div>

                      <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5 shrink-0">
                        <Clock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                        <span>
                          {formatTime12Ar(item.start_time)} -{" "}
                          {formatTime12Ar(item.end_time)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* رادار التكاليف العاجلة (48 ساعة) */}
          <div className="rounded-2xl border glass-card p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] flex items-center justify-center">
                  <Radar className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">رادار التكاليف العاجلة</h2>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    المهام المستحقة خلال 48 ساعة أو المتأخرة عن الموعد
                  </p>
                </div>
              </div>
              <Link
                href="/assignments"
                className="text-xs font-semibold text-[#1E40AF] hover:text-[#1E3A8A] dark:text-[#3B82F6] dark:hover:text-[#2563EB]"
              >
                عرض الكل
              </Link>
            </div>

            {urgentRadarAssignments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E2E8F0] dark:border-[#1E293B] p-6 text-center text-xs text-[#475569] dark:text-[#94A3B8]">
                رائع! لا توجد تكاليف عاجلة خلال الـ 48 ساعة القادمة.
              </div>
            ) : (
              <div className="space-y-2.5">
                {urgentRadarAssignments.map(({ assignment, timing, effectiveStatus }) => {
                  const course = courseMap.get(assignment.course_id);
                  const isOverdue = effectiveStatus === "overdue";
                  return (
                    <div
                      key={assignment.id}
                      className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isOverdue
                          ? "border-red-500/40 bg-red-500/8"
                          : "border-amber-500/35 bg-amber-500/8"
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                          style={{ backgroundColor: course?.color ?? "#D97706" }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold truncate text-[#0F172A] dark:text-[#F8FAFC]">
                              {assignment.title}
                            </p>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isOverdue
                                  ? "bg-red-500/20 text-red-600 dark:text-red-300"
                                  : "bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]"
                              }`}
                            >
                              {isOverdue ? "متأخر" : PRIORITY_LABELS[assignment.priority]}
                            </span>
                          </div>
                          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                            {course?.code ?? "مادة"} •{" "}
                            <span
                              className={`font-semibold ${
                                isOverdue
                                  ? "text-red-600 dark:text-red-300"
                                  : "text-[#92400E] dark:text-[#F59E0B]"
                              }`}
                            >
                              {timing.text}
                            </span>
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void updateAssignment(assignment.id, {
                            status: "completed",
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>إنجاز</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* العمود الأيسر: مؤقت Pomodoro + إحصائيات المذاكرة الأسبوعية */}
        <div className="space-y-4">
          <PomodoroTimer />

          {/* إحصائيات المذاكرة الأسبوعية */}
          <div className="rounded-2xl border glass-card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">إحصائيات الإنجاز الأسبوعي</h3>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  دقائق المذاكرة خلال آخر 7 أيام
                </p>
              </div>
              <span className="text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]">
                {stats.weeklyMinutes} د
              </span>
            </div>

            <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
              {weeklyBars.map((bar) => {
                const heightPct = Math.max(
                  8,
                  Math.round((bar.minutes / maxBarMinutes) * 100)
                );
                return (
                  <div
                    key={bar.dateKey}
                    className="flex flex-col items-center gap-1.5 h-full justify-end"
                  >
                    <span className="text-[10px] text-[#475569] dark:text-[#94A3B8] tabular-nums">
                      {bar.minutes > 0 ? bar.minutes : ""}
                    </span>
                    <div className="w-full max-w-[26px] flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-lg transition-all ${
                          bar.minutes > 0
                            ? "bg-[#1E40AF] dark:bg-[#3B82F6]"
                            : "bg-[#E2E8F0] dark:bg-[#1E293B]"
                        }`}
                        style={{ height: `${heightPct}%` }}
                        title={`${bar.label}: ${bar.minutes} دقيقة`}
                      />
                    </div>
                    <span className="text-[10px] text-[#475569] dark:text-[#94A3B8] truncate">
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
    </PullToRefresh>
  );
}
