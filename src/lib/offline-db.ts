import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  AiConversation,
  AiMessage,
  Announcement,
  Assignment,
  Course,
  CourseGrade,
  Exam,
  Lecture,
  Note,
  OfflineSyncQueueItem,
  Profile,
  Resource,
  StudentNotification,
  StudySession,
  WeeklyScheduleItem,
} from "@/types/uniflow";

const DB_NAME = "uniflow-offline-db";
const DB_VERSION = 1;

export interface OfflineDataSnapshot {
  userKey: string;
  user_profile: Profile | null;
  all_profiles: Profile[];
  courses: Course[];
  lectures: Lecture[];
  assignments: Assignment[];
  resources: Resource[];
  notes: Note[];
  study_sessions: StudySession[];
  course_grades: CourseGrade[];
  weekly_schedule: WeeklyScheduleItem[];
  announcements: Announcement[];
  exams: Exam[];
  student_notifications?: StudentNotification[];
  ai_conversations: AiConversation[];
  ai_messages: AiMessage[];
  synced_at: string;
}

export interface OfflineMetaState {
  key: "settings";
  manualOfflineMode: boolean;
  lastSyncedAt: string | null;
}

interface UniFlowOfflineDB extends DBSchema {
  snapshots: {
    key: string;
    value: OfflineDataSnapshot;
  };
  syncQueue: {
    key: string;
    value: OfflineSyncQueueItem;
    indexes: { "by-created": string };
  };
  meta: {
    key: string;
    value: OfflineMetaState;
  };
}

let dbPromise: Promise<IDBPDatabase<UniFlowOfflineDB>> | null = null;

function getDb(): Promise<IDBPDatabase<UniFlowOfflineDB>> | null {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB<UniFlowOfflineDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("snapshots")) {
          db.createObjectStore("snapshots", { keyPath: "userKey" });
        }
        if (!db.objectStoreNames.contains("syncQueue")) {
          const store = db.createObjectStore("syncQueue", { keyPath: "id" });
          store.createIndex("by-created", "createdAt");
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveOfflineSnapshot(
  snapshot: OfflineDataSnapshot
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put("snapshots", snapshot);
  const currentMeta = await getOfflineMeta();
  await db.put("meta", {
    key: "settings",
    manualOfflineMode: currentMeta.manualOfflineMode,
    lastSyncedAt: snapshot.synced_at,
  });
}

export async function loadOfflineSnapshot(
  userKey: string
): Promise<OfflineDataSnapshot | null> {
  const db = await getDb();
  if (!db) return null;
  const exact = await db.get("snapshots", userKey);
  if (exact) return exact;
  const all = await db.getAll("snapshots");
  return all[0] ?? null;
}

export async function getOfflineMeta(): Promise<OfflineMetaState> {
  const db = await getDb();
  if (!db) {
    return { key: "settings", manualOfflineMode: false, lastSyncedAt: null };
  }
  const existing = await db.get("meta", "settings");
  return (
    existing ?? { key: "settings", manualOfflineMode: false, lastSyncedAt: null }
  );
}

export async function setManualOfflineModeMeta(enabled: boolean): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const current = await getOfflineMeta();
  await db.put("meta", {
    ...current,
    key: "settings",
    manualOfflineMode: enabled,
  });
}

export async function enqueueOfflineOp(
  item: OfflineSyncQueueItem
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put("syncQueue", item);
}

export async function getOfflineQueue(): Promise<OfflineSyncQueueItem[]> {
  const db = await getDb();
  if (!db) return [];
  return db.getAllFromIndex("syncQueue", "by-created");
}

export async function removeOfflineOp(id: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete("syncQueue", id);
}

export async function clearOfflineQueue(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.clear("syncQueue");
}

export async function clearOfflineSnapshots(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.clear("snapshots");
}

export async function estimateOfflineStorageBytes(): Promise<number> {
  if (typeof window === "undefined") return 0;
  try {
    const db = await getDb();
    let snapshotBytes = 0;
    if (db) {
      const snapshots = await db.getAll("snapshots");
      const queue = await db.getAll("syncQueue");
      snapshotBytes = new Blob([
        JSON.stringify(snapshots),
        JSON.stringify(queue),
      ]).size;
    }
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === "number" && est.usage > 0) {
        return Math.max(snapshotBytes, est.usage);
      }
    }
    return snapshotBytes;
  } catch {
    return 0;
  }
}

export function formatBytesArabic(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 ك.ب";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} ك.ب`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} م.ب`;
}
