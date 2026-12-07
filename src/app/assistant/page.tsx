"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  CloudOff,
  Copy,
  ExternalLink,
  FileAudio,
  FileText,
  HelpCircle,
  History,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Mic,
  PanelRightOpen,
  Send,
  Sparkles,
  Square,
  Trash2,
  Wifi,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { resolveApiEndpoint } from "@/lib/capacitor-native";

const MarkdownRenderer = dynamic(
  () => import("@/components/MarkdownRenderer").then((m) => m.MarkdownRenderer),
  {
    loading: () => (
      <div className="h-16 rounded-xl bg-zinc-200/60 dark:bg-zinc-800/50 animate-pulse" />
    ),
  }
);

const GeminiConnectCard = dynamic(
  () =>
    import("@/components/GeminiConnectCard").then((m) => m.GeminiConnectCard),
  {
    loading: () => (
      <div className="h-48 rounded-2xl bg-zinc-200/60 dark:bg-zinc-800/50 animate-pulse" />
    ),
  }
);

const NoteMediaAttachments = dynamic(
  () =>
    import("@/components/NoteMediaAttachments").then(
      (m) => m.NoteMediaAttachments
    ),
  {
    loading: () => (
      <div className="h-16 rounded-xl bg-zinc-200/60 dark:bg-zinc-800/50 animate-pulse" />
    ),
  }
);

const AssistantQuickQuiz = dynamic(
  () =>
    import("@/components/AssistantQuickQuiz").then(
      (m) => m.AssistantQuickQuiz
    ),
  {
    loading: () => (
      <div className="h-64 rounded-2xl bg-zinc-200/60 dark:bg-zinc-800/50 animate-pulse" />
    ),
  }
);
import {
  buildNoteGeminiPrompt,
  copyTextToClipboard,
  openInGeminiWithPrompt,
} from "@/lib/gemini-connect";
import {
  blobToBase64,
  compressImageFile,
  formatDurationSeconds,
} from "@/lib/media-utils";
import { normalizeGeminiModel } from "@/lib/ai-config";
import type { NoteAttachment } from "@/types/uniflow";

interface PendingChatMedia {
  id: string;
  type: "image" | "audio";
  name: string;
  mimeType: string;
  data: string; // raw base64
  duration?: number;
  fileOrBlob: File | Blob;
  previewUrl: string;
}

const SUGGESTION_CHIPS = [
  {
    label: "لخّص محاضرة اليوم",
    prompt:
      "لخّص لي محاضرة اليوم بنقاط واضحة ومنظمة مع أبرز التعاريف والأمثلة العملية.",
  },
  {
    label: "اشرح لي مفهوماً خطوة بخطوة",
    prompt:
      "اشرح لي المفهوم الأساسي في هذه المادة خطوة بخطوة وبأسلوب مبسط مع مثال تطبيقي.",
  },
  {
    label: "ولّد أسئلة اختبار",
    prompt:
      "ولّد لي 5 أسئلة اختبار تدريبية (اختيار من متعدد) حول موضوع الملاحظة أو المادة مع الإجابات الصحيحة وشرح كل إجابة.",
  },
  {
    label: "نظّم جدول مذاكرتي",
    prompt:
      "اقترح لي خطة مذاكرة أسبوعية ذكية وموزعة حسب أولويات موادي ومواعيد التسليم القادمة.",
  },
];

function AssistantWorkspace() {
  const searchParams = useSearchParams();
  const noteIdParam = searchParams.get("noteId");
  const promptParam = searchParams.get("prompt");
  const courseParam = searchParams.get("course");

  const {
    courses,
    notes,
    assignments,
    aiSettings,
    aiConversations,
    aiMessages,
    isOfflineActive,
    manualOfflineMode,
    toggleManualOfflineMode,
    uploadNoteMedia,
    createAiConversation,
    updateAiConversation,
    deleteAiConversation,
    appendAiMessage,
  } = useUniFlow();

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedNoteId, setSelectedNoteId] = useState<string>("");
  const [selectedModel, setSelectedModel] = useState<string>(
    normalizeGeminiModel(aiSettings.model)
  );
  const [promptInput, setPromptInput] = useState("");
  const [pendingMedia, setPendingMedia] = useState<PendingChatMedia[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<"chat" | "quiz">("chat");
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [geminiToast, setGeminiToast] = useState<string | null>(null);

  // تسجيل صوتي سريع للدردشة
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recSecondsRef = useRef<number>(0);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // استلام noteId من الرابط (?noteId=...) لربط الملاحظة والمادة تلقائياً
  useEffect(() => {
    if (!noteIdParam || notes.length === 0) return;
    const matchedNote = notes.find((n) => n.id === noteIdParam);
    if (!matchedNote) return;
    queueMicrotask(() => {
      setSelectedNoteId(matchedNote.id);
      setSelectedCourseId(matchedNote.course_id);
      setActiveConvId(null);
      setPromptInput((prev) =>
        prev.trim()
          ? prev
          : `اشرح لي هذه الملاحظة «${matchedNote.title}» ولخّص أهم نقاطها مع أسئلة مراجعة.`
      );
    });
  }, [noteIdParam, notes]);

  // استلام سؤال مسبق التعبئة من غرفة الدردشة (?prompt=...&course=...)
  useEffect(() => {
    if (!promptParam) return;
    queueMicrotask(() => {
      setActiveConvId(null);
      setPromptInput(promptParam);
      if (courseParam && courses.length > 0) {
        const lowerCourse = courseParam.trim().toLowerCase();
        const matchedCourse = courses.find(
          (c) =>
            c.id === courseParam ||
            `${c.code} - ${c.name}`.toLowerCase() === lowerCourse ||
            c.name.toLowerCase() === lowerCourse ||
            c.code.toLowerCase() === lowerCourse ||
            lowerCourse.includes(c.name.toLowerCase()) ||
            lowerCourse.includes(c.code.toLowerCase())
        );
        if (matchedCourse) {
          setSelectedCourseId(matchedCourse.id);
        }
      }
    });
  }, [courseParam, courses, promptParam]);

  // مزامنة نموذج المحادثة مع إعدادات المستخدم
  useEffect(() => {
    queueMicrotask(() => {
      setSelectedModel(
        aiSettings.provider === "gemini"
          ? normalizeGeminiModel(aiSettings.model)
          : aiSettings.model
      );
    });
  }, [aiSettings.model, aiSettings.provider]);

  const activeConversation = useMemo(
    () => aiConversations.find((c) => c.id === activeConvId) ?? null,
    [activeConvId, aiConversations]
  );

  const activeMessages = useMemo(
    () =>
      activeConvId
        ? aiMessages.filter((m) => m.conversation_id === activeConvId)
        : [],
    [activeConvId, aiMessages]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeMessages.length, isSending]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? null,
    [courses, selectedCourseId]
  );

  const selectedNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? null,
    [notes, selectedNoteId]
  );

  const handleSelectConversation = (convId: string) => {
    const conv = aiConversations.find((c) => c.id === convId);
    setActiveConvId(convId);
    if (conv) {
      setSelectedCourseId(conv.course_id ?? "");
      setSelectedNoteId(conv.note_id ?? "");
    }
    setHistoryOpen(false);
    setErrorMsg(null);
  };

  const handleStartNewConversation = () => {
    setActiveConvId(null);
    setErrorMsg(null);
    setHistoryOpen(false);
  };

  const handleAttachImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    setErrorMsg(null);
    try {
      const additions: PendingChatMedia[] = [];
      for (const f of files) {
        const compressed = await compressImageFile(f);
        const { base64, mimeType } = await blobToBase64(compressed);
        additions.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: "image",
          name: compressed.name,
          mimeType,
          data: base64,
          fileOrBlob: compressed,
          previewUrl: URL.createObjectURL(compressed),
        });
      }
      setPendingMedia((prev) => [...prev, ...additions]);
    } catch {
      setErrorMsg("تعذّرت قراءة الصورة المرفقة.");
    }
  };

  const handleAttachAudioFiles = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    setErrorMsg(null);
    try {
      const additions: PendingChatMedia[] = [];
      for (const f of files) {
        const { base64, mimeType } = await blobToBase64(f);
        additions.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: "audio",
          name: f.name,
          mimeType,
          data: base64,
          fileOrBlob: f,
          previewUrl: URL.createObjectURL(f),
        });
      }
      setPendingMedia((prev) => [...prev, ...additions]);
    } catch {
      setErrorMsg("تعذّرت قراءة الملف الصوتي المرفق.");
    }
  };

  const handleToggleVoiceRecord = async () => {
    setErrorMsg(null);
    if (isRecording) {
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMsg("المتصفح لا يدعم التسجيل المباشر؛ يمكنك إرفاق ملف صوتي.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const chunks: BlobPart[] = [];
      recSecondsRef.current = 0;
      setRecSeconds(0);

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        if (recTimerRef.current) {
          window.clearInterval(recTimerRef.current);
          recTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size > 0) {
          const { base64 } = await blobToBase64(blob);
          setPendingMedia((prev) => [
            ...prev,
            {
              id: `${Date.now()}-rec`,
              type: "audio",
              name: `تسجيل صوتي (${formatDurationSeconds(recSecondsRef.current)}).webm`,
              mimeType,
              data: base64,
              duration: Math.max(1, recSecondsRef.current),
              fileOrBlob: blob,
              previewUrl: URL.createObjectURL(blob),
            },
          ]);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      recTimerRef.current = window.setInterval(() => {
        recSecondsRef.current += 1;
        setRecSeconds(recSecondsRef.current);
      }, 1000);
    } catch {
      setErrorMsg("تعذّر فتح الميكروفون. تحقق من أذونات المتصفح.");
      setIsRecording(false);
    }
  };

  const removePendingMedia = (id: string) => {
    setPendingMedia((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleSendMessage = async (overridePrompt?: string) => {
    const textToSend = (overridePrompt ?? promptInput).trim();
    if (!textToSend && pendingMedia.length === 0) return;

    setErrorMsg(null);
    setIsSending(true);

    try {
      let convId = activeConvId;
      if (!convId) {
        const titlePreview =
          textToSend.slice(0, 42) ||
          (selectedNote ? `ملاحظة: ${selectedNote.title}` : "محادثة جديدة");
        const created = await createAiConversation({
          title: titlePreview,
          course_id: selectedCourseId || null,
          note_id: selectedNoteId || null,
          model: selectedModel,
        });
        convId = created.id;
        setActiveConvId(convId);
      } else if (
        activeConversation &&
        (activeConversation.course_id !== (selectedCourseId || null) ||
          activeConversation.note_id !== (selectedNoteId || null))
      ) {
        await updateAiConversation(convId, {
          course_id: selectedCourseId || null,
          note_id: selectedNoteId || null,
        });
      }

      // رفع أو تجهيز المرفقات للحفظ في السجل
      const savedAttachments: NoteAttachment[] = [];
      for (const media of pendingMedia) {
        try {
          const uploaded = await uploadNoteMedia(media.fileOrBlob, {
            type: media.type,
            name: media.name,
            duration: media.duration,
            mimeType: media.mimeType,
          });
          savedAttachments.push(uploaded);
        } catch {
          // في حال تعذّر الرفع السحابي نحتفظ بالمرجع المؤقت دون إيقاف الإرسال
          savedAttachments.push({
            id: media.id,
            type: media.type,
            path: `inline/${media.name}`,
            name: media.name,
            mime_type: media.mimeType,
            duration: media.duration,
            local_url: media.previewUrl,
          });
        }
      }

      await appendAiMessage({
        conversation_id: convId,
        role: "user",
        content: textToSend || "تحليل المرفقات الصوتية / المصوّرة",
        attachments: savedAttachments,
      });

      const currentMediaPayload = pendingMedia.map((m) => ({
        type: m.type,
        mimeType: m.mimeType,
        data: m.data,
        name: m.name,
      }));

      setPromptInput("");
      setPendingMedia([]);

      const upcomingAssignments = assignments
        .filter((a) => a.status !== "completed")
        .slice(0, 5)
        .map((a) => `- ${a.title} (${a.due_date.slice(0, 10)})`)
        .join("\n");

      const courseContext = selectedCourse
        ? `${selectedCourse.name} (${selectedCourse.code}) — المحاضر: ${selectedCourse.instructor}`
        : upcomingAssignments
          ? `التكاليف غير المكتملة:\n${upcomingAssignments}`
          : "";

      const noteContext = selectedNote
        ? `عنوان الملاحظة: ${selectedNote.title}\n${selectedNote.content}`
        : "";

      const reqHeaders: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (aiSettings.apiKey?.trim()) {
        reqHeaders["x-gemini-api-key"] = aiSettings.apiKey.trim();
      }

      const res = await fetch(resolveApiEndpoint("/api/assistant/chat"), {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify({
          provider: aiSettings.provider,
          apiKey: aiSettings.apiKey?.trim() || undefined,
          model: selectedModel,
          prompt: textToSend,
          history: activeMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          courseContext,
          noteContext,
          attachments: currentMediaPayload,
        }),
      });

      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        setErrorMsg(data.error || "تعذّر الحصول على استجابة من المساعد الذكي.");
        return;
      }

      await appendAiMessage({
        conversation_id: convId,
        role: "assistant",
        content: data.reply,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "حدث خطأ أثناء التواصل مع المساعد الذكي."
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleOpenInGemini = async () => {
    const prompt = buildNoteGeminiPrompt({
      course: selectedCourse,
      note: selectedNote
        ? { title: selectedNote.title, content: selectedNote.content }
        : null,
      customPrompt: promptInput.trim() || undefined,
    });
    await openInGeminiWithPrompt(prompt);
    setGeminiToast("تم نسخ المحتوى — الصقه مباشرة في Gemini");
    window.setTimeout(() => setGeminiToast(null), 3500);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedMsgId(id);
      window.setTimeout(() => setCopiedMsgId(null), 1800);
    }
  };

  const conversationListBody = (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleStartNewConversation}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-2 text-xs font-bold text-white transition-colors"
        >
          <MessageSquarePlus className="w-4 h-4" />
          <span>محادثة جديدة</span>
        </button>
        {historyOpen && (
          <button
            type="button"
            onClick={() => setHistoryOpen(false)}
            className="lg:hidden p-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]"
            aria-label="إغلاق السجل"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {aiConversations.length === 0 ? (
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] text-center py-8 px-2">
            لا توجد محادثات محفوظة بعد. ابدأ بسؤال المساعد الذكي!
          </p>
        ) : (
          aiConversations.map((conv) => {
            const isSelected = activeConvId === conv.id;
            return (
              <div
                key={conv.id}
                onClick={() => handleSelectConversation(conv.id)}
                className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition-colors ${
                  isSelected
                    ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]"
                    : "border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{conv.title}</div>
                  <div className="text-[10px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                    {new Date(conv.updated_at).toLocaleDateString("ar-EG")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteAiConversation(conv.id);
                    if (activeConvId === conv.id) setActiveConvId(null);
                  }}
                  aria-label="حذف المحادثة"
                  className="p-1 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-rose-500 opacity-80 group-hover:opacity-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* الترويسة */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-3 py-2 text-xs font-semibold"
          >
            <History className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>السجل</span>
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2 text-[#0F172A] dark:text-[#F8FAFC]">
              <Bot className="w-6 h-6 text-[#1E40AF] dark:text-[#3B82F6]" />
              <span>المساعد الذكي الشخصي</span>
            </h1>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              اسأل عن محاضراتك وملاحظاتك، وحلّل الصور والتسجيلات الصوتية مباشرة عبر Gemini.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-3.5 py-2 text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6] hover:opacity-90"
          >
            <Wifi className="w-3.5 h-3.5" />
            <span>الربط مع Gemini</span>
          </button>

          <button
            type="button"
            onClick={() => void handleOpenInGemini()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-3.5 py-2 text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>فتح في تطبيق Gemini</span>
          </button>
        </div>
      </div>

      {isOfflineActive && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D97706]/30 dark:border-[#F59E0B]/30 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] px-4 py-3 text-xs text-[#92400E] dark:text-[#F59E0B]">
          <div className="flex items-center gap-2">
            <CloudOff className="w-4 h-4 shrink-0" />
            <span>
              المساعد الذكي يتطلب اتصالاً بالإنترنت لإرسال الرسائل إلى Gemini. يمكنك تصفح محادثاتك وملاحظاتك المحفوظة محلياً الآن.
            </span>
          </div>
          {manualOfflineMode && (
            <button
              type="button"
              onClick={() => void toggleManualOfflineMode(false)}
              className="rounded-lg bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-1.5 text-[11px] font-bold text-white shrink-0"
            >
              إيقاف وضع بدون إنترنت
            </button>
          )}
        </div>
      )}

      {geminiToast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{geminiToast}</span>
        </div>
      )}

      {/* تبويب التبديل بين المحادثة الذكية والاختبار السريع */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] w-fit">
        <button
          type="button"
          onClick={() => setWorkspaceMode("chat")}
          className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            workspaceMode === "chat"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <span>المحادثة الذكية</span>
        </button>
        <button
          type="button"
          onClick={() => setWorkspaceMode("quiz")}
          className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            workspaceMode === "quiz"
              ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
              : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>اختبار سريع (5 أسئلة)</span>
        </button>
      </div>

      {workspaceMode === "quiz" ? (
        <AssistantQuickQuiz
          courses={courses}
          notes={notes}
          aiSettings={aiSettings}
          isOfflineActive={isOfflineActive}
          onOpenConnectModal={() => setConnectModalOpen(true)}
        />
      ) : (
        <>
      {/* حاوية المحادثة الرئيسية */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch min-h-[620px]">
        {/* الشريط الجانبي لسجل المحادثات (كمبيوتر) */}
        <aside className="hidden lg:flex flex-col rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] overflow-hidden max-h-[680px]">
          {conversationListBody}
        </aside>

        {/* درج سجل المحادثات (جوال) */}
        {historyOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden bg-black/60 flex"
            onClick={() => setHistoryOpen(false)}
          >
            <div
              className="w-72 max-w-[85vw] h-full bg-white dark:bg-[#131C31] border-l border-[#E2E8F0] dark:border-[#1E293B]"
              onClick={(e) => e.stopPropagation()}
            >
              {conversationListBody}
            </div>
          </div>
        )}

        {/* مساحة المحادثة */}
        <div className="lg:col-span-3 flex flex-col rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] overflow-hidden min-h-[600px] max-h-[680px]">
          {/* شريط السياق: المادة + الملاحظة + النموذج */}
          <div className="p-3 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
              <BookOpen className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6] shrink-0" />
              <select
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                aria-label="المادة الدراسية المرتبطة"
                className="w-full rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-2.5 py-1.5 text-xs outline-none"
              >
                <option value="">كل المواد (سياق عام)</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
              <FileText className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <select
                value={selectedNoteId}
                onChange={(e) => setSelectedNoteId(e.target.value)}
                aria-label="الملاحظة المرتبطة"
                className="w-full rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-2.5 py-1.5 text-xs outline-none"
              >
                <option value="">بدون ملاحظة محددة</option>
                {notes
                  .filter(
                    (n) => !selectedCourseId || n.course_id === selectedCourseId
                  )
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
              </select>
            </div>

            {aiSettings.provider === "gemini" && (
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                aria-label="اختيار نموذج Gemini"
                className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-2.5 py-1.5 text-xs font-medium outline-none"
              >
                <option value="gemini-2.5-flash">Gemini 2.5 Flash (الوسائط والسرعة)</option>
                <option value="gemini-2.5-pro">Gemini 2.5 Pro (التحليل العميق)</option>
              </select>
            )}
          </div>

          {/* شارة جاهزية المفتاح المشترك للدفعة */}
          {aiSettings.provider === "gemini" && !aiSettings.apiKey?.trim() && (
            <div className="px-3.5 py-2 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-emerald-500/[0.06] text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                <span>
                  المساعد الذكي جاهز عبر المفتاح المشترك للدفعة (ويمكنك إضافة مفتاحك الخاص اختيارياً)
                </span>
              </span>
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="text-[11px] font-bold text-[#1E40AF] dark:text-[#3B82F6] hover:underline shrink-0"
              >
                إضافة مفتاح خاص
              </button>
            </div>
          )}

          {/* الرسائل */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {activeMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] border border-[#1E40AF]/25 dark:border-[#3B82F6]/30 flex items-center justify-center text-[#1E40AF] dark:text-[#3B82F6]">
                  <Sparkles className="w-7 h-7" />
                </div>
                <div className="space-y-1 max-w-md">
                  <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    مرحباً! كيف أساعدك في دراستك اليوم؟
                  </h2>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                    اختر مادة أو ملاحظة من الأعلى، أو ارفع صورة سبورة أو تسجيلاً صوتياً للمحاضرة، أو جرّب أحد الاقتراحات السريعة:
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 max-w-xl">
                  {SUGGESTION_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setPromptInput(chip.prompt);
                      }}
                      className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] px-3.5 py-2 text-xs font-semibold hover:border-[#1E40AF] dark:hover:border-[#3B82F6] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] transition-colors"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === "user" ? "justify-start" : "justify-end"
                  }`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 space-y-2.5 ${
                      msg.role === "user"
                        ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                        : "border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC]"
                    }`}
                  >
                    {msg.attachments && msg.attachments.length > 0 && (
                      <NoteMediaAttachments
                        attachments={msg.attachments}
                        compact
                      />
                    )}

                    {msg.role === "user" ? (
                      <p className="text-sm whitespace-pre-wrap leading-relaxed">
                        {msg.content}
                      </p>
                    ) : (
                      <>
                        <MarkdownRenderer content={msg.content} />
                        <div className="flex justify-end pt-1 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyMessage(msg.id, msg.content)
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                                <span className="text-emerald-500">تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>نسخ الإجابة</span>
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}

            {isSending && (
              <div className="flex justify-end">
                <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] px-4 py-3 text-xs text-[#475569] dark:text-[#94A3B8] flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#1E40AF] dark:text-[#3B82F6]" />
                  <span>يفكّر المساعد الذكي ويُعدّ الإجابة...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* شريط الخطأ */}
          {errorMsg && (
            <div className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {errorMsg}
              </span>
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="underline font-bold shrink-0"
              >
                إعداد Gemini
              </button>
            </div>
          )}

          {/* المرفقات المعلّقة قبل الإرسال */}
          {pendingMedia.length > 0 && (
            <div className="mx-4 mb-2 flex flex-wrap gap-2">
              {pendingMedia.map((m) => (
                <div
                  key={m.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-2.5 py-1.5 text-xs"
                >
                  {m.type === "image" ? (
                    <ImagePlus className="w-3.5 h-3.5 text-sky-500" />
                  ) : (
                    <FileAudio className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                  )}
                  <span className="max-w-[140px] truncate">{m.name}</span>
                  <button
                    type="button"
                    onClick={() => removePendingMedia(m.id)}
                    aria-label="إزالة المرفق"
                    className="text-[#475569] dark:text-[#94A3B8] hover:text-rose-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* صندوق الإرسال */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendMessage();
            }}
            className="p-3 border-t border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] space-y-2"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                placeholder="اكتب سؤالك للمساعد الذكي... (أو أرفق صورة سبورة / تسجيل محاضرة)"
                className="flex-1 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-3.5 py-2.5 text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] resize-none"
              />
              <button
                type="submit"
                disabled={
                  isOfflineActive ||
                  isSending ||
                  (!promptInput.trim() && pendingMedia.length === 0)
                }
                aria-label="إرسال"
                className="h-11 px-4 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                {isSending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>إرسال</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-2.5 py-1 font-semibold hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-sky-500" />
                  <span>إرفاق صورة</span>
                </button>

                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] px-2.5 py-1 font-semibold hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                >
                  <FileAudio className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F59E0B]" />
                  <span>ملف صوتي</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleVoiceRecord()}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold ${
                    isRecording
                      ? "border-rose-500 bg-rose-500/15 text-rose-500"
                      : "border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      <span dir="ltr">إيقاف ({formatDurationSeconds(recSeconds)})</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-rose-500" />
                      <span>تسجيل صوت</span>
                    </>
                  )}
                </button>

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleAttachImages}
                  className="hidden"
                />
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
                  onChange={handleAttachAudioFiles}
                  className="hidden"
                />
              </div>

              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="lg:hidden inline-flex items-center gap-1 text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
              >
                <PanelRightOpen className="w-3.5 h-3.5" />
                <span>المحادثات ({aiConversations.length})</span>
              </button>
            </div>
          </form>
        </div>
      </div>
        </>
      )}

      {connectModalOpen && (
        <GeminiConnectCard
          isModal
          onClose={() => setConnectModalOpen(false)}
          samplePromptText={buildNoteGeminiPrompt({
            course: selectedCourse,
            note: selectedNote
              ? { title: selectedNote.title, content: selectedNote.content }
              : null,
            customPrompt: promptInput.trim() || undefined,
          })}
        />
      )}
    </div>
  );
}

export default function AssistantPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[400px] text-xs text-[#475569] dark:text-[#94A3B8]">
          جاري تحميل المساعد الذكي...
        </div>
      }
    >
      <AssistantWorkspace />
    </Suspense>
  );
}
