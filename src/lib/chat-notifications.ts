"use client";

import type { ChatRoomId } from "@/types/uniflow";

const CHAT_GLOBAL_MUTE_KEY = "uniflow_chat_global_muted_v1";
const CHAT_MUTED_ROOMS_KEY = "uniflow_chat_muted_rooms_v1";
const CHAT_UNREAD_COUNTS_KEY = "uniflow_chat_unread_counts_v1";

export const DEFAULT_UNREAD_COUNTS: Record<ChatRoomId, number> = {
  general: 0,
  group_a: 0,
  group_b: 0,
};

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function getChatGlobalMuted(): boolean {
  if (!isBrowser()) return false;
  try {
    return window.localStorage.getItem(CHAT_GLOBAL_MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setChatGlobalMuted(muted: boolean): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(CHAT_GLOBAL_MUTE_KEY, muted ? "1" : "0");
    window.dispatchEvent(new CustomEvent("uniflow:chat-prefs-changed"));
  } catch {
    // تجاهل أخطاء التخزين المحلي
  }
}

export function getMutedChatRooms(): ChatRoomId[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(CHAT_MUTED_ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is ChatRoomId =>
        id === "general" || id === "group_a" || id === "group_b"
    );
  } catch {
    return [];
  }
}

export function setMutedChatRooms(rooms: ChatRoomId[]): void {
  if (!isBrowser()) return;
  try {
    const unique = Array.from(new Set(rooms));
    window.localStorage.setItem(CHAT_MUTED_ROOMS_KEY, JSON.stringify(unique));
    window.dispatchEvent(new CustomEvent("uniflow:chat-prefs-changed"));
  } catch {
    // تجاهل
  }
}

export function getStoredChatUnreadCounts(): Record<ChatRoomId, number> {
  if (!isBrowser()) return { ...DEFAULT_UNREAD_COUNTS };
  try {
    const raw = window.localStorage.getItem(CHAT_UNREAD_COUNTS_KEY);
    if (!raw) return { ...DEFAULT_UNREAD_COUNTS };
    const parsed = JSON.parse(raw) as Partial<Record<ChatRoomId, unknown>>;
    return {
      general:
        typeof parsed.general === "number" && parsed.general > 0
          ? parsed.general
          : 0,
      group_a:
        typeof parsed.group_a === "number" && parsed.group_a > 0
          ? parsed.group_a
          : 0,
      group_b:
        typeof parsed.group_b === "number" && parsed.group_b > 0
          ? parsed.group_b
          : 0,
    };
  } catch {
    return { ...DEFAULT_UNREAD_COUNTS };
  }
}

export function saveChatUnreadCounts(counts: Record<ChatRoomId, number>): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(CHAT_UNREAD_COUNTS_KEY, JSON.stringify(counts));
  } catch {
    // تجاهل
  }
}
