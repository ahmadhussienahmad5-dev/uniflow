"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Code2,
  CornerUpLeft,
  FileText,
  Filter,
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  PinOff,
  Reply,
  Send,
  ShieldCheck,
  SmilePlus,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { PullToRefresh } from "@/components/PullToRefresh";
import { loadAiSettings } from "@/lib/ai-config";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { SEMESTER_8_COURSES } from "@/lib/semester-courses";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { generateId } from "@/lib/utils";
import type {
  ChatMessage,
  ChatReaction,
  ChatRoom,
  ChatRoomId,
  DailyChatSummary,
} from "@/types/uniflow";

const MarkdownRenderer = dynamic(
  () => import("@/components/MarkdownRenderer").then((m) => m.MarkdownRenderer),
  {
    loading: () => (
      <div className="h-10 rounded-lg bg-slate-200/60 dark:bg-slate-800/50 animate-pulse" />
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

const QUICK_REACTION_EMOJIS = ["👍", "❤️", "😂", "🔥", "👏", "🙏"] as const;

const CHAT_CACHE_KEY = "uniflow_chat_cache_v2";
const DEMO_CHAT_KEY = "uniflow_demo_chat_v2";

function formatChatMarkdown(raw: string): string {
  const parts = raw.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part.replace(/([^\n])\n([^\n])/g, "$1  \n$2");
    })
    .join("");
}

function getLocalDayBounds() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const localDate = `${y}-${m}-${d}`;
  const start = new Date(y, now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end = new Date(y, now.getMonth(), now.getDate(), 23, 59, 59, 999);
  return {
    localDate,
    dayStartIso: start.toISOString(),
    dayEndIso: end.toISOString(),
  };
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
    aiSettings,
    isDemoMode,
    isOfflineActive,
    chatUnreadByRoom,
    setActiveChatRoomId,
    clearRoomUnread,
    mutedChatRooms,
    toggleMuteChatRoom,
    chatGlobalMuted,
  } = useUniFlow();

  const supabaseReady = isSupabaseConfigured();
  const supabase = useMemo(() => createClient(), []);

  const [activeRoomId, setActiveRoomId] = useState<ChatRoomId>("general");
  const [rooms, setRooms] = useState<ChatRoom[]>(DEFAULT_ROOMS);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<ChatReaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [busyMsgId, setBusyMsgId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>("all");
  const [composerText, setComposerText] = useState("");
  const [composerCourseTag, setComposerCourseTag] = useState<string>("");
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [openReactionBarId, setOpenReactionBarId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [dailySummaries, setDailySummaries] = useState<
    Partial<Record<ChatRoomId, DailyChatSummary>>
  >({});
  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const [generatingSummary, setGeneratingSummary] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // إعلام السياق بالغرفة المفتوحة حالياً وتصفير عدادها
  useEffect(() => {
    setActiveChatRoomId(activeRoomId);
    clearRoomUnread(activeRoomId);
    return () => {
      setActiveChatRoomId(null);
    };
  }, [activeRoomId, clearRoomUnread, setActiveChatRoomId]);

  // دعم الانتقال المباشر من البحث الشامل (?room=...&msg=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get("room");
    const msgParam = params.get("msg");
    if (
      roomParam === "general" ||
      roomParam === "group_a" ||
      roomParam === "group_b"
    ) {
      setActiveRoomId(roomParam);
    }
    if (msgParam && !loading) {
      window.setTimeout(() => {
        const el = document.getElementById(`chat-msg-${msgParam}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          setHighlightedMsgId(msgParam);
          window.setTimeout(() => {
            setHighlightedMsgId((cur) => (cur === msgParam ? null : cur));
          }, 2200);
        }
      }, 150);
    }
  }, [loading]);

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
    (
      nextRooms: ChatRoom[],
      nextMessages: ChatMessage[],
      nextReactions: ChatReaction[]
    ) => {
      try {
        window.localStorage.setItem(
          CHAT_CACHE_KEY,
          JSON.stringify({
            rooms: nextRooms,
            messages: nextMessages,
            reactions: nextReactions,
          })
        );
      } catch {
        // تجاهل أخطاء سعة التخزين
      }
    },
    []
  );

  const persistDemoChat = useCallback(
    (
      nextRooms: ChatRoom[],
      nextMessages: ChatMessage[],
      nextReactions: ChatReaction[]
    ) => {
      try {
        window.localStorage.setItem(
          DEMO_CHAT_KEY,
          JSON.stringify({
            rooms: nextRooms,
            messages: nextMessages,
            reactions: nextReactions,
          })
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
            reactions?: ChatReaction[];
          };
          setRooms(
            parsed.rooms && parsed.rooms.length > 0 ? parsed.rooms : DEFAULT_ROOMS
          );
          setMessages(Array.isArray(parsed.messages) ? parsed.messages : []);
          setReactions(Array.isArray(parsed.reactions) ? parsed.reactions : []);
        } else {
          const seedMsgs: ChatMessage[] = [
            {
              id: generateId(),
              room_id: "general",
              user_id: "demo-admin",
              sender_name: "أحمد حسين (مسؤول الدفعة)",
              sender_group: "A",
              content:
                "أهلاً بكم في غرفة الدردشة الذكية للدفعة! يمكنكم الرد على الرسائل، التفاعل بالإيموجي، ومشاركة الأكواد البرمجية.",
              course_tag: null,
              is_pinned: true,
              created_at: new Date().toISOString(),
            },
          ];
          setRooms(DEFAULT_ROOMS);
          setMessages(seedMsgs);
          setReactions([]);
          persistDemoChat(DEFAULT_ROOMS, seedMsgs, []);
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (isOfflineActive) {
      try {
        const raw = window.localStorage.getItem(CHAT_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            rooms?: ChatRoom[];
            messages?: ChatMessage[];
            reactions?: ChatReaction[];
          };
          if (parsed.rooms?.length) setRooms(parsed.rooms);
          if (Array.isArray(parsed.messages)) setMessages(parsed.messages);
          if (Array.isArray(parsed.reactions)) setReactions(parsed.reactions);
        }
      } catch {
        // تجاهل
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const { localDate } = getLocalDayBounds();
      const [roomsRes, msgsRes, reactionsRes, summariesRes] = await Promise.all([
        supabase.from("chat_rooms").select("*"),
        supabase
          .from("chat_messages")
          .select("*")
          .order("created_at", { ascending: true })
          .limit(300),
        supabase
          .from("chat_reactions")
          .select("*")
          .then((res) => (res.error ? { data: [] } : res)),
        supabase
          .from("daily_chat_summaries")
          .select("*")
          .eq("summary_date", localDate)
          .then((res) => (res.error ? { data: [] } : res)),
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
      const loadedReactions = (reactionsRes.data as ChatReaction[]) ?? [];
      const summariesMap: Partial<Record<ChatRoomId, DailyChatSummary>> = {};
      for (const s of (summariesRes.data ?? []) as DailyChatSummary[]) {
        summariesMap[s.room_id] = s;
      }

      setRooms(loadedRooms);
      setMessages(loadedMessages);
      setReactions(loadedReactions);
      setDailySummaries(summariesMap);
      persistCache(loadedRooms, loadedMessages, loadedReactions);
    } catch (err) {
      try {
        const raw = window.localStorage.getItem(CHAT_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            rooms?: ChatRoom[];
            messages?: ChatMessage[];
            reactions?: ChatReaction[];
          };
          if (parsed.rooms?.length) setRooms(parsed.rooms);
          if (Array.isArray(parsed.messages)) setMessages(parsed.messages);
          if (Array.isArray(parsed.reactions)) setReactions(parsed.reactions);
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

  // الاشتراك اللحظي عبر Supabase Realtime على chat_messages و chat_rooms و chat_reactions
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
          setReactions((prev) => prev.filter((r) => r.message_id !== oldRow.id));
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
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_reactions",
        },
        (payload) => {
          const incoming = payload.new as ChatReaction | undefined;
          if (!incoming?.id) return;
          setReactions((prev) =>
            prev.some(
              (r) =>
                r.id === incoming.id ||
                (r.message_id === incoming.message_id &&
                  r.user_id === incoming.user_id &&
                  r.emoji === incoming.emoji)
            )
              ? prev
              : [...prev, incoming]
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "chat_reactions",
        },
        (payload) => {
          const oldRow = payload.old as Partial<ChatReaction> | undefined;
          if (!oldRow) return;
          setReactions((prev) =>
            prev.filter((r) => {
              if (oldRow.id && r.id === oldRow.id) return false;
              if (
                oldRow.message_id &&
                oldRow.user_id &&
                oldRow.emoji &&
                r.message_id === oldRow.message_id &&
                r.user_id === oldRow.user_id &&
                r.emoji === oldRow.emoji
              ) {
                return false;
              }
              return true;
            })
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

  const isCurrentRoomMuted =
    chatGlobalMuted || mutedChatRooms.includes(activeRoomId);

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

  const reactionsByMessage = useMemo(() => {
    const map = new Map<
      string,
      { emoji: string; count: number; reactedByMe: boolean; myReactionId?: string }[]
    >();

    for (const r of reactions) {
      const list = map.get(r.message_id) ?? [];
      let entry = list.find((item) => item.emoji === r.emoji);
      if (!entry) {
        entry = { emoji: r.emoji, count: 0, reactedByMe: false };
        list.push(entry);
      }
      entry.count += 1;
      if (r.user_id === userId) {
        entry.reactedByMe = true;
        entry.myReactionId = r.id;
      }
      map.set(r.message_id, list);
    }

    return map;
  }, [reactions, userId]);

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

  const handleStartReply = (msg: ChatMessage) => {
    setReplyingTo(msg);
    window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 20);
  };

  const handleScrollToMessage = (messageId?: string | null) => {
    if (!messageId) return;
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
    }, 1800);
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!userId || isOfflineActive) return;
    setOpenReactionBarId(null);

    const existing = reactions.find(
      (r) =>
        r.message_id === messageId && r.user_id === userId && r.emoji === emoji
    );

    if (!supabaseReady || !supabase || isDemoMode) {
      if (existing) {
        setReactions((prev) => {
          const next = prev.filter((r) => r.id !== existing.id);
          persistDemoChat(rooms, messages, next);
          return next;
        });
      } else {
        const created: ChatReaction = {
          id: generateId(),
          message_id: messageId,
          user_id: userId,
          emoji,
          created_at: new Date().toISOString(),
        };
        setReactions((prev) => {
          const next = [...prev, created];
          persistDemoChat(rooms, messages, next);
          return next;
        });
      }
      return;
    }

    try {
      if (existing) {
        setReactions((prev) => {
          const next = prev.filter((r) => r.id !== existing.id);
          persistCache(rooms, messages, next);
          return next;
        });
        const { error } = await supabase
          .from("chat_reactions")
          .delete()
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("chat_reactions")
          .insert({
            message_id: messageId,
            user_id: userId,
            emoji,
          })
          .select()
          .single();
        if (error) throw error;
        const created = data as ChatReaction;
        setReactions((prev) => {
          const next = prev.some((r) => r.id === created.id)
            ? prev
            : [...prev, created];
          persistCache(rooms, messages, next);
          return next;
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر تحديث التفاعل على الرسالة."
      );
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = composerText.trim();
    if (!content || !userId || sending) return;
    if (!canSend) return;

    setSending(true);
    setErrorMsg(null);
    const courseTag = composerCourseTag.trim() || null;
    const replyPayload = replyingTo
      ? {
          reply_to_id: replyingTo.id,
          reply_to_sender: replyingTo.sender_name || "طالب",
          reply_to_content: replyingTo.content
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 160),
        }
      : {
          reply_to_id: null,
          reply_to_sender: null,
          reply_to_content: null,
        };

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
          ...replyPayload,
          created_at: new Date().toISOString(),
        };
        setMessages((prev) => {
          const next = [...prev, created];
          persistDemoChat(rooms, next, reactions);
          return next;
        });
        setComposerText("");
        setReplyingTo(null);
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
          ...replyPayload,
        })
        .select()
        .single();

      if (error) throw error;

      const created = data as ChatMessage;
      setMessages((prev) => {
        const next = prev.some((m) => m.id === created.id)
          ? prev
          : [...prev, created];
        persistCache(rooms, next, reactions);
        return next;
      });
      setComposerText("");
      setReplyingTo(null);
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
          persistDemoChat(rooms, next, reactions);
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
        persistCache(rooms, next, reactions);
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
          const nextReactions = reactions.filter((r) => r.message_id !== msg.id);
          setReactions(nextReactions);
          persistDemoChat(rooms, next, nextReactions);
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
        const nextReactions = reactions.filter((r) => r.message_id !== msg.id);
        setReactions(nextReactions);
        persistCache(rooms, next, nextReactions);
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
          persistDemoChat(next, messages, reactions);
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
        persistCache(next, messages, reactions);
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

  const activeDailySummary = dailySummaries[activeRoomId] ?? null;

  const handleGenerateDailySummary = async () => {
    if (!isAdmin || generatingSummary || isOfflineActive) return;
    setGeneratingSummary(true);
    setErrorMsg(null);

    try {
      const { localDate, dayStartIso, dayEndIso } = getLocalDayBounds();

      if (!supabaseReady || !supabase || isDemoMode) {
        const todaysMsgs = roomMessages.filter(
          (m) => m.created_at >= dayStartIso && m.created_at <= dayEndIso
        );
        const demoSummary: DailyChatSummary = {
          id: generateId(),
          room_id: activeRoomId,
          summary_date: localDate,
          summary_text:
            todaysMsgs.length > 0
              ? `- نوقشت اليوم ${todaysMsgs.length} رسالة في غرفة ${activeRoom.name}.\n- استمرار التنسيق حول المحاضرات والتكاليف القادمة.\n- تفاعل الطلاب مع التوجيهات والمصادر المشتركة.`
              : "- لا توجد رسائل كافية اليوم في وضع المعاينة لتلخيصها.",
          messages_count: todaysMsgs.length,
          created_by: userId,
          created_at: new Date().toISOString(),
        };
        setDailySummaries((prev) => ({ ...prev, [activeRoomId]: demoSummary }));
        setSummaryExpanded(true);
        return;
      }

      const localAi = loadAiSettings();
      const apiKey = aiSettings.apiKey?.trim() || localAi.apiKey?.trim() || "";
      const model = aiSettings.model || localAi.model;

      const sessionData = await supabase.auth.getSession();
      const accessToken = sessionData.data.session?.access_token;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (apiKey) {
        headers["x-gemini-api-key"] = apiKey;
      }
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const res = await fetch(resolveApiEndpoint("/api/admin/chat-summary"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          roomId: activeRoomId,
          localDate,
          dayStartIso,
          dayEndIso,
          apiKey: apiKey || undefined,
          model,
        }),
      });

      const data = (await res.json()) as {
        summary?: DailyChatSummary;
        error?: string;
      };

      if (!res.ok || !data.summary) {
        throw new Error(data.error || "تعذّر توليد ملخص اليوم للدردشة.");
      }

      setDailySummaries((prev) => ({
        ...prev,
        [activeRoomId]: data.summary!,
      }));
      setSummaryExpanded(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر توليد ملخص اليوم."
      );
    } finally {
      setGeneratingSummary(false);
    }
  };

  return (
    <PullToRefresh onRefresh={loadChatData}>
    <div className="space-y-4">
      {/* الترويسة + تبويبات الغرف الثلاث */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2 text-[#0F172A] dark:text-[#F8FAFC]">
            <MessageSquare className="w-6 h-6 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>دردشة الدفعة الذكية</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
            تواصل لحظي بالردود والتفاعلات والأكواد البرمجية مع ربط مباشر بالمساعد الذكي.
          </p>
        </div>

        {/* تبويبات الغرف الثلاث */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl border glass-card">
          {rooms.map((room) => {
            const active = room.id === activeRoomId;
            const roomUnread = !active ? chatUnreadByRoom[room.id] ?? 0 : 0;
            const roomMuted =
              chatGlobalMuted || mutedChatRooms.includes(room.id);
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => setActiveRoomId(room.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  active
                    ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                    : "text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                }`}
              >
                <span>{room.name}</span>
                {roomMuted && (
                  <BellOff
                    className={`w-3 h-3 ${active ? "text-white/80" : "text-[#475569] dark:text-[#94A3B8]"}`}
                  />
                )}
                {room.is_locked && (
                  <Lock
                    className={`w-3 h-3 ${active ? "text-amber-200" : "text-[#D97706] dark:text-[#F59E0B]"}`}
                  />
                )}
                {roomUnread > 0 && (
                  <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                    {roomUnread > 99 ? "99+" : roomUnread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* شريط معلومات الغرفة + كتم الإشعارات + أدوات المسؤول + فلترة المادة */}
      <div className="rounded-2xl border glass-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{activeRoom.name}</h2>
              {activeRoom.is_locked ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] border border-[#D97706]/30 dark:border-[#F59E0B]/30">
                  <Lock className="w-3 h-3" />
                  مقفلة مؤقتاً
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                  مفتوحة للنقاش
                </span>
              )}
              <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                ({filteredMessages.length} رسالة)
              </span>
            </div>
            {activeRoom.description && (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                {activeRoom.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* زر جرس كتم إشعارات هذه الغرفة */}
            <button
              type="button"
              onClick={() => toggleMuteChatRoom(activeRoomId)}
              disabled={chatGlobalMuted}
              title={
                chatGlobalMuted
                  ? "إشعارات الدردشة مكتومة بالكامل من الإعدادات"
                  : isCurrentRoomMuted
                    ? "إلغاء كتم إشعارات هذه الغرفة"
                    : "كتم إشعارات هذه الغرفة"
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                isCurrentRoomMuted
                  ? "border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20"
                  : "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
              }`}
            >
              {isCurrentRoomMuted ? (
                <BellOff className="w-3.5 h-3.5" />
              ) : (
                <Bell className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
              )}
              <span>
                {chatGlobalMuted
                  ? "مكتوم كلياً"
                  : mutedChatRooms.includes(activeRoomId)
                    ? "تم كتم الغرفة"
                    : "كتم الغرفة"}
              </span>
            </button>

            {isAdmin && (
              <button
                type="button"
                disabled={togglingLock || isOfflineActive}
                onClick={() => void handleToggleRoomLock()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                  activeRoom.is_locked
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20"
                    : "border-[#D97706]/30 dark:border-[#F59E0B]/30 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B] hover:opacity-90"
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
        </div>

        {/* شريط فلترة رسائل المادة */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#475569] dark:text-[#94A3B8] shrink-0">
            <Filter className="w-3.5 h-3.5" />
            <span>تصفية حسب المادة:</span>
          </span>
          <button
            type="button"
            onClick={() => setSelectedCourseFilter("all")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 border transition-colors ${
              selectedCourseFilter === "all"
                ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white border-[#1E40AF] dark:border-[#3B82F6]"
                : "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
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
                  ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white border-[#1E40AF] dark:border-[#3B82F6]"
                  : "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {isOfflineActive && (
        <div className="rounded-2xl border border-[#D97706]/30 dark:border-[#F59E0B]/30 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] px-4 py-2.5 text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] flex items-center gap-2">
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

      {/* بطاقة ملخص اليوم بالذكاء الاصطناعي */}
      {(activeDailySummary || isAdmin) && (
        <div className="rounded-2xl border border-[#1E40AF]/25 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (activeDailySummary) setSummaryExpanded((v) => !v);
              }}
              className="flex items-center gap-2 text-start min-w-0"
            >
              <span className="w-7 h-7 rounded-xl bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center shrink-0 border border-[#E2E8F0] dark:border-[#1E293B]">
                <FileText className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs sm:text-sm font-bold text-[#1E40AF] dark:text-[#3B82F6]">
                    ملخص اليوم بالذكاء الاصطناعي
                  </span>
                  {activeDailySummary && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] border border-[#E2E8F0] dark:border-[#1E293B]">
                      {activeDailySummary.messages_count} رسالة
                    </span>
                  )}
                </div>
                {!activeDailySummary && isAdmin && (
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    لم يُولّد ملخص اليوم لهذه الغرفة بعد.
                  </p>
                )}
              </div>
              {activeDailySummary && (
                <span className="text-[#1E40AF] dark:text-[#3B82F6] ms-1">
                  {summaryExpanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </span>
              )}
            </button>

            {isAdmin && (
              <button
                type="button"
                disabled={generatingSummary || isOfflineActive}
                onClick={() => void handleGenerateDailySummary()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-[11px] font-bold transition-colors shrink-0"
              >
                {generatingSummary ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                <span>
                  {generatingSummary
                    ? "جارٍ التلخيص..."
                    : "توليد / تحديث ملخص اليوم"}
                </span>
              </button>
            )}
          </div>

          {activeDailySummary && summaryExpanded && (
            <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5 text-xs sm:text-sm leading-relaxed">
              <MarkdownRenderer content={activeDailySummary.summary_text} />
            </div>
          )}
        </div>
      )}

      {/* الرسائل المثبتة أعلى الغرفة */}
      {pinnedMessages.length > 0 && (
        <div className="rounded-2xl border border-[#1E40AF]/25 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]">
            <Pin className="w-3.5 h-3.5" />
            <span>رسائل مثبتة في {activeRoom.name}</span>
          </div>
          <div className="space-y-2">
            {pinnedMessages.map((pm) => (
              <div
                key={`pinned-${pm.id}`}
                className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3 flex items-start justify-between gap-2"
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                    <span className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">{pm.sender_name}</span>
                    {pm.course_tag && (
                      <span className="px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] font-bold text-[10px]">
                        {pm.course_tag}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-3">
                    {pm.content}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAskAssistant(pm)}
                    className="px-2 py-1 rounded-lg bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 text-[#1E40AF] dark:text-[#3B82F6] text-[10px] font-bold inline-flex items-center gap-1"
                  >
                    <Bot className="w-3 h-3" />
                    <span>اسأل المساعد</span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={busyMsgId === pm.id}
                      onClick={() => void handleTogglePin(pm)}
                      title="إلغاء التثبيت"
                      aria-label="إلغاء التثبيت"
                      className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#D97706] dark:hover:text-[#F59E0B]"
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
      <div className="rounded-2xl border glass-card flex flex-col overflow-hidden">
        {/* قائمة الرسائل */}
        <div className="p-4 space-y-3 min-h-[340px] max-h-[56vh] overflow-y-auto">
          {loading ? (
            <div className="h-64 flex items-center justify-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جارٍ تحميل الرسائل...</span>
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center space-y-2 text-xs text-[#475569] dark:text-[#94A3B8]">
              <MessageSquare className="w-8 h-8 text-[#475569] dark:text-[#94A3B8]" />
              <p className="font-semibold">
                {selectedCourseFilter !== "all"
                  ? `لا توجد رسائل موسومة بمادة «${selectedCourseFilter}» في هذه الغرفة.`
                  : "لا توجد رسائل في هذه الغرفة بعد. ابدأ النقاش الآن!"}
              </p>
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const isOwn = msg.user_id === userId;
              const msgReactions = reactionsByMessage.get(msg.id) ?? [];
              const isHighlighted = highlightedMsgId === msg.id;
              const hasQuote = Boolean(msg.reply_to_id || msg.reply_to_content);

              return (
                <div
                  key={msg.id}
                  id={`chat-msg-${msg.id}`}
                  className={`rounded-2xl border p-3.5 space-y-2 transition-colors duration-300 ${
                    isHighlighted
                      ? "ring-2 ring-[#1E40AF] dark:ring-[#3B82F6] border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)]"
                      : msg.is_pinned
                        ? "border-[#1E40AF]/40 dark:border-[#3B82F6]/40 bg-[#EFF6FF]/60 dark:bg-[rgba(59,130,246,0.08)]"
                        : isOwn
                          ? "border-[#1E40AF]/25 dark:border-[#3B82F6]/30 bg-[#EFF6FF]/50 dark:bg-[rgba(59,130,246,0.08)]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120]"
                  }`}
                >
                  {/* رأس الرسالة */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                        {msg.sender_name || "طالب"}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                        مجموعة {msg.sender_group}
                      </span>
                      {msg.course_tag && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] border border-[#1E40AF]/25 dark:border-[#3B82F6]/30">
                          <BookOpen className="w-2.5 h-2.5" />
                          {msg.course_tag}
                        </span>
                      )}
                      {msg.is_pinned && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] text-[#92400E] dark:text-[#F59E0B]">
                          <Pin className="w-2.5 h-2.5" />
                          مثبتة
                        </span>
                      )}
                    </div>

                    <span className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                      {formatMessageTime(msg.created_at)}
                    </span>
                  </div>

                  {/* اقتباس الرسالة الأصلية عند الرد */}
                  {hasQuote && (
                    <button
                      type="button"
                      onClick={() => handleScrollToMessage(msg.reply_to_id)}
                      className="w-full text-start rounded-xl border-s-4 border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-3 py-2 text-xs hover:opacity-90 transition-opacity"
                    >
                      <span className="flex items-center gap-1 text-[11px] font-bold text-[#1E40AF] dark:text-[#3B82F6]">
                        <CornerUpLeft className="w-3 h-3" />
                        <span>{msg.reply_to_sender || "رسالة سابقة"}</span>
                      </span>
                      <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate mt-0.5">
                        {msg.reply_to_content || "الانتقال للرسالة الأصلية"}
                      </p>
                    </button>
                  )}

                  {/* نص الرسالة / الأكواد */}
                  <div className="text-sm">
                    <MarkdownRenderer content={formatChatMarkdown(msg.content)} />
                  </div>

                  {/* شارات التفاعلات أسفل الرسالة */}
                  {msgReactions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {msgReactions.map((r) => (
                        <button
                          key={`${msg.id}-${r.emoji}`}
                          type="button"
                          disabled={isOfflineActive}
                          onClick={() => void handleToggleReaction(msg.id, r.emoji)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors ${
                            r.reactedByMe
                              ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] font-bold"
                              : "border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                          }`}
                        >
                          <span>{r.emoji}</span>
                          <span className="text-[11px] tabular-nums">{r.count}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* شريط اختيار الإيموجي السريع */}
                  {openReactionBarId === msg.id && (
                    <div className="inline-flex items-center gap-1 p-1.5 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31]">
                      {QUICK_REACTION_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void handleToggleReaction(msg.id, emoji)}
                          className="w-8 h-8 rounded-xl hover:bg-[#EFF6FF] dark:hover:bg-[rgba(59,130,246,0.14)] text-base flex items-center justify-center transition-transform hover:scale-110"
                          aria-label={`تفاعل ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* أزرار الإجراءات بجانب الرسالة */}
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E2E8F0] dark:border-[#1E293B] flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleStartReply(msg)}
                        disabled={!canSend}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] text-[#475569] dark:text-[#94A3B8] text-[11px] font-bold transition-colors disabled:opacity-50"
                      >
                        <Reply className="w-3.5 h-3.5" />
                        <span>رد</span>
                      </button>

                      <button
                        type="button"
                        disabled={isOfflineActive}
                        onClick={() =>
                          setOpenReactionBarId((cur) =>
                            cur === msg.id ? null : msg.id
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#D97706] dark:hover:border-[#F59E0B] hover:text-[#D97706] dark:hover:text-[#F59E0B] text-[#475569] dark:text-[#94A3B8] text-[11px] font-bold transition-colors disabled:opacity-50"
                        title="تفاعل على الرسالة"
                      >
                        <SmilePlus className="w-3.5 h-3.5" />
                        <span>تفاعل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAskAssistant(msg)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 text-[#1E40AF] dark:text-[#3B82F6] text-[11px] font-bold transition-opacity"
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span>اسأل المساعد</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={busyMsgId === msg.id || isOfflineActive}
                          onClick={() => void handleTogglePin(msg)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                            msg.is_pinned
                              ? "text-[#92400E] dark:text-[#F59E0B] bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] hover:opacity-90"
                              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] hover:bg-white dark:hover:bg-[#131C31]"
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
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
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
          className="border-t border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3.5 space-y-2.5"
        >
          {activeRoom.is_locked && !isAdmin && (
            <div className="rounded-xl border border-[#D97706]/30 dark:border-[#F59E0B]/30 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] px-3 py-2 text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                هذه الغرفة مقفلة مؤقتاً من قِبل المسؤول. يمكنك قراءة الرسائل فقط حالياً.
              </span>
            </div>
          )}

          {activeRoom.is_locked && isAdmin && (
            <div className="rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-3 py-1.5 text-[11px] font-semibold text-[#1E40AF] dark:text-[#3B82F6] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                الغرفة مقفلة على الطلاب؛ يمكنك الإرسال كمسؤول فقط.
              </span>
            </div>
          )}

          {/* شريط معاينة الرد فوق مربع الكتابة */}
          {replyingTo && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-[#1E40AF] dark:text-[#3B82F6] flex items-center gap-1">
                  <CornerUpLeft className="w-3.5 h-3.5" />
                  <span>الرد على {replyingTo.sender_name || "طالب"}</span>
                </p>
                <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">
                  {replyingTo.content}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="p-1 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                aria-label="إلغاء الرد"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={composerCourseTag}
                onChange={(e) => setComposerCourseTag(e.target.value)}
                disabled={!canSend}
                aria-label="وسم المادة (اختياري)"
                className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] max-w-[260px]"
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs font-semibold text-[#475569] dark:text-[#94A3B8] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] disabled:opacity-50 transition-colors"
                title="إدراج قالب كود برمجي"
              >
                <Code2 className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                <span>إدراج كود</span>
              </button>
            </div>

            <span className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
              نصوص وأكواد برمجية فقط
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
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs sm:text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] disabled:opacity-50 resize-y min-h-[46px] max-h-40"
            />
            <button
              type="submit"
              disabled={!canSend || sending || !composerText.trim()}
              className="px-4 py-3 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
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
    </PullToRefresh>
  );
}
