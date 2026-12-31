"use client";

import { Capacitor } from "@capacitor/core";
import {
  LocalNotifications,
  type LocalNotificationSchema,
  type Weekday,
} from "@capacitor/local-notifications";
import type { StudentGroup, WeeklyScheduleItem } from "@/types/uniflow";

const PREFS_STORAGE_KEY = "uniflow_notification_prefs_v1";
const LECTURE_ID_BASE = 100_000;
const LECTURE_ID_MAX = 199_999;
const LECTURES_CHANNEL_ID = "uniflow-lectures";
const BROADCASTS_CHANNEL_ID = "uniflow-broadcasts";
const CHAT_CHANNEL_ID = "uniflow-chat";
const ANDROID_SMALL_ICON = "ic_stat_uniflow";

export interface NotificationPrefs {
  enabled: boolean;
  preLectureReminder: boolean;
}

export type NotificationPermissionState =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported";

const DEFAULT_PREFS: NotificationPrefs = {
  enabled: true,
  preLectureReminder: true,
};

let webLectureTimers: number[] = [];

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function isNative(): boolean {
  if (!isBrowser()) return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getNotificationPrefs(): NotificationPrefs {
  if (!isBrowser()) return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      enabled: parsed.enabled !== false,
      preLectureReminder: parsed.preLectureReminder !== false,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    window.dispatchEvent(
      new CustomEvent("uniflow:notification-prefs-changed", { detail: prefs })
    );
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (!isBrowser()) return "unsupported";

  if (isNative()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display === "granted") return "granted";
      if (status.display === "denied") return "denied";
      return "prompt";
    } catch {
      return "unsupported";
    }
  }

  if (typeof Notification === "undefined") {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "prompt";
}

export async function ensureNotificationChannels(): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.createChannel({
      id: LECTURES_CHANNEL_ID,
      name: "تذكيرات المحاضرات",
      description: "إشعارات بدء وانتهاء المحاضرات والتنبيه قبلها بـ 10 دقائق",
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: BROADCASTS_CHANNEL_ID,
      name: "إشعارات المسؤول والتكاليف",
      description: "التنبيهات الفورية والتكاليف المرسلة من مسؤول الدفعة",
      importance: 5,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: CHAT_CHANNEL_ID,
      name: "رسائل دردشة الدفعة",
      description: "إشعارات الرسائل الجديدة في غرف دردشة الدفعة",
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch {
    // تجاهل على المنصات التي لا تدعم القنوات
  }
}

export async function requestNotificationPermissions(): Promise<boolean> {
  if (!isBrowser()) return false;

  if (isNative()) {
    try {
      await ensureNotificationChannels();
      const current = await LocalNotifications.checkPermissions();
      if (current.display === "granted") {
        return true;
      }
      const status = await LocalNotifications.requestPermissions();
      return status.display === "granted";
    } catch {
      return false;
    }
  }

  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    const result = await Notification.requestPermission();
    return result === "granted";
  } catch {
    return false;
  }
}

/**
 * Ensures Android notification channels exist (importance: 4) and checks/requests
 * Android 13+ POST_NOTIFICATIONS runtime permission when entering the native Student app.
 */
export async function bootstrapNativeStudentNotifications(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    await ensureNotificationChannels();
    const current = await LocalNotifications.checkPermissions();
    if (current.display === "granted") return true;
    if (
      current.display === "prompt" ||
      current.display === "prompt-with-rationale"
    ) {
      const requested = await LocalNotifications.requestPermissions();
      return requested.display === "granted";
    }
    return false;
  } catch {
    return false;
  }
}

export async function sendImmediateNotification(params: {
  title: string;
  body: string;
  channel?: "lectures" | "broadcasts";
  extra?: Record<string, unknown>;
}): Promise<boolean> {
  if (!isBrowser()) return false;
  const prefs = getNotificationPrefs();
  if (!prefs.enabled) return false;

  const perm = await getNotificationPermissionStatus();
  if (perm !== "granted") return false;

  if (isNative()) {
    try {
      await ensureNotificationChannels();
      const id = 200_000 + (Date.now() % 700_000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title: params.title,
            body: params.body,
            smallIcon: ANDROID_SMALL_ICON,
            channelId:
              params.channel === "lectures"
                ? LECTURES_CHANNEL_ID
                : BROADCASTS_CHANNEL_ID,
            schedule: {
              at: new Date(Date.now() + 400),
              allowWhileIdle: true,
            },
            foreground: true,
            isExactNotification: false,
            extra: params.extra ?? { kind: "broadcast" },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  try {
    new Notification(params.title, {
      body: params.body,
      icon: "/icons/icon-192.png",
      dir: "rtl",
      lang: "ar",
    });
    return true;
  } catch {
    return false;
  }
}

export async function sendChatLocalNotification(params: {
  title: string;
  body: string;
  roomId: string;
}): Promise<boolean> {
  if (!isBrowser()) return false;

  const perm = await getNotificationPermissionStatus();
  if (perm !== "granted") return false;

  if (isNative()) {
    try {
      await ensureNotificationChannels();
      const id = 300_000 + (Date.now() % 600_000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title: params.title,
            body: params.body,
            smallIcon: ANDROID_SMALL_ICON,
            channelId: CHAT_CHANNEL_ID,
            schedule: {
              at: new Date(Date.now() + 250),
              allowWhileIdle: true,
            },
            foreground: true,
            isExactNotification: false,
            extra: { kind: "chat", roomId: params.roomId },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  try {
    if (document.visibilityState === "hidden") {
      new Notification(params.title, {
        body: params.body,
        icon: "/icons/icon-192.png",
        dir: "rtl",
        lang: "ar",
      });
    }
    return true;
  } catch {
    return false;
  }
}

function parseTimeParts(timeStr: string): { hour: number; minute: number } | null {
  const [hRaw, mRaw] = timeStr.slice(0, 5).split(":");
  const hour = Number(hRaw);
  const minute = Number(mRaw);
  if (
    Number.isNaN(hour) ||
    Number.isNaN(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { hour, minute };
}

function subtractMinutesFromDayTime(
  dayOfWeek: number,
  hour: number,
  minute: number,
  deltaMinutes: number
): { dayOfWeek: number; hour: number; minute: number } {
  let totalMinutes = hour * 60 + minute - deltaMinutes;
  let adjustedDay = dayOfWeek;
  while (totalMinutes < 0) {
    totalMinutes += 24 * 60;
    adjustedDay = (adjustedDay + 6) % 7;
  }
  return {
    dayOfWeek: adjustedDay,
    hour: Math.floor(totalMinutes / 60) % 24,
    minute: totalMinutes % 60,
  };
}

function toCapacitorWeekday(jsDayOfWeek: number): Weekday {
  // JS: 0=Sun..6=Sat -> Capacitor Weekday: 1=Sun..7=Sat
  const normalized = ((jsDayOfWeek % 7) + 7) % 7;
  return (normalized + 1) as Weekday;
}

function clearWebLectureTimers(): void {
  if (!isBrowser()) return;
  for (const timerId of webLectureTimers) {
    window.clearTimeout(timerId);
  }
  webLectureTimers = [];
}

export async function clearScheduledLectureNotifications(): Promise<void> {
  clearWebLectureTimers();
  if (!isNative()) return;
  try {
    const pending = await LocalNotifications.getPending();
    const toCancel = pending.notifications.filter(
      (n) =>
        (n.id >= LECTURE_ID_BASE && n.id <= LECTURE_ID_MAX) ||
        (n.extra &&
          typeof n.extra === "object" &&
          (n.extra as { kind?: string }).kind === "lecture")
    );
    if (toCancel.length > 0) {
      await LocalNotifications.cancel({
        notifications: toCancel.map((n) => ({ id: n.id })),
      });
    }
  } catch {
    // تجاهل في حال عدم دعم الإضافة
  }
}

export async function syncLectureNotifications(
  weeklySchedule: WeeklyScheduleItem[],
  studentGroup: StudentGroup
): Promise<{ scheduledCount: number; skippedReason?: string }> {
  if (!isBrowser()) {
    return { scheduledCount: 0, skippedReason: "ssr" };
  }

  await clearScheduledLectureNotifications();

  const prefs = getNotificationPrefs();
  if (!prefs.enabled) {
    return { scheduledCount: 0, skippedReason: "disabled" };
  }

  const perm = await getNotificationPermissionStatus();
  if (perm !== "granted") {
    return { scheduledCount: 0, skippedReason: "permission" };
  }

  const groupItems = weeklySchedule.filter((item) => {
    const grp = item.group_name || "all";
    return grp === "all" || grp === studentGroup;
  });

  if (groupItems.length === 0) {
    return { scheduledCount: 0 };
  }

  if (isNative()) {
    await ensureNotificationChannels();

    let useExactAlarm = false;
    try {
      const exactStatus = await LocalNotifications.checkExactNotificationSetting();
      useExactAlarm = exactStatus.exact_alarm === "granted";
    } catch {
      useExactAlarm = false;
    }

    const notifications: LocalNotificationSchema[] = [];
    let nextId = LECTURE_ID_BASE;

    for (const item of groupItems) {
      const start = parseTimeParts(item.start_time);
      const end = parseTimeParts(item.end_time);
      const roomLabel =
        item.room && item.room.trim() && item.room.trim() !== "—"
          ? ` — ${item.room.trim()}`
          : "";
      const lecturerLabel =
        item.lecturer && item.lecturer.trim() && item.lecturer.trim() !== "—"
          ? ` • ${item.lecturer.trim()}`
          : "";

      if (start && prefs.preLectureReminder) {
        const pre = subtractMinutesFromDayTime(
          item.day_of_week,
          start.hour,
          start.minute,
          10
        );
        notifications.push({
          id: nextId++,
          title: "⏰ تذكير قبل المحاضرة (10 دقائق)",
          body: `تبدأ محاضرة ${item.subject_name} خلال 10 دقائق${roomLabel}`,
          smallIcon: ANDROID_SMALL_ICON,
          channelId: LECTURES_CHANNEL_ID,
          schedule: {
            on: {
              weekday: toCapacitorWeekday(pre.dayOfWeek),
              hour: pre.hour,
              minute: pre.minute,
            },
            repeats: true,
            allowWhileIdle: true,
          },
          isExactNotification: useExactAlarm,
          foreground: true,
          extra: { kind: "lecture", phase: "pre", itemId: item.id },
        });
      }

      if (start) {
        notifications.push({
          id: nextId++,
          title: `🔔 بدأت الآن محاضرة ${item.subject_name}${roomLabel}`,
          body: `${item.session_type}${lecturerLabel}`,
          smallIcon: ANDROID_SMALL_ICON,
          channelId: LECTURES_CHANNEL_ID,
          schedule: {
            on: {
              weekday: toCapacitorWeekday(item.day_of_week),
              hour: start.hour,
              minute: start.minute,
            },
            repeats: true,
            allowWhileIdle: true,
          },
          isExactNotification: useExactAlarm,
          foreground: true,
          extra: { kind: "lecture", phase: "start", itemId: item.id },
        });
      }

      if (end) {
        notifications.push({
          id: nextId++,
          title: `✅ انتهت محاضرة ${item.subject_name}`,
          body: `انتهى وقت المحاضرة (${item.end_time.slice(0, 5)})${roomLabel}`,
          smallIcon: ANDROID_SMALL_ICON,
          channelId: LECTURES_CHANNEL_ID,
          schedule: {
            on: {
              weekday: toCapacitorWeekday(item.day_of_week),
              hour: end.hour,
              minute: end.minute,
            },
            repeats: true,
            allowWhileIdle: true,
          },
          isExactNotification: useExactAlarm,
          foreground: true,
          extra: { kind: "lecture", phase: "end", itemId: item.id },
        });
      }
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
    return { scheduledCount: notifications.length };
  }

  // على الويب: جدولة إشعارات اليوم القادم أثناء فتح التطبيق
  const now = new Date();
  const todayDow = now.getDay();
  let webScheduled = 0;

  for (const item of groupItems) {
    if (item.day_of_week !== todayDow) continue;
    const start = parseTimeParts(item.start_time);
    const end = parseTimeParts(item.end_time);
    const roomLabel =
      item.room && item.room.trim() && item.room.trim() !== "—"
        ? ` — ${item.room.trim()}`
        : "";
    const lecturerLabel =
      item.lecturer && item.lecturer.trim() && item.lecturer.trim() !== "—"
        ? ` • ${item.lecturer.trim()}`
        : "";

    const scheduleWebEvent = (
      hour: number,
      minute: number,
      title: string,
      body: string
    ) => {
      const target = new Date(now);
      target.setHours(hour, minute, 0, 0);
      const diffMs = target.getTime() - Date.now();
      if (diffMs <= 0 || diffMs > 24 * 60 * 60 * 1000) return;
      const timerId = window.setTimeout(() => {
        try {
          new Notification(title, {
            body,
            icon: "/icons/icon-192.png",
            dir: "rtl",
            lang: "ar",
          });
        } catch {
          // تجاهل في حال حظر الإشعارات
        }
      }, diffMs);
      webLectureTimers.push(timerId);
      webScheduled += 1;
    };

    if (start && prefs.preLectureReminder) {
      const pre = subtractMinutesFromDayTime(todayDow, start.hour, start.minute, 10);
      if (pre.dayOfWeek === todayDow) {
        scheduleWebEvent(
          pre.hour,
          pre.minute,
          "⏰ تذكير قبل المحاضرة (10 دقائق)",
          `تبدأ محاضرة ${item.subject_name} خلال 10 دقائق${roomLabel}`
        );
      }
    }

    if (start) {
      scheduleWebEvent(
        start.hour,
        start.minute,
        `🔔 بدأت الآن محاضرة ${item.subject_name}${roomLabel}`,
        `${item.session_type}${lecturerLabel}`
      );
    }

    if (end) {
      scheduleWebEvent(
        end.hour,
        end.minute,
        `✅ انتهت محاضرة ${item.subject_name}`,
        `انتهى وقت المحاضرة (${item.end_time.slice(0, 5)})${roomLabel}`
      );
    }
  }

  return { scheduledCount: webScheduled };
}
