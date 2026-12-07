import type { FlashcardDeck } from "@/types/uniflow";

const FLASHCARD_DECKS_STORAGE_KEY = "uniflow_flashcards_decks_v1";
const FLASHCARD_DRAFT_STORAGE_KEY = "uniflow_flashcards_draft_v1";

export interface FlashcardDraft {
  title: string;
  courseName: string;
  text: string;
  autoGenerate?: boolean;
}

export function loadFlashcardDecks(): FlashcardDeck[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FLASHCARD_DECKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FlashcardDeck[]) : [];
  } catch {
    return [];
  }
}

export function saveFlashcardDecks(decks: FlashcardDeck[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FLASHCARD_DECKS_STORAGE_KEY, JSON.stringify(decks));
  } catch {
    // تجاهل أخطاء مساحة التخزين المحلية
  }
}

export function saveFlashcardDraft(draft: FlashcardDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      FLASHCARD_DRAFT_STORAGE_KEY,
      JSON.stringify(draft)
    );
  } catch {
    // تجاهل
  }
}

export function consumeFlashcardDraft(): FlashcardDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(FLASHCARD_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(FLASHCARD_DRAFT_STORAGE_KEY);
    return JSON.parse(raw) as FlashcardDraft;
  } catch {
    return null;
  }
}
