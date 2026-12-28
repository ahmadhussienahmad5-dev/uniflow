"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Bot,
  CalendarClock,
  CalendarPlus,
  Camera,
  CheckCircle2,
  Code2,
  Edit3,
  ExternalLink,
  Eye,
  FileAudio,
  FileText,
  ImagePlus,
  Layers,
  Loader2,
  MapPin,
  Mic,
  Pause,
  PenLine,
  Play,
  Plus,
  Printer,
  Share2,
  Sigma,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { useOfficialTimetable } from "@/hooks/useOfficialTimetable";

const MarkdownRenderer = dynamic(
  () => import("@/components/MarkdownRenderer").then((m) => m.MarkdownRenderer),
  {
    loading: () => (
      <div className="h-28 rounded-xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const OfficialTimetableCard = dynamic(
  () =>
    import("@/components/OfficialTimetableCard").then(
      (m) => m.OfficialTimetableCard
    ),
  {
    loading: () => (
      <div className="h-44 rounded-2xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse mb-6" />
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
      <div className="h-20 rounded-xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);
import { exportLecturesToIcs } from "@/lib/ics-export";
import {
  buildNoteGeminiPrompt,
  openInGeminiWithPrompt,
} from "@/lib/gemini-connect";
import {
  compressImageFile,
  compressImageToLightDataUrl,
  formatDurationSeconds,
} from "@/lib/media-utils";
import { saveFlashcardDraft } from "@/lib/flashcards";
import { isNativePlatform } from "@/lib/capacitor-native";
import {
  buildPrintableCourseNotesHtml,
  type PrintableNoteEntry,
} from "@/lib/notes-export";
import type { OfficialTimetableSlot } from "@/lib/official-timetable";
import {
  ARABIC_DAYS,
  formatTime12Ar,
  getDayLabel,
  LECTURE_TYPE_LABELS,
  timeToMinutes,
} from "@/lib/utils";
import type {
  Course,
  Lecture,
  LectureType,
  Note,
  NoteAttachment,
} from "@/types/uniflow";

export default function LecturesAndNotesPage() {
  const router = useRouter();
  const {
    studentGroup,
    isAdmin,
    courses: contextCourses,
    lectures: contextLectures,
    notes,
    addLecture,
    updateLecture,
    deleteLecture,
    addNote,
    updateNote,
    deleteNote,
    uploadNoteMedia,
    getNoteMediaUrl,
    deleteNoteMedia,
    submitSharedSummary,
  } = useUniFlow();

  const {
    courses: officialCourses,
    sections: officialSections,
    studentGroupFromRoster,
  } = useOfficialTimetable();

  const effectiveGroup = studentGroupFromRoster ?? studentGroup;

  // Unify courses from active-term official courses + any personal context courses (Single Source of Truth)
  const courses = useMemo<Course[]>(() => {
    const byId = new Map<string, Course>();
    for (const oc of officialCourses) {
      byId.set(oc.id, {
        id: oc.id,
        name: oc.name,
        code: oc.code,
        instructor: oc.instructor || "",
        color: oc.color || "#1E40AF",
        credit_hours: oc.credit_hours || 3,
        drive_folder_url: oc.drive_folder_url || "",
        created_at: "",
      });
    }
    for (const cc of contextCourses) {
      if (!byId.has(cc.id)) {
        byId.set(cc.id, cc);
      }
    }
    return Array.from(byId.values());
  }, [contextCourses, officialCourses]);

  // Unify lectures from official course_sections (filtered to student's group) + any personal lectures
  const lectures = useMemo<Lecture[]>(() => {
    const officialMapped: Lecture[] = officialSections
      .filter(
        (sec) =>
          sec.group_name === "all" || sec.group_name === effectiveGroup
      )
      .map((sec) => ({
        id: sec.id,
        course_id: sec.course_id,
        title: `${sec.course_name} (${sec.session_type}${sec.target_group && sec.target_group !== "م1" ? ` ${sec.target_group}` : ""})`,
        day_of_week: sec.day_of_week,
        start_time: sec.start_time,
        end_time: sec.end_time,
        location: sec.room_name || "",
        lecture_type:
          sec.section_type === "practical"
            ? "lab"
            : sec.section_type === "tutorial"
              ? "section"
              : "lecture",
        created_at: "",
      }));

    if (officialMapped.length === 0) return contextLectures;
    const seen = new Set(officialMapped.map((l) => l.id));
    return [
      ...officialMapped,
      ...contextLectures.filter((l) => !seen.has(l.id)),
    ];
  }, [contextLectures, effectiveGroup, officialSections]);

  const [activeTab, setActiveTab] = useState<"schedule" | "notes">("schedule");
  const [selectedOfficialSlot, setSelectedOfficialSlot] =
    useState<OfficialTimetableSlot | null>(null);
  const [selectedOfficialCourseId, setSelectedOfficialCourseId] = useState<
    string | null
  >(null);

  // --- حالة المحاضرات ---
  const [lectureModalOpen, setLectureModalOpen] = useState(false);
  const [editingLecture, setEditingLecture] = useState<Lecture | null>(null);
  const [lecCourseId, setLecCourseId] = useState("");
  const [lecTitle, setLecTitle] = useState("");
  const [lecDay, setLecDay] = useState<number>(0);
  const [lecStart, setLecStart] = useState("09:00");
  const [lecEnd, setLecEnd] = useState("10:30");
  const [lecLocation, setLecLocation] = useState("");
  const [lecType, setLecType] = useState<LectureType>("lecture");

  // --- حالة الملاحظات الذكية والوسائط ---
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteCourseId, setNoteCourseId] = useState("");
  const [noteLectureId, setNoteLectureId] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteAttachments, setNoteAttachments] = useState<NoteAttachment[]>([]);
  const [editorView, setEditorView] = useState<"split" | "edit" | "preview">(
    "split"
  );
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);
  const [mediaErrorMsg, setMediaErrorMsg] = useState<string | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [geminiToast, setGeminiToast] = useState<string | null>(null);
  const [filterNoteCourse, setFilterNoteCourse] = useState("all");
  const [icsFeedback, setIcsFeedback] = useState<string | null>(null);
  const [sharingNote, setSharingNote] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [printPreviewData, setPrintPreviewData] = useState<{
    course: Course;
    entries: PrintableNoteEntry[];
    exportDateStr: string;
  } | null>(null);

  // --- حالة التسجيل الصوتي المباشر ---
  const [recState, setRecState] = useState<"idle" | "recording" | "paused">("idle");
  const [recSeconds, setRecSeconds] = useState(0);
  const [pendingAudio, setPendingAudio] = useState<{
    blob: Blob;
    previewUrl: string;
    duration: number;
    mimeType: string;
  } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recSecondsRef = useRef<number>(0);

  const imageUploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const audioUploadInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportLecturesIcs = () => {
    const ok = exportLecturesToIcs(lectures, courses);
    setIcsFeedback(
      ok
        ? "تم تنزيل ملف جدول المحاضرات (.ics) مع تذكير تلقائي قبل 15 دقيقة."
        : "لا توجد محاضرات مجدولة لتصديرها."
    );
    window.setTimeout(() => setIcsFeedback(null), 4000);
  };

  const courseMap = useMemo(() => {
    const map = new Map<string, (typeof courses)[number]>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const loadNoteIntoEditor = React.useCallback((note: Note) => {
    setSelectedNoteId(note.id);
    setNoteTitle(note.title);
    setNoteCourseId(note.course_id);
    setNoteLectureId(note.lecture_id ?? "");
    setNoteContent(note.content);
    setNoteAttachments(Array.isArray(note.attachments) ? note.attachments : []);
    setMediaErrorMsg(null);
  }, []);

  const startNewNote = React.useCallback(
    (prefillCourseId?: string, prefillTitle?: string) => {
      setSelectedNoteId(null);
      setNoteTitle(prefillTitle ?? "");
      setNoteCourseId(prefillCourseId || courses[0]?.id || "");
      setNoteLectureId("");
      setNoteAttachments([]);
      setMediaErrorMsg(null);
      setNoteContent(
        `# ${prefillTitle || "عنوان الملاحظة"}\n\nاكتب ملخصك هنا، مع دعم المعادلات الرياضية:\n\n$$E = mc^2$$\n\n\`\`\`python\ndef solve(n):\n    return n * (n + 1) // 2\n\`\`\``
      );
    },
    [courses]
  );

  useEffect(() => {
    return () => {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (pendingAudio?.previewUrl) {
        URL.revokeObjectURL(pendingAudio.previewUrl);
      }
    };
  }, [pendingAudio?.previewUrl]);

  const stopRecordingTimer = () => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
  };

  const startRecordingTimer = () => {
    stopRecordingTimer();
    recTimerRef.current = window.setInterval(() => {
      recSecondsRef.current += 1;
      setRecSeconds(recSecondsRef.current);
    }, 1000);
  };

  const handleStartRecording = async () => {
    setMediaErrorMsg(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMediaErrorMsg(
        "المتصفح الحالي لا يدعم التسجيل الصوتي المباشر؛ يمكنك استخدام «رفع ملف صوتي»."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      recSecondsRef.current = 0;
      setRecSeconds(0);

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopRecordingTimer();
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size > 0) {
          const previewUrl = URL.createObjectURL(blob);
          setPendingAudio({
            blob,
            previewUrl,
            duration: Math.max(1, recSecondsRef.current),
            mimeType,
          });
        }
        setRecState("idle");
      };

      recorder.start(250);
      setRecState("recording");
      startRecordingTimer();
    } catch {
      setMediaErrorMsg(
        "تعذّر الوصول إلى الميكروفون. تأكد من منح إذن الميكروفون في المتصفح."
      );
      setRecState("idle");
    }
  };

  const handlePauseOrResumeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recState === "recording") {
      recorder.pause();
      stopRecordingTimer();
      setRecState("paused");
    } else if (recState === "paused") {
      recorder.resume();
      startRecordingTimer();
      setRecState("recording");
    }
  };

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
  };

  const handleAttachRecordedAudio = async () => {
    if (!pendingAudio) return;
    setIsUploadingMedia(true);
    setMediaErrorMsg(null);
    try {
      const stamp = new Date().toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const attachment = await uploadNoteMedia(pendingAudio.blob, {
        type: "audio",
        name: `تسجيل صوتي (${stamp}).webm`,
        duration: pendingAudio.duration,
        mimeType: pendingAudio.mimeType,
      });
      setNoteAttachments((prev) => [...prev, attachment]);
      URL.revokeObjectURL(pendingAudio.previewUrl);
      setPendingAudio(null);
    } catch (err) {
      setMediaErrorMsg(
        err instanceof Error ? err.message : "فشل رفع التسجيل الصوتي."
      );
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleDiscardPendingAudio = () => {
    if (pendingAudio?.previewUrl) {
      URL.revokeObjectURL(pendingAudio.previewUrl);
    }
    setPendingAudio(null);
  };

  const handleAudioFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    setIsUploadingMedia(true);
    setMediaErrorMsg(null);
    try {
      const uploaded: NoteAttachment[] = [];
      for (const file of files) {
        const item = await uploadNoteMedia(file, {
          type: "audio",
          name: file.name,
          mimeType: file.type || "audio/mpeg",
        });
        uploaded.push(item);
      }
      setNoteAttachments((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setMediaErrorMsg(
        err instanceof Error ? err.message : "فشل رفع الملف الصوتي."
      );
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleImageFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    setIsUploadingMedia(true);
    setMediaErrorMsg(null);
    try {
      const uploaded: NoteAttachment[] = [];
      for (const file of files) {
        const compressed = await compressImageFile(file);
        const item = await uploadNoteMedia(compressed, {
          type: "image",
          name: compressed.name,
          mimeType: compressed.type || "image/jpeg",
        });
        uploaded.push(item);
      }
      setNoteAttachments((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setMediaErrorMsg(
        err instanceof Error ? err.message : "فشل رفع الصورة أو ضغطها."
      );
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleRemoveAttachment = async (attachmentId: string) => {
    const target = noteAttachments.find((a) => a.id === attachmentId);
    setNoteAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    if (target?.path) {
      await deleteNoteMedia(target.path);
    }
  };

  const handleSelectOfficialSlot = (
    slot: OfficialTimetableSlot | null,
    matchedCourse?: Course
  ) => {
    setSelectedOfficialSlot(slot);
    if (!slot) {
      setSelectedOfficialCourseId(null);
      setFilterNoteCourse("all");
      return;
    }
    const courseId = matchedCourse?.id ?? null;
    setSelectedOfficialCourseId(courseId);
    if (courseId) {
      setFilterNoteCourse(courseId);
    }
  };

  const handleAddNoteForOfficialSlot = (
    slot: OfficialTimetableSlot,
    matchedCourse?: Course
  ) => {
    const courseId = matchedCourse?.id ?? courses[0]?.id ?? "";
    setSelectedOfficialSlot(slot);
    setSelectedOfficialCourseId(matchedCourse?.id ?? null);
    setActiveTab("notes");
    startNewNote(courseId, `ملاحظات: ${slot.displayLabel}`);
  };

  const handleAskAssistantAboutNote = async () => {
    if (selectedNoteId) {
      router.push(`/assistant?noteId=${encodeURIComponent(selectedNoteId)}`);
      return;
    }
    if (effectiveNoteCourseId && noteTitle.trim()) {
      const created = await addNote({
        course_id: effectiveNoteCourseId,
        lecture_id: noteLectureId || null,
        title: noteTitle.trim(),
        content: noteContent,
        attachments: noteAttachments,
      });
      if (created) {
        setSelectedNoteId(created.id);
        router.push(`/assistant?noteId=${encodeURIComponent(created.id)}`);
        return;
      }
    }
    router.push("/assistant");
  };

  const handleOpenNoteInGemini = async () => {
    const course = courseMap.get(effectiveNoteCourseId) ?? null;
    const lecture = lectures.find((l) => l.id === noteLectureId) ?? null;
    const prompt = buildNoteGeminiPrompt({
      course,
      lecture,
      note: {
        title: noteTitle.trim() || "ملاحظة بدون عنوان",
        content: noteContent,
      },
    });
    await openInGeminiWithPrompt(prompt);
    setGeminiToast("تم نسخ المحتوى — الصقه مباشرة في Gemini");
    window.setTimeout(() => setGeminiToast(null), 3500);
  };

  const handleShareNoteToBatch = async (targetNote?: Note) => {
    const titleVal = (targetNote ? targetNote.title : noteTitle).trim();
    const contentVal = (targetNote ? targetNote.content : noteContent).trim();
    const cId = targetNote ? targetNote.course_id : effectiveNoteCourseId;
    const attachmentsVal = targetNote
      ? targetNote.attachments ?? []
      : noteAttachments;

    if (!titleVal || !contentVal) {
      setShareToast("يرجى كتابة عنوان ومحتوى الملاحظة أولاً قبل النشر.");
      window.setTimeout(() => setShareToast(null), 3500);
      return;
    }

    const course = courseMap.get(cId);
    const courseLabel = course
      ? course.code
        ? `${course.code} - ${course.name}`
        : course.name
      : "مادة عامة";

    setSharingNote(true);
    setShareToast(null);
    try {
      let lightImageUrl: string | null = null;
      const firstImage = attachmentsVal.find((a) => a.type === "image");
      if (firstImage) {
        const rawUrl =
          firstImage.local_url || (await getNoteMediaUrl(firstImage));
        if (rawUrl) {
          lightImageUrl = await compressImageToLightDataUrl(rawUrl, 960, 0.65);
        }
      }

      await submitSharedSummary({
        course_name: courseLabel,
        title: titleVal,
        content: contentVal,
        image_url: lightImageUrl,
      });

      setShareToast(
        isAdmin
          ? "تم نشر الملخص في بنك ملخصات الدفعة بنجاح."
          : "تم الإرسال للمراجعة وسيظهر للدفعة فور موافقة المشرف."
      );
      window.setTimeout(() => setShareToast(null), 5000);
    } catch (err) {
      setShareToast(
        err instanceof Error ? err.message : "تعذّر إرسال الملخص للمراجعة."
      );
      window.setTimeout(() => setShareToast(null), 4000);
    } finally {
      setSharingNote(false);
    }
  };

  const handleGenerateFlashcardsFromNote = (targetNote?: Note) => {
    const titleVal = (targetNote ? targetNote.title : noteTitle).trim();
    const contentVal = (targetNote ? targetNote.content : noteContent).trim();
    const cId = targetNote ? targetNote.course_id : effectiveNoteCourseId;
    const course = courseMap.get(cId);
    const courseLabel = course
      ? course.code
        ? `${course.code} - ${course.name}`
        : course.name
      : "";

    if (!contentVal) {
      setShareToast("اكتب محتوى الملاحظة أولاً لتوليد بطاقات المراجعة.");
      window.setTimeout(() => setShareToast(null), 3000);
      return;
    }

    saveFlashcardDraft({
      title: titleVal || "بطاقات الملاحظة",
      courseName: courseLabel,
      text: contentVal,
      autoGenerate: true,
    });
    router.push("/flashcards?from=draft");
  };

  const effectiveNoteCourseId = noteCourseId || courses[0]?.id || "";
  const exportTargetCourseId =
    filterNoteCourse !== "all" ? filterNoteCourse : effectiveNoteCourseId;
  const exportTargetCourse = courseMap.get(exportTargetCourseId) ?? null;

  const handleOpenCoursePrintPreview = async (courseIdToExport?: string) => {
    const targetId = courseIdToExport || exportTargetCourseId;
    const targetCourse = courseMap.get(targetId);
    if (!targetCourse) {
      setShareToast("اختر مادة أولاً لتصدير ملاحظاتها.");
      window.setTimeout(() => setShareToast(null), 3000);
      return;
    }

    const courseNotes = notes.filter((n) => n.course_id === targetCourse.id);
    if (courseNotes.length === 0) {
      setShareToast(`لا توجد ملاحظات محفوظة لمادة ${targetCourse.name} بعد.`);
      window.setTimeout(() => setShareToast(null), 3500);
      return;
    }

    setPreparingPrint(true);
    try {
      const entries: PrintableNoteEntry[] = [];
      for (const n of courseNotes) {
        const imgs: { name: string; src: string }[] = [];
        const imgAtts = (n.attachments ?? []).filter((a) => a.type === "image");
        for (const att of imgAtts) {
          const url = att.local_url || (await getNoteMediaUrl(att));
          if (!url) continue;
          const embedded =
            isNativePlatform()
              ? (await compressImageToLightDataUrl(url, 1200, 0.78)) ?? url
              : url;
          imgs.push({ name: att.name, src: embedded });
        }
        entries.push({ note: n, images: imgs });
      }

      const exportDateStr = new Intl.DateTimeFormat("ar-SA", {
        dateStyle: "long",
      }).format(new Date());

      setPrintPreviewData({
        course: targetCourse,
        entries,
        exportDateStr,
      });
    } finally {
      setPreparingPrint(false);
    }
  };

  const handleTriggerWebPrint = () => {
    try {
      window.print();
    } catch {
      setShareToast("تعذّر فتح نافذة الطباعة على هذا الجهاز؛ استخدم خيار تنزيل الملف المنسّق.");
      window.setTimeout(() => setShareToast(null), 4000);
    }
  };

  const handleDownloadOrShareCourseHtml = async () => {
    if (!printPreviewData) return;
    const html = buildPrintableCourseNotesHtml(printPreviewData);
    const safeCode = (printPreviewData.course.code || "notes").replace(
      /[^a-zA-Z0-9_-]/g,
      "_"
    );
    const fileName = `UniFlow-${safeCode}-notes.html`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        const file = new File([blob], fileName, {
          type: "text/html;charset=utf-8",
        });
        const navWithCanShare = navigator as Navigator & {
          canShare?: (data: ShareData) => boolean;
        };
        if (!navWithCanShare.canShare || navWithCanShare.canShare({ files: [file] })) {
          await navigator.share({
            title: `ملاحظات ${printPreviewData.course.name}`,
            files: [file],
          });
          return;
        }
      }
    } catch {
      // التراجع للتنزيل المباشر إذا ألغى المستخدم المشاركة أو لم يدعمها الجهاز
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  // فتح الملاحظة المطلوبة عند الانتقال من البحث الشامل (?note=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const noteParam = params.get("note");
    if (noteParam && notes.some((n) => n.id === noteParam)) {
      const target = notes.find((n) => n.id === noteParam)!;
      queueMicrotask(() => {
        setActiveTab("notes");
        loadNoteIntoEditor(target);
      });
    }
  }, [loadNoteIntoEditor, notes]);

  const lecturesByDay = useMemo(() => {
    const filtered = selectedOfficialSlot
      ? lectures.filter((l) => {
          if (selectedOfficialCourseId && l.course_id === selectedOfficialCourseId) {
            return true;
          }
          return l.title
            .toLowerCase()
            .includes(selectedOfficialSlot.subject_name.toLowerCase());
        })
      : lectures;

    return ARABIC_DAYS.map((day) => ({
      ...day,
      items: filtered
        .filter((l) => l.day_of_week === day.value)
        .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)),
    }));
  }, [lectures, selectedOfficialCourseId, selectedOfficialSlot]);

  const openCreateLectureModal = (dayDefault = 0) => {
    setEditingLecture(null);
    setLecCourseId(courses[0]?.id ?? "");
    setLecTitle("");
    setLecDay(dayDefault);
    setLecStart("09:00");
    setLecEnd("10:30");
    setLecLocation("");
    setLecType("lecture");
    setLectureModalOpen(true);
  };

  const openEditLectureModal = (lec: Lecture) => {
    setEditingLecture(lec);
    setLecCourseId(lec.course_id);
    setLecTitle(lec.title);
    setLecDay(lec.day_of_week);
    setLecStart(lec.start_time.slice(0, 5));
    setLecEnd(lec.end_time.slice(0, 5));
    setLecLocation(lec.location);
    setLecType(lec.lecture_type);
    setLectureModalOpen(true);
  };

  const handleSaveLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lecCourseId || !lecTitle.trim()) return;

    if (editingLecture) {
      await updateLecture(editingLecture.id, {
        course_id: lecCourseId,
        title: lecTitle.trim(),
        day_of_week: lecDay,
        start_time: lecStart,
        end_time: lecEnd,
        location: lecLocation.trim(),
        lecture_type: lecType,
      });
    } else {
      await addLecture({
        course_id: lecCourseId,
        title: lecTitle.trim(),
        day_of_week: lecDay,
        start_time: lecStart,
        end_time: lecEnd,
        location: lecLocation.trim(),
        lecture_type: lecType,
      });
    }
    setLectureModalOpen(false);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveNoteCourseId || !noteTitle.trim()) return;
    if (selectedNoteId) {
      await updateNote(selectedNoteId, {
        course_id: effectiveNoteCourseId,
        lecture_id: noteLectureId || null,
        title: noteTitle.trim(),
        content: noteContent,
        attachments: noteAttachments,
      });
    } else {
      const created = await addNote({
        course_id: effectiveNoteCourseId,
        lecture_id: noteLectureId || null,
        title: noteTitle.trim(),
        content: noteContent,
        attachments: noteAttachments,
      });
      if (created) setSelectedNoteId(created.id);
    }
    setNoteSavedMsg("تم حفظ الملاحظة والوسائط بنجاح");
    window.setTimeout(() => setNoteSavedMsg(null), 3000);
  };

  const insertSnippet = (snippet: string) => {
    setNoteContent((prev) => `${prev}\n${snippet}`);
  };

  const filteredNotes = useMemo(() => {
    if (filterNoteCourse === "all") return notes;
    return notes.filter((n) => n.course_id === filterNoteCourse);
  }, [filterNoteCourse, notes]);

  const lecturesForNoteCourse = useMemo(
    () => lectures.filter((l) => l.course_id === effectiveNoteCourseId),
    [effectiveNoteCourseId, lectures]
  );

  return (
    <>
    <div className={`space-y-6 ${printPreviewData ? "no-print" : ""}`}>
      {/* الترويسة */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            المحاضرات والملاحظات الذكية
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] mt-0.5">
            الجدول الدراسي الأسبوعي ومحرر ملاحظات يدعم Markdown والأكواد ومعادلات LaTeX.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center p-1 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31]">
            <button
              type="button"
              onClick={() => setActiveTab("schedule")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                activeTab === "schedule"
                  ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                  : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>الجدول الأسبوعي</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("notes");
                if (!selectedNoteId && notes.length > 0 && !noteTitle) {
                  loadNoteIntoEditor(notes[0]);
                }
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                activeTab === "notes"
                  ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                  : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>الملاحظات الذكية</span>
            </button>
          </div>

          {activeTab === "schedule" ? (
            <>
              <button
                type="button"
                onClick={handleExportLecturesIcs}
                disabled={lectures.length === 0}
                className="px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] hover:border-[#1E40AF] dark:hover:border-[#3B82F6] disabled:opacity-50 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <CalendarPlus className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
                <span>تصدير للتقويم (.ics)</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateLectureModal(0)}
                disabled={courses.length === 0}
                className="px-3.5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>محاضرة</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => startNewNote()}
              disabled={courses.length === 0}
              className="px-3.5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>ملاحظة جديدة</span>
            </button>
          )}
        </div>
      </div>

      {/* الجدول الرسمي التفاعلي لطلاب تقنية المعلومات م1 */}
      <OfficialTimetableCard
        defaultGroup={studentGroup}
        courses={courses}
        selectedSlotId={selectedOfficialSlot?.id ?? null}
        onSelectSlot={handleSelectOfficialSlot}
        onAddNoteForSlot={handleAddNoteForOfficialSlot}
      />

      {icsFeedback && (
        <div className="rounded-2xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-4 py-3 text-xs font-semibold text-[#1E40AF] dark:text-[#3B82F6]">
          {icsFeedback}
        </div>
      )}

      {geminiToast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{geminiToast}</span>
        </div>
      )}

      {/* القسم 1: الجدول الأسبوعي */}
      {activeTab === "schedule" ? (
        <div className="space-y-4">
          {/* عرض سطح المكتب: جدول أسبوعي منظم */}
          <div className="hidden md:block rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] overflow-hidden">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs text-[#475569] dark:text-[#94A3B8]">
                  <th className="py-3 px-4 font-bold w-32">اليوم</th>
                  <th className="py-3 px-4 font-bold">المحاضرات والمواعيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {lecturesByDay.map((day) => (
                  <tr
                    key={day.value}
                    className="hover:bg-[#F5F7FA]/70 dark:hover:bg-[#0B1120]/50 transition-colors"
                  >
                    <td className="py-4 px-4 align-top">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{day.label}</span>
                        <button
                          type="button"
                          onClick={() => openCreateLectureModal(day.value)}
                          disabled={courses.length === 0}
                          className="p-1 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                          title={`إضافة محاضرة ليوم ${day.label}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {day.items.length === 0 ? (
                        <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
                          لا توجد محاضرات مجدولة
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-2.5">
                          {day.items.map((lec) => {
                            const course = courseMap.get(lec.course_id);
                            return (
                              <div
                                key={lec.id}
                                className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3 min-w-[230px] max-w-xs flex-1 space-y-1.5"
                                style={{
                                  borderInlineStartWidth: "4px",
                                  borderInlineStartColor:
                                    course?.color ?? "#1E40AF",
                                }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className="text-[10px] font-bold px-2 py-0.5 rounded-md"
                                    style={{
                                      backgroundColor: `${
                                        course?.color ?? "#1E40AF"
                                      }20`,
                                      color: course?.color ?? "#3B82F6",
                                    }}
                                  >
                                    {course?.code ?? "مادة"} •{" "}
                                    {LECTURE_TYPE_LABELS[lec.lecture_type]}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openEditLectureModal(lec)}
                                      className="p-1 rounded text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void deleteLecture(lec.id)}
                                      className="p-1 rounded text-[#475569] dark:text-[#94A3B8] hover:text-red-500"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <p className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">{lec.title}</p>
                                <div className="flex items-center justify-between text-[11px] text-[#475569] dark:text-[#94A3B8] pt-1">
                                  <span>
                                    {formatTime12Ar(lec.start_time)} -{" "}
                                    {formatTime12Ar(lec.end_time)}
                                  </span>
                                  {lec.location && (
                                    <span className="flex items-center gap-1 truncate max-w-[110px]">
                                      <MapPin className="w-3 h-3 shrink-0" />
                                      {lec.location}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* عرض الجوال: بطاقات يومية مرتبة */}
          <div className="md:hidden space-y-3">
            {lecturesByDay.map((day) => (
              <div
                key={day.value}
                className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{day.label}</h2>
                  <button
                    type="button"
                    onClick={() => openCreateLectureModal(day.value)}
                    disabled={courses.length === 0}
                    className="text-xs text-[#1E40AF] dark:text-[#3B82F6] font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة</span>
                  </button>
                </div>

                {day.items.length === 0 ? (
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">لا توجد محاضرات</p>
                ) : (
                  <div className="space-y-2">
                    {day.items.map((lec) => {
                      const course = courseMap.get(lec.course_id);
                      return (
                        <div
                          key={lec.id}
                          className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3 space-y-1.5"
                          style={{
                            borderInlineStartWidth: "4px",
                            borderInlineStartColor: course?.color ?? "#1E40AF",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-[10px] font-bold px-2 py-0.5 rounded-md"
                              style={{
                                backgroundColor: `${course?.color ?? "#1E40AF"}20`,
                                color: course?.color ?? "#3B82F6",
                              }}
                            >
                              {course?.code} • {LECTURE_TYPE_LABELS[lec.lecture_type]}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditLectureModal(lec)}
                                className="p-1 text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteLecture(lec.id)}
                                className="p-1 text-[#475569] dark:text-[#94A3B8] hover:text-red-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{lec.title}</p>
                          <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#94A3B8]">
                            <span>
                              {formatTime12Ar(lec.start_time)} -{" "}
                              {formatTime12Ar(lec.end_time)}
                            </span>
                            {lec.location && <span>{lec.location}</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* القسم 2: الملاحظات الذكية (Markdown + Code + LaTeX) */
        <div className="space-y-4">
          {shareToast && (
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{shareToast}</span>
            </div>
          )}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-start">
          {/* قائمة الملاحظات */}
          <div className="lg:col-span-1 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5 space-y-3">
            <select
              value={filterNoteCourse}
              onChange={(e) => setFilterNoteCourse(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
            >
              <option value="all">جميع المواد</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={preparingPrint || !exportTargetCourse}
              onClick={() => void handleOpenCoursePrintPreview()}
              className="w-full px-3 py-2 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 disabled:opacity-50 text-[#1E40AF] dark:text-[#3B82F6] text-xs font-bold flex items-center justify-center gap-1.5 transition-opacity"
            >
              {preparingPrint ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>
                تصدير PDF / طباعة
                {exportTargetCourse ? ` (${exportTargetCourse.code})` : ""}
              </span>
            </button>

            <div className="space-y-1.5 max-h-[340px] lg:max-h-[540px] overflow-y-auto">
              {filteredNotes.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] text-center py-6">
                  لا توجد ملاحظات بعد
                </p>
              ) : (
                filteredNotes.map((note) => {
                  const course = courseMap.get(note.course_id);
                  const active = selectedNoteId === note.id;
                  return (
                    <div
                      key={note.id}
                      onClick={() => loadNoteIntoEditor(note)}
                      className={`p-3 rounded-xl border cursor-pointer transition-colors space-y-1 ${
                        active
                          ? "border-[#1E40AF] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)]"
                          : "border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                          style={{
                            backgroundColor: `${course?.color ?? "#1E40AF"}20`,
                            color: course?.color ?? "#3B82F6",
                          }}
                        >
                          {course?.code ?? "مادة"}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteNote(note.id);
                            if (selectedNoteId === note.id) startNewNote();
                          }}
                          className="p-1 text-[#475569] dark:text-[#94A3B8] hover:text-red-500"
                          aria-label="حذف الملاحظة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs font-bold truncate text-[#0F172A] dark:text-[#F8FAFC]">{note.title}</p>
                      {Array.isArray(note.attachments) && note.attachments.length > 0 && (
                        <div className="flex items-center gap-2 text-[10px] text-[#475569] dark:text-[#94A3B8]">
                          {note.attachments.some((a) => a.type === "image") && (
                            <span className="inline-flex items-center gap-1">
                              <ImagePlus className="w-3 h-3 text-sky-500" />
                              {note.attachments.filter((a) => a.type === "image").length} صور
                            </span>
                          )}
                          {note.attachments.some((a) => a.type === "audio") && (
                            <span className="inline-flex items-center gap-1">
                              <Mic className="w-3 h-3 text-[#1E40AF] dark:text-[#3B82F6]" />
                              {note.attachments.filter((a) => a.type === "audio").length} صوت
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={sharingNote}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleShareNoteToBatch(note);
                          }}
                          className="px-2 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1"
                        >
                          <Share2 className="w-3 h-3" />
                          <span>نشر للدفعة</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleGenerateFlashcardsFromNote(note);
                          }}
                          className="px-2 py-1 rounded-lg bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 text-[#1E40AF] dark:text-[#3B82F6] text-[10px] font-bold inline-flex items-center gap-1"
                        >
                          <Layers className="w-3 h-3" />
                          <span>بطاقات</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* محرر ومعاينة الملاحظة */}
          <form
            onSubmit={handleSaveNote}
            className="lg:col-span-3 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="عنوان الملاحظة..."
                className="sm:col-span-1 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm font-semibold outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
              />

              <select
                required
                value={effectiveNoteCourseId}
                onChange={(e) => {
                  setNoteCourseId(e.target.value);
                  setNoteLectureId("");
                }}
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
              >
                <option value="">اختر المادة...</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </select>

              <select
                value={noteLectureId}
                onChange={(e) => setNoteLectureId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
              >
                <option value="">ربط بمحاضرة (اختياري)</option>
                {lecturesForNoteCourse.map((l) => (
                  <option key={l.id} value={l.id}>
                    {getDayLabel(l.day_of_week)} - {l.title}
                  </option>
                ))}
              </select>
            </div>

            {/* شريط أدوات Markdown + LaTeX + تبديل العرض */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0] dark:border-[#1E293B]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => insertSnippet("```python\n# كود برمجي\n```")}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] font-semibold flex items-center gap-1 hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                >
                  <Code2 className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                  <span>كتلة كود</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippet("$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$")
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] font-semibold flex items-center gap-1 hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                >
                  <Sigma className="w-3.5 h-3.5 text-emerald-500" />
                  <span>معادلة LaTeX</span>
                </button>

                {/* أزرار الوسائط: الصوت والصور والكاميرا */}
                {recState === "idle" ? (
                  <button
                    type="button"
                    onClick={() => void handleStartRecording()}
                    className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1 hover:bg-rose-500/20"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>تسجيل صوتي مباشر</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-300">
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                    <span dir="ltr">{formatDurationSeconds(recSeconds)}</span>
                    <button
                      type="button"
                      onClick={handlePauseOrResumeRecording}
                      aria-label={recState === "recording" ? "إيقاف مؤقت" : "استئناف"}
                      className="rounded p-0.5 hover:bg-rose-500/20"
                    >
                      {recState === "recording" ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopRecording}
                      aria-label="إيقاف التسجيل"
                      className="rounded p-0.5 hover:bg-rose-500/20"
                    >
                      <Square className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => audioUploadInputRef.current?.click()}
                  disabled={isUploadingMedia}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] font-semibold flex items-center gap-1 hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] disabled:opacity-50"
                >
                  <FileAudio className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F59E0B]" />
                  <span>رفع ملف صوتي</span>
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isUploadingMedia}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] font-semibold flex items-center gap-1 hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5 text-sky-500" />
                  <span>التقاط صورة</span>
                </button>

                <button
                  type="button"
                  onClick={() => imageUploadInputRef.current?.click()}
                  disabled={isUploadingMedia}
                  className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-[11px] font-semibold flex items-center gap-1 hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] disabled:opacity-50"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                  <span>رفع صور</span>
                </button>

                <input
                  ref={audioUploadInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
                  onChange={handleAudioFilesSelected}
                  className="hidden"
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleImageFilesSelected}
                  className="hidden"
                />
                <input
                  ref={imageUploadInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImageFilesSelected}
                  className="hidden"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => setEditorView("edit")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 ${
                    editorView === "edit"
                      ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                      : "text-[#475569] dark:text-[#94A3B8]"
                  }`}
                >
                  <PenLine className="w-3 h-3" />
                  <span>تحرير</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorView("split")}
                  className={`hidden sm:flex px-2.5 py-1 rounded-lg text-[11px] font-semibold items-center gap-1 ${
                    editorView === "split"
                      ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                      : "text-[#475569] dark:text-[#94A3B8]"
                  }`}
                >
                  <span>تقسيم</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorView("preview")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 ${
                    editorView === "preview"
                      ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                      : "text-[#475569] dark:text-[#94A3B8]"
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  <span>معاينة</span>
                </button>
              </div>
            </div>

            {/* معاينة التسجيل الصوتي قبل الإرفاق + حالة الرفع + المرفقات */}
            {pendingAudio && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] p-3">
                <span className="text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6]">
                  معاينة التسجيل ({formatDurationSeconds(pendingAudio.duration)}):
                </span>
                <audio
                  controls
                  src={pendingAudio.previewUrl}
                  className="h-9 flex-1 min-w-[180px]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleAttachRecordedAudio()}
                    disabled={isUploadingMedia}
                    className="px-3 py-1.5 rounded-lg bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1"
                  >
                    {isUploadingMedia && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>إرفاق بالملاحظة</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardPendingAudio}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] text-xs text-[#475569] dark:text-[#94A3B8]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {isUploadingMedia && (
              <div className="flex items-center gap-2 text-xs text-[#1E40AF] dark:text-[#3B82F6] font-medium">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري معالجة ورفع الوسائط بأمان...</span>
              </div>
            )}

            {mediaErrorMsg && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
                {mediaErrorMsg}
              </div>
            )}

            {noteAttachments.length > 0 && (
              <div className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] p-3 bg-[#F5F7FA] dark:bg-[#0B1120] space-y-2">
                <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  المرفقات والوسائط ({noteAttachments.length})
                </div>
                <NoteMediaAttachments
                  attachments={noteAttachments}
                  onRemove={(id) => void handleRemoveAttachment(id)}
                />
              </div>
            )}

            {/* مساحة المحرر والمعاينة */}
            <div
              className={`grid gap-4 ${
                editorView === "split" ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
              }`}
            >
              {(editorView === "edit" || editorView === "split") && (
                <textarea
                  rows={14}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="اكتب ملاحظاتك بصيغة Markdown مع دعم $x^2$ أو $$...$$ للمعادلات و ``` للبرمجة..."
                  className="w-full p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm font-mono leading-relaxed outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] resize-y"
                />
              )}

              {(editorView === "preview" || editorView === "split") && (
                <div className="min-h-[300px] max-h-[480px] overflow-y-auto p-4 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120]">
                  <MarkdownRenderer content={noteContent} />
                </div>
              )}
            </div>

            {shareToast && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                {shareToast}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={sharingNote}
                  onClick={() => void handleShareNoteToBatch()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-60"
                >
                  {sharingNote ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                  <span>نشر للدفعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateFlashcardsFromNote()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-3 py-2 text-xs font-semibold text-[#1E40AF] dark:text-[#3B82F6] hover:opacity-90"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>توليد بطاقات مراجعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleAskAssistantAboutNote()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] px-3 py-2 text-xs font-semibold text-[#1E40AF] dark:text-[#3B82F6] hover:opacity-90"
                >
                  <Bot className="w-4 h-4" />
                  <span>اسأل المساعد الذكي عن هذه الملاحظة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenNoteInGemini()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] px-3 py-2 text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#1E40AF] dark:hover:border-[#3B82F6]"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                  <span>فتح في تطبيق Gemini</span>
                </button>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  {noteSavedMsg ?? ""}
                </span>
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold transition-colors"
              >
                {selectedNoteId ? "حفظ التعديلات" : "إنشاء وحفظ الملاحظة"}
              </button>
            </div>
          </form>
        </div>
        </div>
      )}

      {/* نافذة إضافة / تعديل محاضرة */}
      {lectureModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          onClick={() => setLectureModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {editingLecture ? "تعديل المحاضرة" : "إضافة محاضرة للجدول"}
              </h2>
              <button
                type="button"
                onClick={() => setLectureModalOpen(false)}
                className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLecture} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">المادة</label>
                <select
                  required
                  value={lecCourseId}
                  onChange={(e) => setLecCourseId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  عنوان أو موضوع المحاضرة
                </label>
                <input
                  type="text"
                  required
                  value={lecTitle}
                  onChange={(e) => setLecTitle(e.target.value)}
                  placeholder="مثال: محاضرة خوارزميات البحث"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">اليوم</label>
                  <select
                    value={lecDay}
                    onChange={(e) => setLecDay(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none"
                  >
                    {ARABIC_DAYS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">النوع</label>
                  <select
                    value={lecType}
                    onChange={(e) => setLecType(e.target.value as LectureType)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none"
                  >
                    <option value="lecture">محاضرة</option>
                    <option value="section">سكشن</option>
                    <option value="lab">معمل</option>
                    <option value="online">أونلاين</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    وقت البداية
                  </label>
                  <input
                    type="time"
                    required
                    dir="ltr"
                    value={lecStart}
                    onChange={(e) => setLecStart(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    وقت النهاية
                  </label>
                  <input
                    type="time"
                    required
                    dir="ltr"
                    value={lecEnd}
                    onChange={(e) => setLecEnd(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  المكان / القاعة
                </label>
                <input
                  type="text"
                  value={lecLocation}
                  onChange={(e) => setLecLocation(e.target.value)}
                  placeholder="مثال: مدرج 3 أو رابط Zoom"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLectureModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#0F172A] dark:text-[#F8FAFC] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold"
                >
                  حفظ المحاضرة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>

    {/* نافذة معاينة الطباعة / تصدير PDF لملاحظات المادة */}
    {printPreviewData && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 bg-black/70 print:static print:p-0 print:bg-white print:block"
        onClick={() => setPrintPreviewData(null)}
      >
        <div
          className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white text-[#0F172A] flex flex-col overflow-hidden print:max-w-none print:max-h-none print:border-none print:shadow-none print:rounded-none"
          onClick={(e) => e.stopPropagation()}
        >
          {/* شريط أدوات المعاينة (مخفي عند الطباعة) */}
          <div className="no-print px-4 sm:px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F5F7FA] flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">
                معاينة الطباعة / PDF: {printPreviewData.course.name} ({printPreviewData.course.code})
              </h3>
              <p className="text-[11px] text-[#475569]">
                {printPreviewData.entries.length} ملاحظة • تاريخ التصدير: {printPreviewData.exportDateStr}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleTriggerWebPrint}
                className="px-3.5 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة / حفظ كـ PDF</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadOrShareCourseHtml()}
                className="px-3.5 py-2 rounded-xl border border-[#1E40AF]/30 bg-[#EFF6FF] hover:opacity-90 text-[#1E40AF] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>تنزيل / مشاركة ملف منسّق</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintPreviewData(null)}
                className="p-2 rounded-lg text-[#475569] hover:bg-[#E2E8F0]"
                aria-label="إغلاق المعاينة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* محتوى الورقة المنسقة للطباعة (RTL) */}
          <div
            dir="rtl"
            className="print-only-sheet flex-1 overflow-y-auto p-6 sm:p-8 bg-white text-[#0F172A] space-y-6"
          >
            <div className="border-b-2 border-[#1E40AF] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-[#1E40AF]">
                  UniFlow • ملخص ملاحظات المادة
                </span>
                <h1 className="text-xl sm:text-2xl font-extrabold mt-1">
                  {printPreviewData.course.name} ({printPreviewData.course.code})
                </h1>
                {printPreviewData.course.instructor && (
                  <p className="text-xs text-[#475569] mt-0.5">
                    المحاضر: {printPreviewData.course.instructor}
                  </p>
                )}
              </div>
              <div className="text-xs text-[#475569] sm:text-left space-y-0.5">
                <p>تاريخ التصدير: {printPreviewData.exportDateStr}</p>
                <p>عدد الملاحظات: {printPreviewData.entries.length}</p>
              </div>
            </div>

            <div className="space-y-5">
              {printPreviewData.entries.map(({ note, images }, idx) => (
                <article
                  key={note.id}
                  className="rounded-xl border border-[#E2E8F0] p-4 sm:p-5 space-y-3 break-inside-avoid"
                >
                  <div className="flex items-center justify-between text-[11px] text-[#475569]">
                    <span className="font-bold text-[#1E40AF]">
                      ملاحظة {idx + 1}
                    </span>
                    <span>
                      {new Date(note.updated_at || note.created_at).toLocaleDateString(
                        "ar-SA",
                        { dateStyle: "medium" }
                      )}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900">
                    {note.title}
                  </h2>
                  <div className="text-slate-800">
                    <MarkdownRenderer content={note.content} />
                  </div>
                  {images.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      {images.map((img, i) => (
                        <figure
                          key={`${note.id}-img-${i}`}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-2"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.src}
                            alt={img.name}
                            className="w-full max-h-64 object-contain rounded"
                          />
                          <figcaption className="text-[10px] text-slate-500 text-center mt-1">
                            {img.name}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
