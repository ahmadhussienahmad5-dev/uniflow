"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  BookOpen,
  Bot,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  FileText,
  FolderOpen,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import {
  formatTime12Ar,
  getDayLabel,
  RESOURCE_CATEGORY_LABELS,
  STATUS_LABELS,
} from "@/lib/utils";

interface SearchResultItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  href: string;
  color?: string;
  icon: React.ReactNode;
}

export function CommandPalette() {
  const router = useRouter();
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    courses,
    assignments,
    lectures,
    notes,
    resources,
    weeklySchedule,
    isAdmin,
  } = useUniFlow();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (commandPaletteOpen) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 30);
      return () => window.clearTimeout(id);
    }
  }, [commandPaletteOpen]);

  const closePalette = () => {
    setQuery("");
    setSelectedIndex(0);
    setCommandPaletteOpen(false);
  };

  const courseMap = useMemo(() => {
    const map = new Map<string, (typeof courses)[number]>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();

    const quickNav: SearchResultItem[] = [
      {
        id: "nav-dashboard",
        group: "انتقال سريع",
        title: "لوحة التحكم الرئيسية",
        subtitle: "نظرة عامة، المحاضرة القادمة، المؤقت",
        href: "/",
        icon: <LayoutDashboard className="w-4 h-4 text-indigo-400" />,
      },
      {
        id: "nav-courses",
        group: "انتقال سريع",
        title: "المواد الدراسية",
        subtitle: "إدارة المواد ونسب الإنجاز",
        href: "/courses",
        icon: <BookOpen className="w-4 h-4 text-emerald-400" />,
      },
      {
        id: "nav-assignments",
        group: "انتقال سريع",
        title: "التكاليف والمهام",
        subtitle: "القائمة ولوحة Kanban",
        href: "/assignments",
        icon: <CheckSquare className="w-4 h-4 text-amber-400" />,
      },
      {
        id: "nav-lectures",
        group: "انتقال سريع",
        title: "المحاضرات والملاحظات الذكية",
        subtitle: "الملاحظات الذكية Markdown/LaTeX",
        href: "/lectures",
        icon: <CalendarClock className="w-4 h-4 text-violet-400" />,
      },
      {
        id: "nav-schedule",
        group: "انتقال سريع",
        title: "الجدول الأسبوعي",
        subtitle: "حصص الأسبوع ومحاضرات اليوم",
        href: "/schedule",
        icon: <CalendarDays className="w-4 h-4 text-indigo-400" />,
      },
      {
        id: "nav-resources",
        group: "انتقال سريع",
        title: "مكتبة المراجع وبنك الملخصات",
        subtitle: "ملفات PDF، الروابط، وبنك ملخصات الدفعة",
        href: "/resources",
        icon: <FolderOpen className="w-4 h-4 text-cyan-400" />,
      },
      {
        id: "nav-flashcards",
        group: "انتقال سريع",
        title: "بطاقات المراجعة السريعة",
        subtitle: "بطاقات AI تفاعلية تعمل أوفلاين",
        href: "/flashcards",
        icon: <Layers className="w-4 h-4 text-fuchsia-400" />,
      },
      {
        id: "nav-grades",
        group: "انتقال سريع",
        title: "الدرجات والمعدل",
        subtitle: "حساب المعدل ومحاكي الاختبار النهائي",
        href: "/grades",
        icon: <Award className="w-4 h-4 text-emerald-400" />,
      },
      {
        id: "nav-assistant",
        group: "انتقال سريع",
        title: "المساعد الذكي الشخصي",
        subtitle: "الدردشة مع Gemini وتحليل الصور والصوت",
        href: "/assistant",
        icon: <Bot className="w-4 h-4 text-indigo-400" />,
      },
      {
        id: "nav-chat",
        group: "انتقال سريع",
        title: "دردشة الدفعة الذكية",
        subtitle: "غرف النقاش الثلاث (عام، A، B) ومشاركة الأكواد",
        href: "/chat",
        icon: <MessageSquare className="w-4 h-4 text-indigo-400" />,
      },
      ...(isAdmin
        ? [
            {
              id: "nav-admin",
              group: "انتقال سريع",
              title: "لوحة المسؤول (Admin Panel)",
              subtitle: "إدارة الطلاب والمجموعات والمواد",
              href: "/admin",
              icon: <ShieldCheck className="w-4 h-4 text-indigo-400" />,
            },
          ]
        : []),
      {
        id: "nav-settings",
        group: "انتقال سريع",
        title: "الإعدادات والنسخ الاحتياطي",
        subtitle: "تصدير JSON والبيانات التجريبية",
        href: "/settings",
        icon: <Settings className="w-4 h-4 text-zinc-400" />,
      },
    ];

    const dynamicItems: SearchResultItem[] = [
      ...courses.map((c) => ({
        id: `course-${c.id}`,
        group: "المواد الدراسية",
        title: `${c.name} (${c.code})`,
        subtitle: c.instructor ? `د. ${c.instructor.replace(/^د\.\s*/, "")}` : `${c.credit_hours} ساعات`,
        href: "/courses",
        color: c.color,
        icon: <BookOpen className="w-4 h-4" style={{ color: c.color }} />,
      })),
      ...assignments.map((a) => {
        const course = courseMap.get(a.course_id);
        return {
          id: `assignment-${a.id}`,
          group: "التكاليف والمهام",
          title: a.title,
          subtitle: `${course?.code ?? "مادة"} • ${STATUS_LABELS[a.status]}`,
          href: "/assignments",
          icon: <CheckSquare className="w-4 h-4 text-amber-400" />,
        };
      }),
      ...lectures.map((l) => {
        const course = courseMap.get(l.course_id);
        return {
          id: `lecture-${l.id}`,
          group: "المحاضرات",
          title: l.title,
          subtitle: `${course?.code ?? ""} • ${getDayLabel(l.day_of_week)} ${formatTime12Ar(l.start_time)}`,
          href: "/lectures",
          icon: <CalendarClock className="w-4 h-4 text-violet-400" />,
        };
      }),
      ...notes.map((n) => {
        const course = courseMap.get(n.course_id);
        return {
          id: `note-${n.id}`,
          group: "الملاحظات الذكية",
          title: n.title,
          subtitle: `${course?.name ?? "ملاحظة"} • ${n.content.slice(0, 45).replace(/\n/g, " ")}`,
          href: `/lectures?note=${n.id}`,
          icon: <FileText className="w-4 h-4 text-indigo-400" />,
        };
      }),
      ...weeklySchedule.map((w) => ({
        id: `weekly-${w.id}`,
        group: "الجدول الأسبوعي",
        title: w.subject_name,
        subtitle: `${getDayLabel(w.day_of_week)} • ${formatTime12Ar(
          w.start_time
        )} • ${w.room || w.session_type}`,
        href: "/schedule",
        icon: <CalendarDays className="w-4 h-4 text-indigo-400" />,
      })),
      ...resources.map((r) => {
        const course = courseMap.get(r.course_id);
        return {
          id: `resource-${r.id}`,
          group: "المراجع والملفات",
          title: r.title,
          subtitle: `${course?.code ?? ""} • ${RESOURCE_CATEGORY_LABELS[r.category]}`,
          href: "/resources",
          icon: <FolderOpen className="w-4 h-4 text-cyan-400" />,
        };
      }),
    ];

    if (!q) {
      return [...quickNav, ...dynamicItems.slice(0, 8)];
    }

    return [...dynamicItems, ...quickNav].filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [assignments, courseMap, courses, isAdmin, lectures, notes, query, resources, weeklySchedule]);

  const handleSelect = (href: string) => {
    closePalette();
    router.push(href);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      closePalette();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) =>
        results.length ? (i - 1 + results.length) % results.length : 0
      );
    } else if (e.key === "Enter" && results[selectedIndex]) {
      e.preventDefault();
      handleSelect(results[selectedIndex].href);
    }
  };

  if (!commandPaletteOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/70 backdrop-blur-sm"
      onClick={closePalette}
      role="dialog"
      aria-modal="true"
      aria-label="البحث الشامل"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
          <Search className="w-5 h-5 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="ابحث في المواد، التكاليف، المحاضرات، الملاحظات، والمراجع..."
            className="w-full bg-transparent text-sm sm:text-base outline-none text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
          />
          <button
            type="button"
            onClick={closePalette}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="إغلاق البحث"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-zinc-500">
              لا توجد نتائج مطابقة لـ «{query}»
            </div>
          ) : (
            results.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.href)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-start transition-colors ${
                    active
                      ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800/70 text-zinc-800 dark:text-zinc-200"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{item.title}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 bg-zinc-50 dark:bg-zinc-900/60">
          <span>استخدم الأسهم ↑ ↓ للتنقل و Enter للفتح</span>
          <kbd className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 font-mono">
            ESC
          </kbd>
        </div>
      </div>
    </div>
  );
}
