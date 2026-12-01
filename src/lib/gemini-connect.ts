import type { Course, Lecture, Note } from "@/types/uniflow";

export const GOOGLE_AI_STUDIO_KEY_URL = "https://aistudio.google.com/apikey";
export const GEMINI_WEB_APP_URL = "https://gemini.google.com/app";

export function buildNoteGeminiPrompt(params: {
  note?: Pick<Note, "title" | "content"> | null;
  lecture?: Pick<Lecture, "title" | "location" | "start_time" | "end_time"> | null;
  course?: Pick<Course, "name" | "code" | "instructor"> | null;
  customPrompt?: string;
}): string {
  const parts: string[] = [
    "مرحباً Gemini! أدرس مادة جامعية في تخصص تقنية المعلومات وأريد مساعدتك باللغة العربية:",
  ];

  if (params.course) {
    parts.push(
      `• المادة: ${params.course.name} (${params.course.code})${
        params.course.instructor ? ` — المحاضر: ${params.course.instructor}` : ""
      }`
    );
  }
  if (params.lecture) {
    parts.push(
      `• المحاضرة: ${params.lecture.title}${
        params.lecture.location ? ` (${params.lecture.location})` : ""
      }`
    );
  }
  if (params.note) {
    parts.push(`• عنوان الملاحظة: ${params.note.title}`);
    if (params.note.content.trim()) {
      parts.push(`\nنص الملاحظة:\n${params.note.content.trim()}`);
    }
  }
  if (params.customPrompt?.trim()) {
    parts.push(`\nطلبي:\n${params.customPrompt.trim()}`);
  } else {
    parts.push(
      "\nالمطلوب:\n1. تلخيص الأفكار والمفاهيم الأساسية بنقاط منظمة.\n2. شرح النقاط الغامضة بمثال عملي.\n3. كتابة 3 أسئلة مراجعة سريعة مع حلولها."
    );
  }

  return parts.join("\n");
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export async function openInGeminiWithPrompt(text: string): Promise<boolean> {
  const copied = await copyTextToClipboard(text);
  if (typeof window !== "undefined") {
    window.open(GEMINI_WEB_APP_URL, "_blank", "noopener,noreferrer");
  }
  return copied;
}
