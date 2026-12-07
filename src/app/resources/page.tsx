"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderGit2,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { PullToRefresh } from "@/components/PullToRefresh";
import { openExternalUrl, resolveApiEndpoint } from "@/lib/capacitor-native";
import { saveFlashcardDraft } from "@/lib/flashcards";

const MarkdownRenderer = dynamic(
  () => import("@/components/MarkdownRenderer").then((m) => m.MarkdownRenderer),
  {
    loading: () => (
      <div className="h-28 rounded-xl bg-[#E2E8F0] dark:bg-[#1E293B] animate-pulse" />
    ),
  }
);

const QuizModal = dynamic(
  () => import("@/components/QuizModal").then((m) => m.QuizModal),
  { ssr: false }
);
import { loadAiSettings } from "@/lib/ai-config";
import { createClient } from "@/lib/supabase/client";
import { parseGoogleDriveUrl } from "@/lib/google-drive";
import { formatFileSize, RESOURCE_CATEGORY_LABELS } from "@/lib/utils";
import type {
  QuizQuestion,
  Resource,
  ResourceCategory,
  SharedSummary,
} from "@/types/uniflow";

export default function ResourcesPage() {
  const router = useRouter();
  const {
    courses,
    resources,
    sharedSummaries,
    userId,
    isAdmin,
    addResourceFile,
    addResourceLink,
    getResourcePreviewUrl,
    deleteResource,
    addNote,
    refreshAll,
    refreshSharedSummaries,
  } = useUniFlow();

  const [activeSection, setActiveSection] = useState<"resources" | "summaries">(
    "resources"
  );
  const [summarySearch, setSummarySearch] = useState("");
  const [summaryCourseFilter, setSummaryCourseFilter] = useState("all");
  const [activeSummaryModal, setActiveSummaryModal] =
    useState<SharedSummary | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "summaries") {
      setActiveSection("summaries");
    }
    const summaryId = params.get("summaryId");
    if (summaryId && sharedSummaries.length > 0) {
      const target = sharedSummaries.find(
        (s) => s.id === summaryId && s.status === "approved"
      );
      if (target) {
        setActiveSection("summaries");
        setActiveSummaryModal(target);
      }
    }
  }, [sharedSummaries]);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterCourse, setFilterCourse] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterScope, setFilterScope] = useState<"all" | "official" | "personal">("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [sourceTab, setSourceTab] = useState<"file" | "gdrive" | "link">("file");
  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ResourceCategory>("summary");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [isOfficialInput, setIsOfficialInput] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // عارض PDF والصور وGoogle Drive المدمج
  const [previewResource, setPreviewResource] = useState<Resource | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // المساعد الذكي للمراجع
  const [aiBusy, setAiBusy] = useState<{
    id: string;
    action: "summarize" | "quiz";
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [summaryModal, setSummaryModal] = useState<{
    title: string;
    content: string;
    noteId?: string;
  } | null>(null);
  const [quizModal, setQuizModal] = useState<{
    title: string;
    questions: QuizQuestion[];
  } | null>(null);

  const courseMap = useMemo(() => {
    const map = new Map<string, (typeof courses)[number]>();
    courses.forEach((c) => map.set(c.id, c));
    return map;
  }, [courses]);

  const parsedInputDrive = useMemo(
    () =>
      sourceTab === "gdrive" && externalUrl.trim()
        ? parseGoogleDriveUrl(externalUrl)
        : null,
    [externalUrl, sourceTab]
  );

  const parsedPreviewDrive = useMemo(
    () =>
      previewResource &&
      (previewResource.source_type === "gdrive" ||
        (previewResource.external_url ?? "").includes("drive.google.com") ||
        (previewResource.external_url ?? "").includes("docs.google.com")) &&
      previewUrl
        ? parseGoogleDriveUrl(previewUrl)
        : null,
    [previewResource, previewUrl]
  );

  const filteredResources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return resources.filter((r) => {
      if (filterCourse !== "all" && r.course_id !== filterCourse) return false;
      if (filterCategory !== "all" && r.category !== filterCategory) return false;
      if (filterScope === "official" && !r.is_official) return false;
      if (filterScope === "personal" && r.is_official) return false;
      if (q) {
        const course = courseMap.get(r.course_id);
        const matchTitle = r.title.toLowerCase().includes(q);
        const matchFile = (r.file_name ?? "").toLowerCase().includes(q);
        const matchCourse = (course?.name ?? "").toLowerCase().includes(q);
        if (!matchTitle && !matchFile && !matchCourse) return false;
      }
      return true;
    });
  }, [courseMap, filterCategory, filterCourse, filterScope, resources, searchQuery]);

  const approvedSummaries = useMemo(
    () => sharedSummaries.filter((s) => s.status === "approved"),
    [sharedSummaries]
  );

  const myPendingSummaries = useMemo(
    () =>
      sharedSummaries.filter(
        (s) => s.status === "pending" && s.user_id === userId
      ),
    [sharedSummaries, userId]
  );

  const summaryCourseOptions = useMemo(() => {
    const names = new Set<string>();
    for (const c of courses) {
      names.add(c.code ? `${c.code} - ${c.name}` : c.name);
    }
    for (const s of approvedSummaries) {
      if (s.course_name) names.add(s.course_name);
    }
    return Array.from(names);
  }, [approvedSummaries, courses]);

  const filteredSummaries = useMemo(() => {
    const q = summarySearch.trim().toLowerCase();
    return approvedSummaries.filter((s) => {
      if (
        summaryCourseFilter !== "all" &&
        s.course_name !== summaryCourseFilter
      ) {
        return false;
      }
      if (q) {
        const matchTitle = s.title.toLowerCase().includes(q);
        const matchContent = s.content.toLowerCase().includes(q);
        const matchAuthor = s.author_name.toLowerCase().includes(q);
        const matchCourse = s.course_name.toLowerCase().includes(q);
        if (!matchTitle && !matchContent && !matchAuthor && !matchCourse) {
          return false;
        }
      }
      return true;
    });
  }, [approvedSummaries, summaryCourseFilter, summarySearch]);

  const handleGenerateFlashcardsFromSummary = (summary: SharedSummary) => {
    saveFlashcardDraft({
      title: summary.title,
      courseName: summary.course_name,
      text: summary.content,
      autoGenerate: true,
    });
    router.push("/flashcards?from=draft");
  };

  const openAddModal = () => {
    setCourseId(courses[0]?.id ?? "");
    setTitle("");
    setCategory("summary");
    setSelectedFile(null);
    setExternalUrl("");
    setIsOfficialInput(isAdmin);
    setUploadError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId || !title.trim()) return;
    setUploadError(null);
    setUploading(true);
    try {
      const officialFlag = isAdmin && isOfficialInput;
      if (sourceTab === "file") {
        if (!selectedFile) {
          setUploadError("يرجى اختيار ملف للرفع.");
          return;
        }
        await addResourceFile({
          course_id: courseId,
          title: title.trim(),
          category,
          file: selectedFile,
          is_official: officialFlag,
        });
      } else {
        if (!externalUrl.trim()) {
          setUploadError("يرجى إدخال الرابط.");
          return;
        }
        await addResourceLink({
          course_id: courseId,
          title: title.trim(),
          category,
          external_url: externalUrl.trim(),
          source_type: sourceTab === "gdrive" ? "gdrive" : "link",
          is_official: officialFlag,
        });
      }
      setModalOpen(false);
    } catch {
      setUploadError("تعذر حفظ المرجع. تأكد من الصلاحيات وحجم الملف.");
    } finally {
      setUploading(false);
    }
  };

  const isPdfResource = (r: Resource) =>
    r.mime_type === "application/pdf" ||
    (r.file_name ?? "").toLowerCase().endsWith(".pdf");

  const isImageResource = (r: Resource) =>
    (r.mime_type ?? "").startsWith("image/") ||
    /\.(png|jpg|jpeg|webp|gif)$/i.test(r.file_name ?? "");

  const isDriveResource = (r: Resource) =>
    r.source_type === "gdrive" ||
    (r.external_url ?? "").includes("drive.google.com") ||
    (r.external_url ?? "").includes("docs.google.com");

  const canDeleteResource = (r: Resource) => {
    if (isAdmin) return true;
    return !r.is_official && r.user_id === userId;
  };

  const handleOpenPreview = async (resource: Resource) => {
    setPreviewResource(resource);
    setLoadingPreview(true);
    setPreviewUrl(null);
    try {
      const url = await getResourcePreviewUrl(resource);
      setPreviewUrl(url);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDownload = async (resource: Resource) => {
    const url = await getResourcePreviewUrl(resource);
    if (!url) return;
    if (resource.source_type === "link" || resource.source_type === "gdrive") {
      const parsed = parseGoogleDriveUrl(url);
      await openExternalUrl(parsed.downloadUrl || url);
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = resource.file_name || resource.title;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.click();
  };

  const handleRunAiAction = async (
    resource: Resource,
    action: "summarize" | "quiz"
  ) => {
    setAiError(null);
    const ai = loadAiSettings();
    if (ai.provider !== "gemini" && !ai.apiKey) {
      setAiError(
        "لم يتم ضبط مفتاح API لهذا المزوّد بعد. انتقل إلى صفحة الإعدادات لإدخال المفتاح أو اختر Gemini."
      );
      return;
    }

    setAiBusy({ id: resource.id, action });
    try {
      const url = await getResourcePreviewUrl(resource);
      if (!url) {
        setAiError(
          "تعذر الوصول إلى ملف PDF. في حال كنت في وضع المعاينة وأعدت تحميل الصفحة، يرجى إعادة رفع الملف."
        );
        return;
      }

      const course = courseMap.get(resource.course_id);
      const formData = new FormData();
      formData.append("action", action);
      formData.append("provider", ai.provider);
      formData.append("apiKey", ai.apiKey);
      formData.append("model", ai.model);
      formData.append("title", resource.title);
      formData.append("courseName", course?.name ?? "");

      if (url.startsWith("blob:")) {
        const blobRes = await fetch(url);
        const blob = await blobRes.blob();
        const file = new File([blob], resource.file_name || "document.pdf", {
          type: "application/pdf",
        });
        formData.append("file", file);
      } else {
        formData.append("pdfUrl", url);
      }

      const supabaseClient = createClient();
      const sessionData = supabaseClient
        ? await supabaseClient.auth.getSession()
        : null;
      const accessToken = sessionData?.data.session?.access_token;

      const headers: Record<string, string> = {};
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      if (ai.apiKey?.trim()) {
        headers["x-gemini-api-key"] = ai.apiKey.trim();
      }

      const res = await fetch(resolveApiEndpoint("/api/resources/ai"), {
        method: "POST",
        headers: Object.keys(headers).length > 0 ? headers : undefined,
        body: formData,
      });

      const payload = (await res.json()) as {
        error?: string;
        summary?: string;
        questions?: QuizQuestion[];
      };

      if (!res.ok) {
        setAiError(payload.error || "تعذرت معالجة المرجع بالذكاء الاصطناعي.");
        return;
      }

      if (action === "summarize" && payload.summary) {
        const createdNote = await addNote({
          course_id: resource.course_id,
          lecture_id: null,
          title: `ملخص: ${resource.title}`,
          content: payload.summary,
        });
        setSummaryModal({
          title: resource.title,
          content: payload.summary,
          noteId: createdNote?.id,
        });
      } else if (action === "quiz" && payload.questions) {
        setQuizModal({
          title: resource.title,
          questions: payload.questions,
        });
      }
    } catch {
      setAiError("حدث خطأ أثناء الاتصال بالخادم. تحقق من اتصالك ومفتاح API.");
    } finally {
      setAiBusy(null);
    }
  };

  return (
    <PullToRefresh
      onRefresh={async () => {
        await Promise.all([refreshAll(), refreshSharedSummaries()]);
      }}
    >
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            مكتبة المراجع وبنك ملخصات الدفعة
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            تصفح المراجع الرسمية، ملفات Google Drive، وملخصات الدفعة المعتمدة من المشرفين.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center p-1 rounded-xl border glass-card">
            <button
              type="button"
              onClick={() => setActiveSection("resources")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                activeSection === "resources"
                  ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                  : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>المراجع والملفات</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("summaries")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                activeSection === "summaries"
                  ? "bg-[#1E40AF] dark:bg-[#3B82F6] text-white"
                  : "text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>بنك ملخصات الدفعة ({approvedSummaries.length})</span>
            </button>
          </div>

          {activeSection === "resources" && (
            <button
              type="button"
              onClick={openAddModal}
              disabled={courses.length === 0}
              className="px-4 py-2.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مرجع / ملف</span>
            </button>
          )}
        </div>
      </div>

      {activeSection === "summaries" ? (
        <div className="space-y-5">
          {/* فلاتر بنك ملخصات الدفعة */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={summarySearch}
                onChange={(e) => setSummarySearch(e.target.value)}
                placeholder="ابحث بالعنوان، المحتوى، المادة، أو اسم الطالب..."
                className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border glass-card text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
              />
            </div>

            <select
              value={summaryCourseFilter}
              onChange={(e) => setSummaryCourseFilter(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl border glass-card text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            >
              <option value="all">جميع المواد ({approvedSummaries.length})</option>
              {summaryCourseOptions.map((cName) => (
                <option key={cName} value={cName}>
                  {cName}
                </option>
              ))}
            </select>
          </div>

          {myPendingSummaries.length > 0 && (
            <div className="rounded-2xl border border-[#D97706]/30 dark:border-[#F59E0B]/30 bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] px-4 py-3 text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                لديك {myPendingSummaries.length} ملخص بانتظار موافقة المشرف، وسيظهر للجميع فور اعتماده.
              </span>
            </div>
          )}

          {filteredSummaries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E2E8F0] dark:border-[#1E293B] p-12 text-center space-y-2">
              <FileText className="w-10 h-10 text-[#475569] dark:text-[#94A3B8] mx-auto" />
              <p className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">لا توجد ملخصات معتمدة مطابقة</p>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                يمكنك مشاركة أي ملاحظة من صفحة «المحاضرات والملاحظات» عبر زر «نشر للدفعة».
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSummaries.map((summary) => (
                <div
                  key={summary.id}
                  className="rounded-2xl border glass-card p-4 flex flex-col justify-between gap-4 hover:border-[#1E40AF]/40 dark:hover:border-[#3B82F6]/40 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                        <BookOpen className="w-3 h-3" />
                        {summary.course_name || "مادة عامة"}
                      </span>
                      <span className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                        {new Date(summary.created_at).toLocaleDateString("ar-SA", {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    </div>

                    {summary.image_url && (
                      <div className="rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] h-32 bg-[#F5F7FA] dark:bg-[#0B1120]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={summary.image_url}
                          alt={summary.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div>
                      <h2 className="text-sm font-bold leading-snug text-[#0F172A] dark:text-[#F8FAFC]">
                        {summary.title}
                      </h2>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 line-clamp-3 leading-relaxed">
                        {summary.content.replace(/[#*`$]/g, "")}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                      <User className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
                      <span>إعداد: {summary.author_name || "طالب في الدفعة"}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                    <button
                      type="button"
                      onClick={() => setActiveSummaryModal(summary)}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>فتح الملخص</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGenerateFlashcardsFromSummary(summary)}
                      className="px-3 py-2 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 text-[#1E40AF] dark:text-[#3B82F6] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-opacity"
                      title="توليد بطاقات مراجعة من هذا الملخص"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>بطاقات مراجعة</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>

      {/* البحث والفلاتر */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] absolute start-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث في المراجع والملفات..."
            className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          />
        </div>

        <select
          value={filterCourse}
          onChange={(e) => setFilterCourse(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
        >
          <option value="all">جميع المواد الدراسية</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} - {c.name}
            </option>
          ))}
        </select>

        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
        >
          <option value="all">جميع التصنيفات</option>
          <option value="summary">ملخص</option>
          <option value="slides">سلايدات</option>
          <option value="book">كتاب</option>
          <option value="past_exam">امتحان سابق</option>
          <option value="other">أخرى</option>
        </select>

        <select
          value={filterScope}
          onChange={(e) =>
            setFilterScope(e.target.value as "all" | "official" | "personal")
          }
          className="px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
        >
          <option value="all">الرسمية والشخصية</option>
          <option value="official">المراجع الرسمية فقط</option>
          <option value="personal">مراجعي الشخصية فقط</option>
        </select>
      </div>

      {aiError && (
        <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-red-600 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{aiError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/settings"
              className="px-3 py-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold"
            >
              إعدادات الذكاء الاصطناعي
            </Link>
            <button
              type="button"
              onClick={() => setAiError(null)}
              className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* شبكة المراجع */}
      {filteredResources.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E8F0] dark:border-[#1E293B] p-12 text-center space-y-2">
          <FolderOpen className="w-10 h-10 text-[#475569] dark:text-[#94A3B8] mx-auto" />
          <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">لا توجد مراجع مطابقة</p>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            ارفع ملفات PDF أو أضف روابط Google Drive لربطها بموادك الدراسية.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredResources.map((res) => {
            const course = courseMap.get(res.course_id);
            const isPdf = isPdfResource(res);
            const isImg = isImageResource(res);
            const isDrive = isDriveResource(res);

            return (
              <div
                key={res.id}
                className={`rounded-2xl border bg-white dark:bg-[#131C31] p-4 flex flex-col justify-between gap-4 ${
                  res.is_official
                    ? "border-[#1E40AF]/40 dark:border-[#3B82F6]/40"
                    : "border-[#E2E8F0] dark:border-[#1E293B]"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                        style={{
                          backgroundColor: `${course?.color ?? "#1E40AF"}20`,
                          color: course?.color ?? "#3B82F6",
                        }}
                      >
                        {course?.code ?? "مادة"}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] text-[#475569] dark:text-[#94A3B8]">
                        {RESOURCE_CATEGORY_LABELS[res.category]}
                      </span>
                      {res.is_official ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] border border-[#1E40AF]/25 dark:border-[#3B82F6]/30">
                          <ShieldCheck className="w-3 h-3" />
                          <span>مرجع رسمي من المسؤول</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#F5F7FA] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]">
                          <UserCheck className="w-3 h-3" />
                          <span>مرجع شخصي</span>
                        </span>
                      )}
                    </div>

                    <div className="w-8 h-8 rounded-lg bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-center shrink-0">
                      {isDrive ? (
                        <FolderGit2 className="w-4 h-4 text-emerald-500" />
                      ) : res.source_type === "link" ? (
                        <Link2 className="w-4 h-4 text-sky-500" />
                      ) : isImg ? (
                        <ImageIcon className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#1E40AF] dark:text-[#3B82F6]" />
                      )}
                    </div>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold leading-snug text-[#0F172A] dark:text-[#F8FAFC]">{res.title}</h2>
                    <p
                      dir={
                        res.source_type === "link" || res.source_type === "gdrive"
                          ? "ltr"
                          : undefined
                      }
                      className={`text-xs text-[#475569] dark:text-[#94A3B8] mt-1 truncate ${
                        res.source_type === "link" || res.source_type === "gdrive"
                          ? "text-right"
                          : ""
                      }`}
                    >
                      {res.source_type === "link" || res.source_type === "gdrive"
                        ? res.external_url
                        : `${res.file_name ?? "ملف"} • ${formatFileSize(
                            res.file_size
                          )}`}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                  {res.source_type === "file" && isPdf && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={aiBusy !== null}
                        onClick={() => void handleRunAiAction(res, "summarize")}
                        className="px-2.5 py-2 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] hover:opacity-90 disabled:opacity-50 text-[#1E40AF] dark:text-[#3B82F6] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-opacity"
                      >
                        {aiBusy?.id === res.id && aiBusy.action === "summarize" ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileText className="w-3.5 h-3.5" />
                        )}
                        <span>لخّص المرجع</span>
                      </button>

                      <button
                        type="button"
                        disabled={aiBusy !== null}
                        onClick={() => void handleRunAiAction(res, "quiz")}
                        className="px-2.5 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-50 text-emerald-600 dark:text-emerald-300 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {aiBusy?.id === res.id && aiBusy.action === "quiz" ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <BrainCircuit className="w-3.5 h-3.5" />
                        )}
                        <span>ولّد اختباراً تدريبياً</span>
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(isPdf || isImg || isDrive) && (
                        <button
                          type="button"
                          onClick={() => void handleOpenPreview(res)}
                          className="px-3 py-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDownload(res)}
                        className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        {res.source_type === "link" || res.source_type === "gdrive" ? (
                          <>
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>فتح / تحميل</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" />
                            <span>تحميل</span>
                          </>
                        )}
                      </button>
                    </div>

                    {canDeleteResource(res) && (
                      <button
                        type="button"
                        onClick={() => void deleteResource(res)}
                        className="p-2 rounded-xl text-[#475569] dark:text-[#94A3B8] hover:text-red-500 hover:bg-red-500/10 transition-colors"
                        aria-label="حذف المرجع"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* نافذة إضافة مرجع */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">إضافة مرجع جديد</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F5F7FA] dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]">
              <button
                type="button"
                onClick={() => setSourceTab("file")}
                className={`py-2 px-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 ${
                  sourceTab === "file"
                    ? "bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] border border-[#E2E8F0] dark:border-[#1E293B]"
                    : "text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>رفع ملف</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceTab("gdrive")}
                className={`py-2 px-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 ${
                  sourceTab === "gdrive"
                    ? "bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] border border-[#E2E8F0] dark:border-[#1E293B]"
                    : "text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                <FolderGit2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                <span className="truncate">Google Drive (ملف أو مجلد)</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceTab("link")}
                className={`py-2 px-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 ${
                  sourceTab === "link"
                    ? "bg-white dark:bg-[#131C31] text-[#1E40AF] dark:text-[#3B82F6] border border-[#E2E8F0] dark:border-[#1E293B]"
                    : "text-[#475569] dark:text-[#94A3B8]"
                }`}
              >
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>رابط خارجي</span>
              </button>
            </div>

            {uploadError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-500">
                {uploadError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    المادة
                  </label>
                  <select
                    required
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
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
                    التصنيف
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as ResourceCategory)
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-xs outline-none"
                  >
                    <option value="summary">ملخص</option>
                    <option value="slides">سلايدات</option>
                    <option value="book">كتاب</option>
                    <option value="past_exam">امتحان سابق</option>
                    <option value="other">أخرى</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  عنوان المرجع
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: ملخص الفصل الثالث - PDF"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
                />
              </div>

              {sourceTab === "file" ? (
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    الملف (PDF, DOCX, PPTX, صور)
                  </label>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setSelectedFile(file);
                      if (file && !title.trim()) {
                        setTitle(file.name.replace(/\.[^/.]+$/, ""));
                      }
                    }}
                    className="w-full text-xs file:me-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-[#1E40AF] dark:file:bg-[#3B82F6] file:text-white file:font-semibold file:cursor-pointer border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-1.5 bg-[#F5F7FA] dark:bg-[#0B1120]"
                  />
                </div>
              ) : sourceTab === "gdrive" ? (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    رابط ملف أو مجلد Google Drive
                  </label>
                  <input
                    type="url"
                    required
                    dir="ltr"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/... أو .../folders/..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left"
                  />
                  {parsedInputDrive?.id && (
                    <p className="text-[11px] font-semibold text-emerald-500">
                      تم استخراج المعرف بنجاح (
                      {parsedInputDrive.kind === "folder"
                        ? "مجلد Drive"
                        : parsedInputDrive.kind === "slides"
                          ? "Google Slides"
                          : parsedInputDrive.kind === "docs"
                            ? "Google Docs"
                            : "ملف Drive"}
                      ) للعرض المدمج.
                    </p>
                  )}
                  <p className="text-[11px] text-[#92400E] dark:text-[#F59E0B] bg-[#FEF3C7] dark:bg-[rgba(245,158,11,0.15)] border border-[#D97706]/30 dark:border-[#F59E0B]/30 rounded-xl p-2.5 leading-relaxed">
                    ملاحظة: تأكد من جعل مشاركة الرابط في Google Drive على{" "}
                    <strong>«أي شخص لديه الرابط (عارض)»</strong> حتى يظهر داخل العارض المدمج للجميع.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                    رابط خارجي (YouTube / موقع المادة)
                  </label>
                  <input
                    type="url"
                    required
                    dir="ltr"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F8FAFC] text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6] text-left"
                  />
                </div>
              )}

              {isAdmin && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl border border-[#1E40AF]/30 dark:border-[#3B82F6]/30 bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isOfficialInput}
                    onChange={(e) => setIsOfficialInput(e.target.checked)}
                    className="rounded accent-[#1E40AF] dark:accent-[#3B82F6]"
                  />
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    نشر كمرجع رسمي لجميع طلاب الدفعة (للقراءة والتحميل فقط)
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] text-[#0F172A] dark:text-[#F8FAFC] text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold"
                >
                  {uploading ? "جارٍ الحفظ..." : "حفظ المرجع"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* عارض PDF والصور وGoogle Drive المدمج */}
      {previewResource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 bg-black/70"
          onClick={() => setPreviewResource(null)}
        >
          <div
            className="w-full max-w-5xl h-[88vh] rounded-2xl border border-[#1E293B] bg-[#131C31] text-[#F8FAFC] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#1E293B] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">
                  {previewResource.title}
                </h3>
                <p className="text-[11px] text-[#94A3B8] truncate">
                  {previewResource.file_name ??
                    (isDriveResource(previewResource)
                      ? "عارض Google Drive المدمج"
                      : "معاينة داخلية")}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {previewUrl && (
                  <a
                    href={parsedPreviewDrive?.downloadUrl || parsedPreviewDrive?.openUrl || previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={previewResource.file_name || undefined}
                    className="px-3 py-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{parsedPreviewDrive ? "فتح / تحميل" : "تحميل"}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewResource(null)}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293B]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-[#0B1120] flex items-center justify-center overflow-auto">
              {loadingPreview ? (
                <p className="text-xs text-[#94A3B8]">جارٍ تجهيز المعاينة...</p>
              ) : !previewUrl ? (
                <p className="text-xs text-[#94A3B8]">
                  تعذر تحميل رابط المعاينة. جرّب إعادة رفع الملف.
                </p>
              ) : isImageResource(previewResource) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={previewResource.title}
                  className="max-w-full max-h-full object-contain p-4"
                />
              ) : parsedPreviewDrive?.embedUrl ? (
                <iframe
                  src={parsedPreviewDrive.embedUrl}
                  title={previewResource.title}
                  className="w-full h-full border-0 bg-white"
                />
              ) : (
                <iframe
                  src={previewUrl}
                  title={previewResource.title}
                  className="w-full h-full border-0"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* نافذة عرض الملخص المحفوظ */}
      {summaryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70"
          onClick={() => setSummaryModal(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate text-[#0F172A] dark:text-[#F8FAFC]">
                    ملخص: {summaryModal.title}
                  </h3>
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    تم حفظ الملخص تلقائياً في الملاحظات الذكية للمادة
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {summaryModal.noteId && (
                  <Link
                    href={`/lectures?note=${summaryModal.noteId}`}
                    className="px-3 py-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold"
                  >
                    فتح في الملاحظات
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setSummaryModal(null)}
                  className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              <MarkdownRenderer content={summaryModal.content} />
            </div>
          </div>
        </div>
      )}

      {/* نافذة الاختبار التدريبي التفاعلي */}
      {quizModal && (
        <QuizModal
          title={quizModal.title}
          questions={quizModal.questions}
          onClose={() => setQuizModal(null)}
        />
      )}
        </>
      )}

      {/* نافذة عرض ملخص الدفعة الكامل */}
      {activeSummaryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70"
          onClick={() => setActiveSummaryModal(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                    {activeSummaryModal.course_name || "مادة عامة"}
                  </span>
                  <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    إعداد: {activeSummaryModal.author_name || "طالب"}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold truncate text-[#0F172A] dark:text-[#F8FAFC]">
                  {activeSummaryModal.title}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeSummaryModal;
                    setActiveSummaryModal(null);
                    handleGenerateFlashcardsFromSummary(target);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>توليد بطاقات مراجعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSummaryModal(null)}
                  className="p-1.5 rounded-lg text-[#475569] dark:text-[#94A3B8] hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
              {activeSummaryModal.image_url && (
                <div className="rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeSummaryModal.image_url}
                    alt={activeSummaryModal.title}
                    className="w-full max-h-80 object-contain"
                  />
                </div>
              )}
              <MarkdownRenderer content={activeSummaryModal.content} />
            </div>
          </div>
        </div>
      )}
    </div>
    </PullToRefresh>
  );
}
