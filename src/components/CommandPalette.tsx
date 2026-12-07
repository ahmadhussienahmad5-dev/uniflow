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
  FolderGit2,
  FolderOpen,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { ChatMessage, ChatRoomId } from "@/types/uniflow";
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

const ROOM_LABELS: Record<ChatRoomId, string> = {
  general: "عام للدفعة",
  group_a: "مجموعة A",
  group_b: "مجموعة B",
};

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
    sharedSummaries,
    weeklySchedule,
    isAdmin,
    isDemoMode,
    isOfflineActive,
  } = useUniFlow();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [chatSearchMessages, setChatSearchMessages] = useState<ChatMessage[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!commandPaletteOpen) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);

    // تحميل رسائل الدردشة من الكاش المحلي ثم تحديثها من Supabase إن أمكن
    try {
      const raw = window.localStorage.getItem(
        isDemoMode ? "uniflow_demo_chat_v2" : "uniflow_chat_cache_v2"
      );
      if (raw) {
        const parsed = JSON.parse(raw) as { messages?: ChatMessage[] };
        if (Array.isArray(parsed.messages)) {
          setChatSearchMessages(parsed.messages);
        }
      }
    } catch {
      // تجاهل
    }

    if (isSupabaseConfigured() && !isDemoMode && !isOfflineActive) {
      const supabase = createClient();
      if (supabase) {
        void supabase
          .from("chat_messages")
          .select("id, room_id, user_id, sender_name, sender_group, content, course_tag, is_pinned, created_at")
          .order("created_at", { ascending: false })
          .limit(200)
          .then(({ data }) => {
            if (Array.isArray(data)) {
              setChatSearchMessages(data as ChatMessage[]);
            }
          });
      }
    }

    return () => window.clearTimeout(id);
  }, [commandPaletteOpen, isDemoMode, isOfflineActive]);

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
        icon: <LayoutDashboard className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
      },
      {
        id: "nav-courses",
        group: "انتقال سريع",
        title: "المواد الدراسية",
        subtitle: "إدارة المواد ونسب الإنجاز",
        href: "/courses",
        icon: <BookOpen className="w-4 h-4 text-emerald-500" />,
      },
      {
        id: "nav-assignments",
        group: "انتقال سريع",
        title: "التكاليف والمهام",
        subtitle: "القائمة ولوحة Kanban",
        href: "/assignments",
        icon: <CheckSquare className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B]" />,
      },
      {
        id: "nav-lectures",
        group: "انتقال سريع",
        title: "المحاضرات والملاحظات الذكية",
        subtitle: "الملاحظات الذكية Markdown/LaTeX",
        href: "/lectures",
        icon: <CalendarClock className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
      },
      {
        id: "nav-schedule",
        group: "انتقال سريع",
        title: "الجدول الأسبوعي",
        subtitle: "حصص الأسبوع ومحاضرات اليوم",
        href: "/schedule",
        icon: <CalendarDays className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
      },
      {
        id: "nav-resources",
        group: "انتقال سريع",
        title: "مكتبة المراجع وبنك الملخصات",
        subtitle: "ملفات PDF، الروابط، وبنك ملخصات الدفعة",
        href: "/resources",
        icon: <FolderOpen className="w-4 h-4 text-sky-500" />,
      },
      {
        id: "nav-flashcards",
        group: "انتقال سريع",
        title: "بطاقات المراجعة السريعة",
        subtitle: "بطاقات تفاعلية تعمل أوفلاين",
        href: "/flashcards",
        icon: <Layers className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
      },
      {
        id: "nav-grades",
        group: "انتقال سريع",
        title: "الدرجات والمعدل",
        subtitle: "حساب المعدل ومحاكي الاختبار النهائي",
        href: "/grades",
        icon: <Award className="w-4 h-4 text-emerald-500" />,
      },
      {
        id: "nav-assistant",
        group: "انتقال سريع",
        title: "المساعد الذكي الشخصي",
        subtitle: "الدردشة مع Gemini وتحليل الصور والصوت",
        href: "/assistant",
        icon: <Bot className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
      },
      {
        id: "nav-chat",
        group: "انتقال سريع",
        title: "دردشة الدفعة",
        subtitle: "غرف النقاش الثلاث (عام، A، B) ومشاركة الأكواد",
        href: "/chat",
        icon: <MessageSquare className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
      },
      ...(isAdmin
        ? [
            {
              id: "nav-admin",
              group: "انتقال سريع",
              title: "لوحة المسؤول (Admin Panel)",
              subtitle: "إدارة الطلاب والمجموعات والمواد",
              href: "/admin",
              icon: <ShieldCheck className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
            },
          ]
        : []),
      {
        id: "nav-settings",
        group: "انتقال سريع",
        title: "الإعدادات والنسخ الاحتياطي",
        subtitle: "تصدير JSON والبيانات التجريبية",
        href: "/settings",
        icon: <Settings className="w-4 h-4 text-[#475569] dark:text-[#94A3B8]" />,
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
          icon: <CheckSquare className="w-4 h-4 text-[#D97706] dark:text-[#F59E0B]" />,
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
          icon: <CalendarClock className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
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
          icon: <FileText className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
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
        icon: <CalendarDays className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
      })),
      ...resources.map((r) => {
        const course = courseMap.get(r.course_id);
        const isDrive =
          r.source_type === "gdrive" ||
          (r.external_url ?? "").includes("drive.google.com") ||
          (r.external_url ?? "").includes("docs.google.com");
        return {
          id: `resource-${r.id}`,
          group: isDrive ? "مراجع Google Drive" : "المراجع والملفات",
          title: r.title,
          subtitle: `${course?.code ?? ""} • ${RESOURCE_CATEGORY_LABELS[r.category]}${r.external_url ? ` • ${r.external_url}` : ""}`,
          href: "/resources",
          icon: isDrive ? (
            <FolderGit2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <FolderOpen className="w-4 h-4 text-sky-500" />
          ),
        };
      }),
      ...courses
        .filter((c) => Boolean(c.drive_folder_url?.trim()))
        .map((c) => ({
          id: `course-drive-${c.id}`,
          group: "مراجع Google Drive",
          title: `مجلد Drive: ${c.name} (${c.code})`,
          subtitle: c.drive_folder_url ?? "",
          href: "/courses",
          icon: <FolderGit2 className="w-4 h-4 text-emerald-500" />,
        })),
      ...sharedSummaries
        .filter((s) => s.status === "approved")
        .map((s) => ({
          id: `summary-${s.id}`,
          group: "بنك ملخصات الدفعة",
          title: s.title,
          subtitle: `${s.course_name || "مادة"} • إعداد ${s.author_name || "طالب"} • ${s.content.slice(0, 40).replace(/\n/g, " ")}`,
          href: `/resources?tab=summaries&summaryId=${encodeURIComponent(s.id)}`,
          icon: <Users className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
        })),
      ...chatSearchMessages.map((m) => ({
        id: `chat-${m.id}`,
        group: "رسائل الدردشة",
        title: `${m.sender_name || "طالب"}: ${m.content.slice(0, 55).replace(/\n/g, " ")}`,
        subtitle: `${ROOM_LABELS[m.room_id] ?? "الدردشة"}${m.course_tag ? ` • ${m.course_tag}` : ""}`,
        href: `/chat?room=${encodeURIComponent(m.room_id)}&msg=${encodeURIComponent(m.id)}`,
        icon: <MessageSquare className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />,
      })),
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
  }, [assignments, chatSearchMessages, courseMap, courses, isAdmin, lectures, notes, query, resources, sharedSummaries, weeklySchedule]);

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
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/60"
      onClick={closePalette}
      role="dialog"
      aria-modal="true"
      aria-label="البحث الشامل"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E2E8F0] dark:border-[#1E293B]">
          <Search className="w-5 h-5 text-[#475569] dark:text-[#94A3B8] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="ابحث في المواد، الملاحظات، التكاليف، Drive، الملخصات، والدردشة..."
            className="w-full bg-transparent text-sm sm:text-base outline-none text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-[#475569] dark:placeholder:text-[#94A3B8]"
          />
          <button
            type="button"
            onClick={closePalette}
            className="p-1 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
            aria-label="إغلاق البحث"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#475569] dark:text-[#94A3B8]">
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
                      ? "bg-[#EFF6FF] text-[#1E40AF] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6]"
                      : "hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-center shrink-0">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{item.title}</p>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8] shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-[#E2E8F0] dark:border-[#1E293B] text-[11px] text-[#475569] dark:text-[#94A3B8] bg-[#F5F7FA] dark:bg-[#0B1120]">
          <span>استخدم الأسهم ↑ ↓ للتنقل و Enter للفتح</span>
          <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] font-mono">
            ESC
          </kbd>
        </div>
      </div>
    </div>
  );
}
