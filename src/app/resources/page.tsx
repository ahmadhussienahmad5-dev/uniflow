"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderGit2,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { openExternalUrl, resolveApiEndpoint } from "@/lib/capacitor-native";

const MarkdownRenderer = dynamic(
  () => import("@/components/MarkdownRenderer").then((m) => m.MarkdownRenderer),
  {
    loading: () => (
      <div className="h-28 rounded-xl bg-zinc-200/60 dark:bg-zinc-800/50 animate-pulse" />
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
import type { QuizQuestion, Resource, ResourceCategory } from "@/types/uniflow";

export default function ResourcesPage() {
  const {
    courses,
    resources,
    userId,
    isAdmin,
    addResourceFile,
    addResourceLink,
    getResourcePreviewUrl,
    deleteResource,
    addNote,
  } = useUniFlow();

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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            مكتبة المراجع والملفات
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            تصفح المراجع الرسمية للمسؤول، وأضف ملفاتك أو روابط Google Drive الخاصة تحت أي مادة.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          disabled={courses.length === 0}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة مرجع / ملف</span>
        </button>
      </div>

      {/* البحث والفلاتر */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث في المراجع والملفات..."
            className="w-full ps-10 pe-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] text-xs outline-none focus:border-indigo-500"
          />
        </div>

        <select
          value={filterCourse}
          onChange={(e) => setFilterCourse(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] text-xs outline-none focus:border-indigo-500"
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
          className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] text-xs outline-none focus:border-indigo-500"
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
          className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] text-xs outline-none focus:border-indigo-500"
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
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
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
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 p-12 text-center space-y-2">
          <FolderOpen className="w-10 h-10 text-zinc-400 mx-auto" />
          <p className="text-sm font-semibold">لا توجد مراجع مطابقة</p>
          <p className="text-xs text-zinc-500">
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
                className={`rounded-2xl border bg-white dark:bg-[#18181B] p-4 flex flex-col justify-between gap-4 ${
                  res.is_official
                    ? "border-indigo-500/35"
                    : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="text-[11px] font-bold px-2 py-0.5 rounded-md"
                        style={{
                          backgroundColor: `${course?.color ?? "#6366F1"}20`,
                          color: course?.color ?? "#818CF8",
                        }}
                      >
                        {course?.code ?? "مادة"}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                        {RESOURCE_CATEGORY_LABELS[res.category]}
                      </span>
                      {res.is_official ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30">
                          <ShieldCheck className="w-3 h-3" />
                          <span>مرجع رسمي من المسؤول</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                          <UserCheck className="w-3 h-3" />
                          <span>مرجع شخصي</span>
                        </span>
                      )}
                    </div>

                    <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                      {isDrive ? (
                        <FolderGit2 className="w-4 h-4 text-emerald-400" />
                      ) : res.source_type === "link" ? (
                        <Link2 className="w-4 h-4 text-cyan-400" />
                      ) : isImg ? (
                        <ImageIcon className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <FileText className="w-4 h-4 text-indigo-400" />
                      )}
                    </div>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold leading-snug">{res.title}</h2>
                    <p
                      dir={
                        res.source_type === "link" || res.source_type === "gdrive"
                          ? "ltr"
                          : undefined
                      }
                      className={`text-xs text-zinc-500 dark:text-zinc-400 mt-1 truncate ${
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

                <div className="space-y-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  {res.source_type === "file" && isPdf && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={aiBusy !== null}
                        onClick={() => void handleRunAiAction(res, "summarize")}
                        className="px-2.5 py-2 rounded-xl border border-violet-500/35 bg-violet-500/10 hover:bg-violet-500/20 disabled:opacity-50 text-violet-600 dark:text-violet-300 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {aiBusy?.id === res.id && aiBusy.action === "summarize" ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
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
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDownload(res)}
                        className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold flex items-center gap-1.5 transition-colors"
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
                        className="p-2 rounded-xl text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">إضافة مرجع جديد</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setSourceTab("file")}
                className={`py-2 px-1 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 ${
                  sourceTab === "file"
                    ? "bg-white dark:bg-[#18181B] text-zinc-900 dark:text-white shadow-sm"
                    : "text-zinc-500"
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
                    ? "bg-white dark:bg-[#18181B] text-zinc-900 dark:text-white shadow-sm"
                    : "text-zinc-500"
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
                    ? "bg-white dark:bg-[#18181B] text-zinc-900 dark:text-white shadow-sm"
                    : "text-zinc-500"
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
                  <label className="block text-xs font-semibold mb-1.5">
                    المادة
                  </label>
                  <select
                    required
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} - {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    التصنيف
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as ResourceCategory)
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs outline-none"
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
                <label className="block text-xs font-semibold mb-1.5">
                  عنوان المرجع
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: ملخص الفصل الثالث - PDF"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              {sourceTab === "file" ? (
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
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
                    className="w-full text-xs file:me-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-indigo-600 file:text-white file:font-semibold file:cursor-pointer border border-zinc-200 dark:border-zinc-800 rounded-xl p-1.5 bg-zinc-50 dark:bg-zinc-900"
                  />
                </div>
              ) : sourceTab === "gdrive" ? (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold">
                    رابط ملف أو مجلد Google Drive
                  </label>
                  <input
                    type="url"
                    required
                    dir="ltr"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/... أو .../folders/..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500 text-left"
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
                  <p className="text-[11px] text-amber-600 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl p-2.5 leading-relaxed">
                    ملاحظة: تأكد من جعل مشاركة الرابط في Google Drive على{" "}
                    <strong>«أي شخص لديه الرابط (عارض)»</strong> حتى يظهر داخل العارض المدمج للجميع.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold mb-1.5">
                    رابط خارجي (YouTube / موقع المادة)
                  </label>
                  <input
                    type="url"
                    required
                    dir="ltr"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm outline-none focus:border-indigo-500 text-left"
                  />
                </div>
              )}

              {isAdmin && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/8 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isOfficialInput}
                    onChange={(e) => setIsOfficialInput(e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span className="font-semibold">
                    نشر كمرجع رسمي لجميع طلاب الدفعة (للقراءة والتحميل فقط)
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 bg-black/80 backdrop-blur-sm"
          onClick={() => setPreviewResource(null)}
        >
          <div
            className="w-full max-w-5xl h-[88vh] rounded-2xl border border-zinc-800 bg-[#18181B] text-white flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">
                  {previewResource.title}
                </h3>
                <p className="text-[11px] text-zinc-400 truncate">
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
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{parsedPreviewDrive ? "فتح / تحميل" : "تحميل"}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewResource(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-zinc-950 flex items-center justify-center overflow-auto">
              {loadingPreview ? (
                <p className="text-xs text-zinc-400">جارٍ تجهيز المعاينة...</p>
              ) : !previewUrl ? (
                <p className="text-xs text-zinc-400">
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
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm"
          onClick={() => setSummaryModal(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">
                    ملخص: {summaryModal.title}
                  </h3>
                  <p className="text-[11px] text-emerald-500">
                    تم حفظ الملخص تلقائياً في الملاحظات الذكية للمادة
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {summaryModal.noteId && (
                  <Link
                    href={`/lectures?note=${summaryModal.noteId}`}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                  >
                    فتح في الملاحظات
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setSummaryModal(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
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
    </div>
  );
}
