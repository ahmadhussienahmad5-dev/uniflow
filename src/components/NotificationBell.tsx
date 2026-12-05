"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Bell,
  BookOpen,
  CalendarClock,
  CheckCheck,
  User,
  X,
} from "lucide-react";
import { useUniFlow } from "@/context/UniFlowContext";
import type { StudentNotificationType } from "@/types/uniflow";

const TYPE_LABELS: Record<StudentNotificationType, string> = {
  assignment: "تكليف",
  announcement: "إعلان",
  exam: "اختبار",
  lecture: "محاضرة",
};

const TYPE_BADGE_STYLES: Record<StudentNotificationType, string> = {
  assignment: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  announcement: "bg-indigo-500/15 text-indigo-500 border-indigo-500/30",
  exam: "bg-rose-500/15 text-rose-500 border-rose-500/30",
  lecture: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
};

export function NotificationBell() {
  const {
    studentNotifications,
    unreadNotificationsCount,
    readNotificationIds,
    markNotificationRead,
    markAllNotificationsRead,
  } = useUniFlow();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  const readSet = new Set(readNotificationIds);

  return (
    <div ref={containerRef} className="relative z-40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="إشعارات الدفعة"
        aria-expanded={open}
        className="relative p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-zinc-600 dark:text-zinc-300 hover:border-indigo-500/50 transition-colors touch-manipulation cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unreadNotificationsCount > 0 && (
          <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow">
            {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="قائمة الإشعارات"
          className="fixed inset-x-3 top-16 md:absolute md:inset-x-auto md:end-0 md:top-12 md:w-96 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] shadow-2xl overflow-hidden z-50"
        >
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-500" />
              <span className="text-xs font-extrabold">
                إشعارات وتنبيهات الدفعة
              </span>
              {unreadNotificationsCount > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500">
                  {unreadNotificationsCount} جديد
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {unreadNotificationsCount > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-500 hover:text-indigo-400 px-2 py-1 rounded-lg hover:bg-indigo-500/10"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>قراءة الكل</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق"
                className="p-1 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-[70vh] overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-800">
            {studentNotifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                لا توجد إشعارات مرسلة حالياً.
              </div>
            ) : (
              studentNotifications.map((item) => {
                const isUnread = !readSet.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => markNotificationRead(item.id)}
                    className={`w-full text-right p-3.5 space-y-1.5 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/70 ${
                      isUnread ? "bg-indigo-500/6" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isUnread && (
                          <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                        )}
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${TYPE_BADGE_STYLES[item.type]}`}
                        >
                          {TYPE_LABELS[item.type]}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                          {item.target_group === "all"
                            ? "الكل"
                            : `مجموعة ${item.target_group}`}
                        </span>
                      </div>
                      <span className="text-[10px] text-zinc-400 shrink-0">
                        {new Date(item.created_at).toLocaleDateString("ar-SA", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                      {item.body}
                    </p>

                    {(item.course_name || item.doctor_name || item.due_date) && (
                      <div className="flex flex-wrap items-center gap-2.5 pt-0.5 text-[10px] text-zinc-500">
                        {item.course_name && (
                          <span className="inline-flex items-center gap-1">
                            <BookOpen className="w-3 h-3 text-indigo-400" />
                            {item.course_name}
                          </span>
                        )}
                        {item.doctor_name && (
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3 h-3 text-emerald-400" />
                            {item.doctor_name}
                          </span>
                        )}
                        {item.due_date && (
                          <span className="inline-flex items-center gap-1 text-amber-500">
                            <CalendarClock className="w-3 h-3" />
                            {item.due_date}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
