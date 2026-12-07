"use client";

import React, { useState } from "react";
import {
  BellRing,
  BookOpen,
  CalendarClock,
  CheckCheck,
  Loader2,
  Megaphone,
  PenLine,
  Send,
  Trash2,
  User,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import { loadAiSettings } from "@/lib/ai-config";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { createClient } from "@/lib/supabase/client";
import type {
  ScheduleGroup,
  StudentNotificationType,
} from "@/types/uniflow";

const TYPE_LABELS: Record<StudentNotificationType, string> = {
  assignment: "تكليف",
  announcement: "إعلان",
  exam: "اختبار",
  lecture: "محاضرة",
};

const TYPE_BADGE_STYLES: Record<StudentNotificationType, string> = {
  assignment: "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A] dark:bg-[rgba(245,158,11,0.15)] dark:text-[#F59E0B] dark:border-[#F59E0B]/30",
  announcement: "bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] dark:bg-[rgba(59,130,246,0.14)] dark:text-[#3B82F6] dark:border-[#3B82F6]/30",
  exam: "bg-rose-500/15 text-rose-500 border-rose-500/30",
  lecture: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
};

export function AdminAiBroadcasterCard({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const {
    courses,
    aiSettings,
    studentNotifications,
    sendStudentNotification,
    deleteStudentNotification,
    addAnnouncement,
    addAssignment,
  } = useUniFlow();

  const [rawInput, setRawInput] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState<StudentNotificationType>("announcement");
  const [targetGroup, setTargetGroup] = useState<ScheduleGroup>("all");
  const [courseName, setCourseName] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [alsoAddToSharedBoard, setAlsoAddToSharedBoard] = useState(true);

  const hasDraft = Boolean(title.trim() || body.trim());

  const handleDraftWithAi = async () => {
    if (!rawInput.trim()) {
      setErrorMsg("اكتب رسالة مختصرة أولاً ليقوم الذكاء الاصطناعي بصياغتها.");
      return;
    }

    setDrafting(true);
    setErrorMsg(null);
    try {
      const localAi = loadAiSettings();
      const apiKey = aiSettings.apiKey?.trim() || localAi.apiKey?.trim() || "";
      const model = aiSettings.model || localAi.model;

      const supabaseClient = createClient();
      const sessionData = supabaseClient
        ? await supabaseClient.auth.getSession()
        : null;
      const accessToken = sessionData?.data.session?.access_token;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (apiKey) {
        headers["x-gemini-api-key"] = apiKey;
      }
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const res = await fetch(resolveApiEndpoint("/api/admin/ai-broadcast"), {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: rawInput.trim(),
          model,
          apiKey,
          courses: courses.map((c) => ({
            name: c.name,
            code: c.code,
            instructor: c.instructor,
          })),
        }),
      });

      const data = (await res.json()) as {
        draft?: {
          title: string;
          body: string;
          type: StudentNotificationType;
          target_group: ScheduleGroup;
          course_name: string;
          doctor_name: string;
          due_date: string;
        };
        error?: string;
      };

      if (!res.ok || !data.draft) {
        throw new Error(data.error || "تعذّرت صياغة الإشعار بالذكاء الاصطناعي.");
      }

      setTitle(data.draft.title);
      setBody(data.draft.body);
      setType(data.draft.type);
      setTargetGroup(data.draft.target_group);
      setCourseName(data.draft.course_name);
      setDoctorName(data.draft.doctor_name);
      setDueDate(data.draft.due_date);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "حدث خطأ أثناء الاتصال بالمذيع الذكي."
      );
    } finally {
      setDrafting(false);
    }
  };

  const findMatchedCourseId = (name: string): string | null => {
    const clean = name.trim().toLowerCase();
    if (!clean) return null;
    const match = courses.find(
      (c) =>
        c.name.trim().toLowerCase() === clean ||
        c.name.trim().toLowerCase().includes(clean) ||
        clean.includes(c.name.trim().toLowerCase()) ||
        c.code.trim().toLowerCase() === clean
    );
    return match?.id ?? null;
  };

  const handleSendToStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setErrorMsg("يرجى إدخال عنوان ونص الإشعار قبل الإرسال.");
      return;
    }

    setSending(true);
    setErrorMsg(null);
    try {
      const created = await sendStudentNotification({
        title: title.trim(),
        body: body.trim(),
        type,
        target_group: targetGroup,
        course_name: courseName.trim(),
        doctor_name: doctorName.trim(),
        due_date: dueDate.trim(),
      });

      if (alsoAddToSharedBoard) {
        const matchedCourseId = findMatchedCourseId(courseName);
        await addAnnouncement({
          title: title.trim(),
          content: [
            body.trim(),
            doctorName.trim() ? `المحاضر: ${doctorName.trim()}` : "",
            dueDate.trim() ? `الموعد: ${dueDate.trim()}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
          priority:
            type === "exam" || type === "assignment" ? "important" : "normal",
          target_group: targetGroup,
          course_id: matchedCourseId,
          is_pinned: type === "exam",
          expires_at: null,
        });

        if (type === "assignment" && (matchedCourseId || courses[0]?.id)) {
          const parsedDue = dueDate.trim() ? new Date(dueDate.trim()) : null;
          const validDueIso =
            parsedDue && !Number.isNaN(parsedDue.getTime())
              ? parsedDue.toISOString()
              : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

          await addAssignment({
            course_id: matchedCourseId || courses[0].id,
            title: title.trim(),
            description: `${body.trim()}${
              doctorName.trim() ? `\nالمحاضر: ${doctorName.trim()}` : ""
            }`,
            due_date: validDueIso,
            status: "pending",
            priority: "medium",
          });
        }
      }

      setRawInput("");
      setTitle("");
      setBody("");
      setType("announcement");
      setTargetGroup("all");
      setCourseName("");
      setDoctorName("");
      setDueDate("");

      onNotice(
        created
          ? "تم إرسال الإشعار للطلاب بنجاح وسيصلهم فورياً عبر Realtime."
          : "تم حفظ الإشعار."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذّر إرسال الإشعار للطلاب."
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6] flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
              <span>المذيع الذكي للإشعارات والتكاليف</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.14)] text-[#1E40AF] dark:text-[#3B82F6]">
                Gemini AI
              </span>
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              اكتب رسالة سريعة ومختصرة ليصيغها الذكاء الاصطناعي كإشعار احترافي ويرسلها فورياً لكل الطلاب.
            </p>
          </div>
        </div>
      </div>

      {/* إدخال الرسالة المختصرة */}
      <div className="space-y-2.5">
        <textarea
          rows={2}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          placeholder="مثال: يوجد تكليف برمجة من دكتور محمد السوطي يسلم الثلاثاء القادم لمجموعة A"
          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] text-xs sm:text-sm outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={drafting}
            onClick={() => void handleDraftWithAi()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1E40AF] hover:bg-[#1E3A8A] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            {drafting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <PenLine className="w-4 h-4" />
            )}
            <span>
              {drafting ? "جارٍ الصياغة بالذكاء الاصطناعي..." : "صياغة بالذكاء الاصطناعي"}
            </span>
          </button>

          {!hasDraft && (
            <button
              type="button"
              onClick={() => {
                setTitle("تنبيه دراسي جديد");
                setBody(rawInput.trim() || "");
              }}
              className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8] hover:text-[#1E40AF] dark:hover:text-[#3B82F6]"
            >
              أو كتابة الإشعار يدوياً
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-500">
          {errorMsg}
        </div>
      )}

      {/* معاينة وتعديل الإشعار قبل الإرسال */}
      {hasDraft && (
        <form
          onSubmit={handleSendToStudents}
          className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#1E40AF] dark:text-[#3B82F6] flex items-center gap-1.5">
              <CheckCheck className="w-4 h-4" />
              <span>معاينة الإشعار وتعديله قبل الإرسال</span>
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${TYPE_BADGE_STYLES[type]}`}
            >
              {TYPE_LABELS[type]}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان الإشعار..."
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs font-bold outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            />

            <select
              value={type}
              onChange={(e) =>
                setType(e.target.value as StudentNotificationType)
              }
              aria-label="نوع الإشعار"
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none"
            >
              <option value="assignment">النوع: تكليف</option>
              <option value="announcement">النوع: إعلان</option>
              <option value="exam">النوع: اختبار</option>
              <option value="lecture">النوع: محاضرة</option>
            </select>

            <select
              value={targetGroup}
              onChange={(e) => setTargetGroup(e.target.value as ScheduleGroup)}
              aria-label="المجموعة المستهدفة"
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none"
            >
              <option value="all">المستهدف: الجميع</option>
              <option value="A">المستهدف: مجموعة A</option>
              <option value="B">المستهدف: مجموعة B</option>
            </select>
          </div>

          <textarea
            rows={3}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="نص الإشعار للطلاب..."
            className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs leading-relaxed outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="اسم المادة (اختياري)"
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            />
            <input
              type="text"
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              placeholder="اسم الدكتور (اختياري)"
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            />
            <input
              type="text"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              placeholder="الموعد النهائي (YYYY-MM-DD)"
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#131C31] text-xs outline-none focus:border-[#1E40AF] dark:focus:border-[#3B82F6]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={alsoAddToSharedBoard}
                onChange={(e) => setAlsoAddToSharedBoard(e.target.checked)}
                className="rounded border-[#E2E8F0] dark:border-[#1E293B] accent-[#1E40AF] dark:accent-[#3B82F6]"
              />
              <span>إضافة تلقائية إلى الإعلانات / التكاليف المشتركة</span>
            </label>

            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>{sending ? "جارٍ الإرسال..." : "إرسال للطلاب"}</span>
            </button>
          </div>
        </form>
      )}

      {/* آخر الإشعارات المرسلة */}
      {studentNotifications.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-xs font-bold text-[#475569] dark:text-[#94A3B8] flex items-center gap-1.5">
            <BellRing className="w-3.5 h-3.5 text-[#1E40AF] dark:text-[#3B82F6]" />
            <span>آخر الإشعارات المرسلة ({studentNotifications.length})</span>
          </p>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {studentNotifications.slice(0, 6).map((n) => (
              <div
                key={n.id}
                className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120] p-3 flex items-start justify-between gap-2"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${TYPE_BADGE_STYLES[n.type]}`}
                    >
                      {TYPE_LABELS[n.type]}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800">
                      {n.target_group === "all"
                        ? "الجميع"
                        : `مجموعة ${n.target_group}`}
                    </span>
                    <strong className="text-xs">{n.title}</strong>
                  </div>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {n.body}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-zinc-500">
                    {n.course_name && (
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="w-3 h-3" />
                        {n.course_name}
                      </span>
                    )}
                    {n.doctor_name && (
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {n.doctor_name}
                      </span>
                    )}
                    {n.due_date && (
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="w-3 h-3" />
                        {n.due_date}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await deleteStudentNotification(n.id);
                    onNotice("تم حذف الإشعار.");
                  }}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 shrink-0"
                  title="حذف الإشعار"
                  aria-label="حذف الإشعار"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
