"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Bot,
  CloudOff,
  Code2,
  Filter,
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  PinOff,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { SEMESTER_8_COURSES } from "@/lib/semester-courses";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { generateId } from "@/lib/utils";
import type { ChatMessage, ChatRoom, ChatRoomId } from "@/types/uniflow";

const MarkdownRenderer = dynamic(
  () => import("@/components/MarkdownRenderer").then((m) => m.MarkdownRenderer),
  {
    loading: () => (
      <div className="h-10 rounded-lg bg-zinc-200/60 dark:bg-zinc-800/50 animate-pulse" />
    ),
  }
);

const DEFAULT_ROOMS: ChatRoom[] = [
  {
    id: "general",
    name: "عام للدفعة",
    description: "غرفة النقاش العام لجميع طلاب الدفعة",
    is_locked: false,
  },
  {
    id: "group_a",
    name: "مجموعة A",
    description: "غرفة نقاش وتعاون طلاب مجموعة A",
    is_locked: false,
  },
  {
    id: "group_b",
    name: "مجموعة B",
    description: "غرفة نقاش وتعاون طلاب مجموعة B",
    is_locked: false,
  },
];

const CHAT_CACHE_KEY = "uniflow_chat_cache_v1";
const DEMO_CHAT_KEY = "uniflow_demo_chat_v1";

function formatChatMarkdown(raw: string): string {
  const parts = raw.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part.replace(/([^\n])\n([^\n])/g, "$1  \n$2");
    })
    .join("");
}

function formatMessageTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-SA", {
      hour: "numeric",
      minute: "2-digit",
      day: "numeric",
      month: "short",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export default function BatchChatPage() {
  const router = useRouter();
  const {
    userId,
    userEmail,
    userProfile,
    isAdmin,
    studentGroup,
    courses,
    isDemoMode,
    isOfflineActive,
  } = useUniFlow();

  const supabaseReady = isSupabaseConfigured();
  const supabase = useMemo(() => createClient(), []);

  const [activeRoomId, setActiveRoomId] = useState<ChatRoomId>("general");
  const [rooms, setRooms] = useState<ChatRoom[]>(DEFAULT_ROOMS);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [busyMsgId, setBusyMsgId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>("all");
  const [composerText, setComposerText] = useState("");
  const [composerCourseTag, setComposerCourseTag] = useState<string>("");

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const courseTagOptions = useMemo(() => {
    const source = courses.length > 0 ? courses : SEMESTER_8_COURSES;
    const seen = new Set<string>();
    const list: { label: string; value: string }[] = [];
    for (const c of source) {
      const value = c.code ? `${c.code} - ${c.name}` : c.name;
      if (seen.has(value)) continue;
      seen.add(value);
      list.push({ label: value, value });
    }
    return list;
  }, [courses]);

  const persistCache = useCallback(
    (nextRooms: ChatRoom[], nextMessages: ChatMessage[]) => {
      try {
        window.localStorage.setItem(
          CHAT_CACHE_KEY,
          JSON.stringify({ rooms: nextRooms, messages: nextMessages })
        );
      } catch {
        // تجاهل أخطاء سعة التخزين
      }
    },
    []
  );

  const persistDemoChat = useCallback(
    (nextRooms: ChatRoom[], nextMessages: ChatMessage[]) => {
      try {
        window.localStorage.setItem(
          DEMO_CHAT_KEY,
          JSON.stringify({ rooms: nextRooms, messages: nextMessages })
        );
      } catch {
        // تجاهل أخطاء سعة التخزين
      }
    },
    []
  );

  const loadChatData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);

    if (!supabaseReady || !supabase || isDemoMode) {
      try {
        const raw = window.localStorage.getItem(DEMO_CHAT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            rooms?: ChatRoom[];
            messages?: ChatMessage[];
          };
          setRooms(
            parsed.rooms && parsed.rooms.length > 0 ? parsed.rooms : DEFAULT_ROOMS
          );
          setMessages(Array.isArray(parsed.messages) ? parsed.messages : []);
        } else {
          const seedMsgs: ChatMessage[] = [
            {
              id: generateId(),
              room_id: "general",
              user_id: "demo-admin",
              sender_name: "أحمد حسين (مسؤول الدفعة)",
              sender_group: "A",
              content:
                "أهلاً بكم في غرفة الدردشة الذكية للدفعة! يمكنكم طرح الأسئلة، مشاركة الأكواد البرمجية، ووسم كل رسالة باسم المادة.",
              course_tag: null,
              is_pinned: true,
              created_at: new Date().toISOString(),
            },
          ];
          setRooms(DEFAULT_ROOMS);
          setMessages(seedMsgs);
          persistDemoChat(DEFAULT_ROOMS, seedMsgs);
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    // عرض الكاش المحلي أولاً عند عدم توفر اتصال
    if (isOfflineActive) {
      try {
        const raw = window.localStorage.getItem(CHAT_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            rooms?: ChatRoom[];
            messages?: ChatMessage[];
          };
          if (parsed.rooms?.length) setRooms(parsed.rooms);
          if (Array.isArray(parsed.messages)) setMessages(parsed.messages);
        }
      } catch {
        // تجاهل
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const [roomsRes, msgsRes] = await Promise.all([
        supabase.from("chat_rooms").select("*"),
        supabase
          .from("chat_messages")
          .select("*")
          .order("created_at", { ascending: true })
          .limit(300),
      ]);

      if (roomsRes.error) throw roomsRes.error;
      if (msgsRes.error) throw msgsRes.error;

      const loadedRooms =
        roomsRes.data && roomsRes.data.length > 0
          ? DEFAULT_ROOMS.map(
              (def) =>
                (roomsRes.data as ChatRoom[]).find((r) => r.id === def.id) ?? def
            )
          : DEFAULT_ROOMS;
      const loadedMessages = (msgsRes.data as ChatMessage[]) ?? [];

      setRooms(loadedRooms);
      setMessages(loadedMessages);
      persistCache(loadedRooms, loadedMessages);
    } catch (err) {
      try {
        const raw = window.localStorage.getItem(CHAT_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            rooms?: ChatRoom[];
            messages?: ChatMessage[];
          };
          if (parsed.rooms?.length) setRooms(parsed.rooms);
          if (Array.isArray(parsed.messages)) setMessages(parsed.messages);
        }
      } catch {
        // تجاهل
      }
      setErrorMsg(
        err instanceof Error
          ? `تعذّر تحديث الدردشة: ${err.message}`
          : "تعذّر الاتصال بخدمة الدردشة."
      );
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, isOfflineActive, persistCache, persistDemoChat, supabase, supabaseReady]);

  useEffect(() => {
    void loadChatData();
  }, [loadChatData]);

  // الاشتراك اللحظي عبر Supabase Realtime على جدولي chat_messages و chat_rooms
  useEffect(() => {
    if (!supabaseReady || !supabase || !userId || isDemoMode || isOfflineActive) {
      return;
    }

    const channel = supabase
      .channel("uniflow-chat-realtime")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
        },
        (payload) => {
          const incoming = payload.new as ChatMessage | undefined;
          if (!incoming?.id) return;
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_messages",
        },
        (payload) => {
          const updated = payload.new as ChatMessage | undefined;
          if (!updated?.id) return;
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? updated : m))
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "chat_messages",
        },
        (payload) => {
          const oldRow = payload.old as { id?: string } | undefined;
          if (!oldRow?.id) return;
          setMessages((prev) => prev.filter((m) => m.id !== oldRow.id));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_rooms",
        },
        (payload) => {
          const updatedRoom = payload.new as ChatRoom | undefined;
          if (!updatedRoom?.id) return;
          setRooms((prev) =>
            prev.map((r) => (r.id === updatedRoom.id ? updatedRoom : r))
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isDemoMode, isOfflineActive, supabase, supabaseReady, userId]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? DEFAULT_ROOMS[0],
    [activeRoomId, rooms]
  );

  const roomMessages = useMemo(
    () => messages.filter((m) => m.room_id === activeRoomId),
    [activeRoomId, messages]
  );

  const pinnedMessages = useMemo(
    () => roomMessages.filter((m) => m.is_pinned),
    [roomMessages]
  );

  const filteredMessages = useMemo(() => {
    if (selectedCourseFilter === "all") return roomMessages;
    return roomMessages.filter((m) => m.course_tag === selectedCourseFilter);
  }, [roomMessages, selectedCourseFilter]);

  const availableCourseFilters = useMemo(() => {
    const tagsInRoom = new Set(
      roomMessages.map((m) => m.course_tag).filter((t): t is string => Boolean(t))
    );
    const merged = new Set([
      ...courseTagOptions.map((c) => c.value),
      ...Array.from(tagsInRoom),
    ]);
    return Array.from(merged);
  }, [courseTagOptions, roomMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeRoomId, filteredMessages.length]);

  const canSend =
    !isOfflineActive &&
    (!activeRoom.is_locked || isAdmin) &&
    Boolean(userId);

  const senderDisplayName = useMemo(() => {
    const name = userProfile?.full_name?.trim();
    if (name) return name;
    if (userEmail) return userEmail.split("@")[0];
    return "طالب UniFlow";
  }, [userEmail, userProfile?.full_name]);

  const handleInsertCodeBlock = () => {
    const snippet = "\n```\n// اكتب الكود هنا\n\n```\n";
    setComposerText((prev) => `${prev}${snippet}`);
    window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 20);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = composerText.trim();
    if (!content || !userId || sending) return;
    if (!canSend) return;

    setSending(true);
    setErrorMsg(null);
    const courseTag = composerCourseTag.trim() || null;

    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        const created: ChatMessage = {
          id: generateId(),
          room_id: activeRoomId,
          user_id: userId,
          sender_name: senderDisplayName,
          sender_group: studentGroup,
          content,
          course_tag: courseTag,
          is_pinned: false,
          created_at: new Date().toISOString(),
        };
        setMessages((prev) => {
          const next = [...prev, created];
          persistDemoChat(rooms, next);
          return next;
        });
        setComposerText("");
        return;
      }

      const { data, error } = await supabase
        .from("chat_messages")
        .insert({
          room_id: activeRoomId,
          user_id: userId,
          sender_name: senderDisplayName,
          sender_group: studentGroup,
          content,
          course_tag: courseTag,
          is_pinned: false,
        })
        .select()
        .single();

      if (error) throw error;

      const created = data as ChatMessage;
      setMessages((prev) => {
        const next = prev.some((m) => m.id === created.id)
          ? prev
          : [...prev, created];
        persistCache(rooms, next);
        return next;
      });
      setComposerText("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "تعذّر إرسال الرسالة. تأكد من أن الغرفة غير مقفلة."
      );
    } finally {
      setSending(false);
    }
  };

  const handleTogglePin = async (msg: ChatMessage) => {
    if (!isAdmin) return;
    setBusyMsgId(msg.id);
    setErrorMsg(null);
    const nextPinned = !msg.is_pinned;

    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        setMessages((prev) => {
          const next = prev.map((m) =>
            m.id === msg.id ? { ...m, is_pinned: nextPinned } : m
          );
          persistDemoChat(rooms, next);
          return next;
        });
        return;
      }

      const { error } = await supabase
        .from("chat_messages")
        .update({ is_pinned: nextPinned })
        .eq("id", msg.id);

      if (error) throw error;

      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === msg.id ? { ...m, is_pinned: nextPinned } : m
        );
        persistCache(rooms, next);
        return next;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر تحديث حالة التثبيت."
      );
    } finally {
      setBusyMsgId(null);
    }
  };

  const handleDeleteMessage = async (msg: ChatMessage) => {
    if (!isAdmin && msg.user_id !== userId) return;
    setBusyMsgId(msg.id);
    setErrorMsg(null);

    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        setMessages((prev) => {
          const next = prev.filter((m) => m.id !== msg.id);
          persistDemoChat(rooms, next);
          return next;
        });
        return;
      }

      const { error } = await supabase
        .from("chat_messages")
        .delete()
        .eq("id", msg.id);

      if (error) throw error;

      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== msg.id);
        persistCache(rooms, next);
        return next;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر حذف الرسالة."
      );
    } finally {
      setBusyMsgId(null);
    }
  };

  const handleToggleRoomLock = async () => {
    if (!isAdmin || togglingLock) return;
    setTogglingLock(true);
    setErrorMsg(null);
    const nextLocked = !activeRoom.is_locked;

    try {
      if (!supabaseReady || !supabase || isDemoMode) {
        setRooms((prev) => {
          const next = prev.map((r) =>
            r.id === activeRoomId ? { ...r, is_locked: nextLocked } : r
          );
          persistDemoChat(next, messages);
          return next;
        });
        return;
      }

      const { error } = await supabase
        .from("chat_rooms")
        .update({ is_locked: nextLocked })
        .eq("id", activeRoomId);

      if (error) throw error;

      setRooms((prev) => {
        const next = prev.map((r) =>
          r.id === activeRoomId ? { ...r, is_locked: nextLocked } : r
        );
        persistCache(next, messages);
        return next;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر تغيير حالة قفل الغرفة."
      );
    } finally {
      setTogglingLock(false);
    }
  };

  const handleAskAssistant = (msg: ChatMessage) => {
    const tagLine = msg.course_tag ? `المادة: ${msg.course_tag}\n` : "";
    const promptText = `اشرح لي هذه الرسالة من دردشة الدفعة بأسلوب واضح ومبسط مع أمثلة إذا لزم الأمر:\n${tagLine}\n"""\n${msg.content}\n"""`;
    const params = new URLSearchParams();
    params.set("prompt", promptText);
    if (msg.course_tag) {
      params.set("course", msg.course_tag);
    }
    router.push(`/assistant?${params.toString()}`);
  };

  return (
    <div className="space-y-4">
      {/* الترويسة + تبويبات الغرف الثلاث */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-indigo-500" />
            <span>دردشة الدفعة الذكية</span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            تواصل لحظي بالنصوص والأكواد البرمجية مع ربط مباشر بالمساعد الذكي Gemini.
          </p>
        </div>

        {/* تبويبات الغرف الثلاث */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]">
          {rooms.map((room) => {
            const active = room.id === activeRoomId;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => setActiveRoomId(room.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                <span>{room.name}</span>
                {room.is_locked && (
                  <Lock
                    className={`w-3 h-3 ${active ? "text-amber-200" : "text-amber-500"}`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* شريط معلومات الغرفة + أدوات المسؤول + فلترة المادة */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold">{activeRoom.name}</h2>
              {activeRoom.is_locked ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                  <Lock className="w-3 h-3" />
                  مقفلة مؤقتاً
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                  مفتوحة للنقاش
                </span>
              )}
              <span className="text-[11px] text-zinc-500">
                ({filteredMessages.length} رسالة)
              </span>
            </div>
            {activeRoom.description && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {activeRoom.description}
              </p>
            )}
          </div>

          {isAdmin && (
            <button
              type="button"
              disabled={togglingLock || isOfflineActive}
              onClick={() => void handleToggleRoomLock()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors self-start sm:self-auto ${
                activeRoom.is_locked
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20"
              }`}
            >
              {togglingLock ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : activeRoom.is_locked ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <span>
                {activeRoom.is_locked ? "فتح الغرفة للطلاب" : "قفل الغرفة مؤقتاً"}
              </span>
            </button>
          )}
        </div>

        {/* شريط فلترة رسائل المادة */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-500 shrink-0">
            <Filter className="w-3.5 h-3.5" />
            <span>تصفية حسب المادة:</span>
          </span>
          <button
            type="button"
            onClick={() => setSelectedCourseFilter("all")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 border transition-colors ${
              selectedCourseFilter === "all"
                ? "bg-indigo-600 text-white border-indigo-600"
                : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:border-indigo-500/40"
            }`}
          >
            الكل
          </button>
          {availableCourseFilters.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedCourseFilter(tag)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 border transition-colors ${
                selectedCourseFilter === tag
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:border-indigo-500/40"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* تنبيه الأوفلاين أو الخطأ */}
      {isOfflineActive && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-600 dark:text-amber-300 flex items-center gap-2">
          <CloudOff className="w-4 h-4 shrink-0" />
          <span>
            أنت في وضع الأوفلاين حالياً؛ يمكنك قراءة الرسائل المحفوظة مسبقاً، وسيتاح الإرسال عند عودة الاتصال.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-500">
          {errorMsg}
        </div>
      )}

      {/* الرسائل المثبتة أعلى الغرفة */}
      {pinnedMessages.length > 0 && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 dark:bg-indigo-500/10 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-300">
            <Pin className="w-3.5 h-3.5" />
            <span>رسائل مثبتة في {activeRoom.name}</span>
          </div>
          <div className="space-y-2">
            {pinnedMessages.map((pm) => (
              <div
                key={`pinned-${pm.id}`}
                className="rounded-xl border border-indigo-500/20 bg-white/85 dark:bg-[#18181B]/90 p-3 flex items-start justify-between gap-2"
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                    <span className="font-bold">{pm.sender_name}</span>
                    {pm.course_tag && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500 font-bold text-[10px]">
                        {pm.course_tag}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-700 dark:text-zinc-200 line-clamp-3">
                    {pm.content}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAskAssistant(pm)}
                    className="px-2 py-1 rounded-lg bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>اسأل المساعد</span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={busyMsgId === pm.id}
                      onClick={() => void handleTogglePin(pm)}
                      title="إلغاء التثبيت"
                      aria-label="إلغاء التثبيت"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-500"
                    >
                      <PinOff className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* صندوق المحادثة */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] flex flex-col overflow-hidden">
        {/* قائمة الرسائل */}
        <div className="p-4 space-y-3 min-h-[340px] max-h-[55vh] overflow-y-auto">
          {loading ? (
            <div className="h-64 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جارٍ تحميل الرسائل...</span>
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center space-y-2 text-xs text-zinc-500">
              <MessageSquare className="w-8 h-8 text-zinc-400" />
              <p className="font-semibold">
                {selectedCourseFilter !== "all"
                  ? `لا توجد رسائل موسومة بمادة «${selectedCourseFilter}» في هذه الغرفة.`
                  : "لا توجد رسائل في هذه الغرفة بعد. ابدأ النقاش الآن!"}
              </p>
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const isOwn = msg.user_id === userId;
              return (
                <div
                  key={msg.id}
                  className={`rounded-2xl border p-3.5 space-y-2 transition-colors ${
                    msg.is_pinned
                      ? "border-indigo-500/40 bg-indigo-500/5"
                      : isOwn
                        ? "border-indigo-500/25 bg-indigo-500/[0.04] dark:bg-indigo-500/[0.07]"
                        : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/50"
                  }`}
                >
                  {/* رأس الرسالة */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-extrabold">
                        {msg.sender_name || "طالب"}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                        مجموعة {msg.sender_group}
                      </span>
                      {msg.course_tag && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                          <BookOpen className="w-2.5 h-2.5" />
                          {msg.course_tag}
                        </span>
                      )}
                      {msg.is_pinned && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
                          <Pin className="w-2.5 h-2.5" />
                          مثبتة
                        </span>
                      )}
                    </div>

                    <span className="text-[10px] text-zinc-400">
                      {formatMessageTime(msg.created_at)}
                    </span>
                  </div>

                  {/* نص الرسالة / الأكواد */}
                  <div className="text-sm">
                    <MarkdownRenderer content={formatChatMarkdown(msg.content)} />
                  </div>

                  {/* أزرار الإجراءات بجانب الرسالة */}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-200/70 dark:border-zinc-800/80 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleAskAssistant(msg)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 text-[11px] font-bold transition-colors"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>اسأل المساعد الذكي</span>
                    </button>

                    <div className="flex items-center gap-1">
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={busyMsgId === msg.id || isOfflineActive}
                          onClick={() => void handleTogglePin(msg)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                            msg.is_pinned
                              ? "text-amber-500 bg-amber-500/10 hover:bg-amber-500/20"
                              : "text-zinc-500 hover:text-indigo-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                          }`}
                          title={msg.is_pinned ? "إلغاء التثبيت" : "تثبيت الرسالة"}
                        >
                          {msg.is_pinned ? (
                            <PinOff className="w-3.5 h-3.5" />
                          ) : (
                            <Pin className="w-3.5 h-3.5" />
                          )}
                          <span>{msg.is_pinned ? "إلغاء التثبيت" : "تثبيت"}</span>
                        </button>
                      )}

                      {(isAdmin || isOwn) && (
                        <button
                          type="button"
                          disabled={busyMsgId === msg.id || isOfflineActive}
                          onClick={() => void handleDeleteMessage(msg)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-zinc-500 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                          title="حذف الرسالة"
                          aria-label="حذف الرسالة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* نموذج الإرسال (نصوص وأكواد فقط) */}
        <form
          onSubmit={handleSendMessage}
          className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3.5 space-y-2.5"
        >
          {activeRoom.is_locked && !isAdmin && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-600 dark:text-amber-300 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                هذه الغرفة مقفلة مؤقتاً من قِبل المسؤول. يمكنك قراءة الرسائل فقط حالياً.
              </span>
            </div>
          )}

          {activeRoom.is_locked && isAdmin && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-[11px] font-semibold text-indigo-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                الغرفة مقفلة على الطلاب؛ يمكنك الإرسال كمسؤول فقط.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={composerCourseTag}
                onChange={(e) => setComposerCourseTag(e.target.value)}
                disabled={!canSend}
                aria-label="وسم المادة (اختياري)"
                className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs outline-none focus:border-indigo-500 max-w-[260px]"
              >
                <option value="">وسم المادة (اختياري): بدون وسم</option>
                {courseTagOptions.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={!canSend}
                onClick={handleInsertCodeBlock}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:border-indigo-500/40 disabled:opacity-50 transition-colors"
                title="إدراج قالب كود برمجي"
              >
                <Code2 className="w-3.5 h-3.5 text-indigo-500" />
                <span>إدراج كود</span>
              </button>
            </div>

            <span className="text-[10px] text-zinc-500">
              نصوص وأكواد برمجية فقط (بدون صور أو فيديو)
            </span>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={2}
              disabled={!canSend || sending}
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendMessage();
                }
              }}
              maxLength={4000}
              placeholder={
                activeRoom.is_locked && !isAdmin
                  ? "الغرفة مقفلة مؤقتاً..."
                  : "اكتب رسالتك أو الكود البرمجي هنا... (Enter للإرسال، Shift+Enter لسطر جديد)"
              }
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs sm:text-sm outline-none focus:border-indigo-500 disabled:opacity-50 resize-y min-h-[46px] max-h-40"
            />
            <button
              type="submit"
              disabled={!canSend || sending || !composerText.trim()}
              className="px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>إرسال</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
