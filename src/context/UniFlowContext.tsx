"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DEMO_PREVIEW_COOKIE, isSupabaseConfigured } from "@/lib/supabase/config";
import {
  clearSupabaseAuthStorage,
  isExplicitlySignedOut,
  setExplicitSignOutFlag,
} from "@/lib/supabase-storage";
import {
  getDeviceLabel,
  getOrCreateDeviceId,
  setDeviceLockNotice,
} from "@/lib/device-id";
import { isStaffMode } from "@/lib/app-mode";
import { resolveApiEndpoint } from "@/lib/capacitor-native";
import { createSampleDataset } from "@/lib/seed-data";
import {
  clearAiSettings,
  getDefaultAiSettings,
  loadAiSettings,
  saveAiSettings,
} from "@/lib/ai-config";
import {
  enqueueOfflineOp,
  estimateOfflineStorageBytes,
  getOfflineMeta,
  getOfflineQueue,
  loadOfflineSnapshot,
  removeOfflineOp,
  saveOfflineSnapshot,
  setManualOfflineModeMeta,
  type OfflineDataSnapshot,
} from "@/lib/offline-db";
import {
  FULL_BATCH_SCHEDULE,
  GROUP_A_DEFAULT_SCHEDULE,
  GROUP_B_DEFAULT_SCHEDULE,
  scheduleSignature,
} from "@/lib/group-a-schedule";
import { SEMESTER_8_COURSES } from "@/lib/semester-courses";
import { blobToDataUrl } from "@/lib/media-utils";
import {
  sendChatLocalNotification,
  sendImmediateNotification,
  syncLectureNotifications,
} from "@/lib/notifications";
import {
  DEFAULT_UNREAD_COUNTS,
  getChatGlobalMuted,
  getMutedChatRooms,
  getStoredChatUnreadCounts,
  saveChatUnreadCounts,
  setChatGlobalMuted as persistChatGlobalMuted,
  setMutedChatRooms as persistMutedChatRooms,
} from "@/lib/chat-notifications";
import { generateId, resolveEffectiveStatus } from "@/lib/utils";
import type {
  AiConversation,
  AiMessage,
  AiProvider,
  AiSettings,
  Announcement,
  Assignment,
  ChatMessage,
  ChatRoomId,
  Course,
  CourseGrade,
  Exam,
  Lecture,
  Note,
  NoteAttachment,
  Profile,
  Resource,
  SharedSummary,
  StudentGroup,
  StudentNotification,
  StudySession,
  UniFlowBackup,
  UserRole,
  WeeklyScheduleItem,
} from "@/types/uniflow";

const DEMO_STORAGE_KEY = "uniflow_demo_store_v1";
const THEME_STORAGE_KEY = "uniflow_theme";
const READ_NOTIFICATIONS_KEY = "uniflow_read_notifications_v1";
const PRIMARY_ADMIN_EMAIL = "ahmadhussienahmad5@gmail.com";

interface DemoStoreState {
  courses: Course[];
  lectures: Lecture[];
  assignments: Assignment[];
  resources: Resource[];
  notes: Note[];
  study_sessions: StudySession[];
  course_grades?: CourseGrade[];
  weekly_schedule?: WeeklyScheduleItem[];
  announcements?: Announcement[];
  exams?: Exam[];
  student_notifications?: StudentNotification[];
  ai_conversations?: AiConversation[];
  ai_messages?: AiMessage[];
  shared_summaries?: SharedSummary[];
  demo_profile?: Profile;
  demo_profiles?: Profile[];
}

interface UniFlowContextValue {
  userEmail: string | null;
  userId: string | null;
  academicId: string | null;
  mustChangePassword: boolean;
  userProfile: Profile | null;
  allProfiles: Profile[];
  isAdmin: boolean;
  studentGroup: StudentGroup;
  isDemoMode: boolean;
  isLoading: boolean;
  theme: "dark" | "light";
  toggleTheme: () => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  courses: Course[];
  lectures: Lecture[];
  assignments: Assignment[];
  resources: Resource[];
  notes: Note[];
  studySessions: StudySession[];
  courseGrades: CourseGrade[];
  weeklySchedule: WeeklyScheduleItem[];
  announcements: Announcement[];
  exams: Exam[];
  studentNotifications: StudentNotification[];
  unreadNotificationsCount: number;
  readNotificationIds: string[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  sendStudentNotification: (
    input: Omit<StudentNotification, "id" | "created_at" | "created_by">
  ) => Promise<StudentNotification | null>;
  deleteStudentNotification: (id: string) => Promise<void>;
  aiConversations: AiConversation[];
  aiMessages: AiMessage[];
  aiSettings: AiSettings;
  manualOfflineMode: boolean;
  isNavigatorOnline: boolean;
  isOfflineActive: boolean;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  offlineStorageBytes: number;
  syncToast: string | null;
  dismissSyncToast: () => void;
  toggleManualOfflineMode: (enabled: boolean) => Promise<void>;
  syncForOffline: () => Promise<boolean>;
  flushOfflineSyncQueue: () => Promise<number>;
  addAnnouncement: (
    input: Omit<Announcement, "id" | "created_at" | "updated_at" | "created_by">
  ) => Promise<Announcement | null>;
  updateAnnouncement: (id: string, updates: Partial<Announcement>) => Promise<void>;
  deleteAnnouncement: (id: string) => Promise<void>;
  addExam: (
    input: Omit<Exam, "id" | "created_at" | "updated_at">
  ) => Promise<Exam | null>;
  updateExam: (id: string, updates: Partial<Exam>) => Promise<void>;
  deleteExam: (id: string) => Promise<void>;
  refreshAll: () => Promise<void>;
  addCourse: (input: Omit<Course, "id" | "created_at" | "user_id">) => Promise<Course | null>;
  updateCourse: (id: string, updates: Partial<Course>) => Promise<void>;
  deleteCourse: (id: string) => Promise<void>;
  importSemester8Courses: () => Promise<{ added: number; skipped: number }>;
  addLecture: (input: Omit<Lecture, "id" | "created_at" | "user_id">) => Promise<Lecture | null>;
  updateLecture: (id: string, updates: Partial<Lecture>) => Promise<void>;
  deleteLecture: (id: string) => Promise<void>;
  addAssignment: (
    input: Omit<Assignment, "id" | "created_at" | "user_id">
  ) => Promise<Assignment | null>;
  updateAssignment: (id: string, updates: Partial<Assignment>) => Promise<void>;
  deleteAssignment: (id: string) => Promise<void>;
  addResourceFile: (params: {
    course_id: string;
    title: string;
    category: Resource["category"];
    file: File;
    is_official?: boolean;
  }) => Promise<Resource | null>;
  addResourceLink: (params: {
    course_id: string;
    title: string;
    category: Resource["category"];
    external_url: string;
    source_type?: "link" | "gdrive";
    is_official?: boolean;
  }) => Promise<Resource | null>;
  getResourcePreviewUrl: (resource: Resource) => Promise<string | null>;
  deleteResource: (resource: Resource) => Promise<void>;
  addNote: (
    input: Omit<Note, "id" | "created_at" | "updated_at" | "user_id">
  ) => Promise<Note | null>;
  updateNote: (id: string, updates: Partial<Note>) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  uploadNoteMedia: (
    file: File | Blob,
    meta: { type: "image" | "audio"; name: string; duration?: number; mimeType?: string }
  ) => Promise<NoteAttachment>;
  getNoteMediaUrl: (attachment: NoteAttachment) => Promise<string | null>;
  deleteNoteMedia: (path: string) => Promise<void>;
  createAiConversation: (input?: {
    title?: string;
    course_id?: string | null;
    note_id?: string | null;
    model?: string;
  }) => Promise<AiConversation>;
  updateAiConversation: (id: string, updates: Partial<AiConversation>) => Promise<void>;
  deleteAiConversation: (id: string) => Promise<void>;
  appendAiMessage: (input: {
    conversation_id: string;
    role: "user" | "assistant";
    content: string;
    attachments?: NoteAttachment[];
  }) => Promise<AiMessage>;
  addStudySession: (
    input: Omit<StudySession, "id" | "created_at" | "user_id">
  ) => Promise<StudySession | null>;
  upsertCourseGrade: (
    input: Omit<CourseGrade, "id" | "created_at" | "updated_at" | "user_id">
  ) => Promise<CourseGrade | null>;
  addWeeklyScheduleItem: (
    input: Omit<WeeklyScheduleItem, "id" | "created_at" | "updated_at" | "user_id">
  ) => Promise<WeeklyScheduleItem | null>;
  updateWeeklyScheduleItem: (
    id: string,
    updates: Partial<WeeklyScheduleItem>
  ) => Promise<void>;
  deleteWeeklyScheduleItem: (id: string) => Promise<void>;
  importGroupASchedule: () => Promise<{ added: number; skipped: number }>;
  importBatchSchedule: (
    mode: "A" | "B" | "full"
  ) => Promise<{ added: number; skipped: number }>;
  updateStudentGroup: (group: StudentGroup) => Promise<void>;
  updateFullName: (fullName: string) => Promise<void>;
  updateUserRole: (targetUserId: string, role: UserRole) => Promise<void>;
  chatUnreadByRoom: Record<ChatRoomId, number>;
  unreadChatCount: number;
  activeChatRoomId: ChatRoomId | null;
  setActiveChatRoomId: React.Dispatch<React.SetStateAction<ChatRoomId | null>>;
  clearRoomUnread: (roomId: ChatRoomId) => void;
  mutedChatRooms: ChatRoomId[];
  toggleMuteChatRoom: (roomId: ChatRoomId) => void;
  chatGlobalMuted: boolean;
  setChatGlobalMutedState: (muted: boolean) => void;
  chatToast: { roomId: ChatRoomId; senderName: string; preview: string } | null;
  dismissChatToast: () => void;
  sharedSummaries: SharedSummary[];
  pendingSharedSummariesCount: number;
  submitSharedSummary: (input: {
    course_name: string;
    title: string;
    content: string;
    image_url?: string | null;
  }) => Promise<SharedSummary | null>;
  approveSharedSummary: (id: string) => Promise<void>;
  rejectSharedSummary: (id: string) => Promise<void>;
  refreshSharedSummaries: () => Promise<void>;
  removeProfileLocally: (targetUserId: string) => void;
  setDemoRole: (role: UserRole) => void;
  saveUserAiSettings: (settings: AiSettings) => Promise<void>;
  clearUserAiSettings: () => Promise<void>;
  seedDemoData: () => Promise<void>;
  exportBackupJson: () => void;
  signOut: () => Promise<void>;
}

const UniFlowContext = createContext<UniFlowContextValue | null>(null);

function isNetworkAuthError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (!error || typeof error !== "object") return false;
  const errObj = error as { name?: string; message?: string; status?: number };
  if (errObj.name === "AuthRetryableFetchError") return true;
  if (errObj.status === 0) return true;
  const msg = (errObj.message ?? "").toLowerCase();
  return (
    msg.includes("fetch") ||
    msg.includes("network") ||
    msg.includes("timeout") ||
    msg.includes("offline")
  );
}

function hasDemoPreviewCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => part.trim() === `${DEMO_PREVIEW_COOKIE}=1`);
}

function normalizeAssignmentsOverdue(list: Assignment[]): {
  normalized: Assignment[];
  changedIds: string[];
} {
  const now = new Date();
  const changedIds: string[] = [];
  const normalized = list.map((item) => {
    const effective = resolveEffectiveStatus(item, now);
    if (effective !== item.status) {
      changedIds.push(item.id);
      return { ...item, status: effective };
    }
    return item;
  });
  return { normalized, changedIds };
}

export function UniFlowProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const supabaseReady = isSupabaseConfigured();

  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [academicId, setAcademicId] = useState<string | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<Profile | null>(null);
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);

  const [courses, setCourses] = useState<Course[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [studySessions, setStudySessions] = useState<StudySession[]>([]);
  const [courseGrades, setCourseGrades] = useState<CourseGrade[]>([]);
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyScheduleItem[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [allStudentNotifications, setAllStudentNotifications] = useState<
    StudentNotification[]
  >([]);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const [aiConversations, setAiConversations] = useState<AiConversation[]>([]);
  const [aiMessages, setAiMessages] = useState<AiMessage[]>([]);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() =>
    getDefaultAiSettings()
  );

  const [manualOfflineMode, setManualOfflineMode] = useState<boolean>(false);
  const [isNavigatorOnline, setIsNavigatorOnline] = useState<boolean>(true);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [offlineStorageBytes, setOfflineStorageBytes] = useState<number>(0);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const isFlushingQueueRef = useRef<boolean>(false);
  const hasAutoSyncedLoginRef = useRef<boolean>(false);
  const wasOfflineRef = useRef<boolean>(false);

  const [chatUnreadByRoom, setChatUnreadByRoom] = useState<
    Record<ChatRoomId, number>
  >(() => ({ ...DEFAULT_UNREAD_COUNTS }));
  const [activeChatRoomId, setActiveChatRoomId] = useState<ChatRoomId | null>(
    null
  );
  const [mutedChatRooms, setMutedChatRooms] = useState<ChatRoomId[]>([]);
  const [chatGlobalMuted, setChatGlobalMutedStateInternal] =
    useState<boolean>(false);
  const [chatToast, setChatToast] = useState<{
    roomId: ChatRoomId;
    senderName: string;
    preview: string;
  } | null>(null);
  const [sharedSummaries, setSharedSummaries] = useState<SharedSummary[]>([]);

  const activeChatRoomRef = useRef<ChatRoomId | null>(null);
  const mutedChatRoomsRef = useRef<ChatRoomId[]>([]);
  const chatGlobalMutedRef = useRef<boolean>(false);

  useEffect(() => {
    activeChatRoomRef.current = activeChatRoomId;
  }, [activeChatRoomId]);

  useEffect(() => {
    mutedChatRoomsRef.current = mutedChatRooms;
  }, [mutedChatRooms]);

  useEffect(() => {
    chatGlobalMutedRef.current = chatGlobalMuted;
  }, [chatGlobalMuted]);

  const dismissChatToast = useCallback(() => setChatToast(null), []);

  const isOfflineActive = manualOfflineMode || !isNavigatorOnline;

  const dismissSyncToast = useCallback(() => setSyncToast(null), []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    queueMicrotask(() => {
      setIsNavigatorOnline(window.navigator.onLine);
    });
    const onOnline = () => setIsNavigatorOnline(true);
    const onOffline = () => setIsNavigatorOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // تهيئة الثيم (الوضع الداكن افتراضي)
  useEffect(() => {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    const initialTheme = saved === "light" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", initialTheme === "dark");
    document.documentElement.classList.toggle("light", initialTheme === "light");
    queueMicrotask(() => {
      setTheme(initialTheme);
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
      document.documentElement.classList.toggle("dark", next === "dark");
      document.documentElement.classList.toggle("light", next === "light");
      return next;
    });
  }, []);

  // اختصار لوحة المفاتيح Ctrl+K / Cmd+K لفتح شريط البحث الشامل
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const saveDemoStore = useCallback((next: DemoStoreState) => {
    try {
      const serializable = {
        ...next,
        resources: next.resources.map((r) => ({ ...r, local_blob_url: null })),
      };
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // تجاهل أخطاء مساحة التخزين المحلية
    }
  }, []);

  const persistDemoPatch = useCallback(
    (patch: Partial<DemoStoreState>) => {
      if (supabaseReady) return;
      const currentRaw = window.localStorage.getItem(DEMO_STORAGE_KEY);
      const current: DemoStoreState = currentRaw
        ? JSON.parse(currentRaw)
        : {
            courses: [],
            lectures: [],
            assignments: [],
            resources: [],
            notes: [],
            study_sessions: [],
          };
      saveDemoStore({ ...current, ...patch });
    },
    [saveDemoStore, supabaseReady]
  );

  const refreshAll = useCallback(async () => {
    setIsLoading(true);
    try {
      if (!supabaseReady || !supabase) {
        setIsDemoMode(true);
        if (!hasDemoPreviewCookie()) {
          setUserId(null);
          setUserEmail(null);
          setUserProfile(null);
          setAllProfiles([]);
          setAiSettings(loadAiSettings());
          return;
        }
        const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
        const nowIso = new Date().toISOString();
        const defaultAdminProfile: Profile = {
          id: "demo-admin",
          email: PRIMARY_ADMIN_EMAIL,
          full_name: "أحمد حسين (مسؤول الدفعة)",
          role: "admin",
          student_group: "A",
          created_at: nowIso,
        };
        const defaultDemoProfiles: Profile[] = [
          defaultAdminProfile,
          {
            id: "demo-student-1",
            email: "sara.ali@student.edu",
            full_name: "سارة علي",
            role: "student",
            student_group: "A",
            created_at: nowIso,
          },
          {
            id: "demo-student-2",
            email: "omar.khaled@student.edu",
            full_name: "عمر خالد",
            role: "student",
            student_group: "B",
            created_at: nowIso,
          },
        ];

        if (raw) {
          const parsed: DemoStoreState = JSON.parse(raw);
          const { normalized, changedIds } = normalizeAssignmentsOverdue(
            parsed.assignments ?? []
          );
          const activeProfile = parsed.demo_profile ?? defaultAdminProfile;
          const profilesList = parsed.demo_profiles ?? defaultDemoProfiles;
          setUserId(activeProfile.id);
          setUserEmail(activeProfile.email);
          setUserProfile(activeProfile);
          setAllProfiles(profilesList);
          setCourses(parsed.courses ?? []);
          setLectures(
            (parsed.lectures ?? []).map((l) => ({
              ...l,
              attachments: Array.isArray(l.attachments) ? l.attachments : [],
            }))
          );
          setAssignments(normalized);
          setResources(parsed.resources ?? []);
          setNotes(
            (parsed.notes ?? []).map((n) => ({
              ...n,
              attachments: Array.isArray(n.attachments) ? n.attachments : [],
            }))
          );
          setStudySessions(parsed.study_sessions ?? []);
          setCourseGrades(parsed.course_grades ?? []);
          setWeeklySchedule(
            (parsed.weekly_schedule ?? []).map((w) => ({
              ...w,
              group_name: w.group_name || "all",
            }))
          );
          const loadedAnnouncements = parsed.announcements ?? [];
          const loadedExams = parsed.exams ?? [];
          const loadedStudentNotifications = parsed.student_notifications ?? [];
          setAnnouncements(loadedAnnouncements);
          setExams(loadedExams);
          setAllStudentNotifications(loadedStudentNotifications);
          setAiConversations(parsed.ai_conversations ?? []);
          setAiMessages(parsed.ai_messages ?? []);
          setSharedSummaries(parsed.shared_summaries ?? []);
          if (changedIds.length > 0 || !parsed.demo_profile) {
            saveDemoStore({
              ...parsed,
              assignments: normalized,
              announcements: loadedAnnouncements,
              exams: loadedExams,
              student_notifications: loadedStudentNotifications,
              demo_profile: activeProfile,
              demo_profiles: profilesList,
            });
          }
          await saveOfflineSnapshot({
            userKey: activeProfile.id,
            user_profile: activeProfile,
            all_profiles: profilesList,
            courses: parsed.courses ?? [],
            lectures: parsed.lectures ?? [],
            assignments: normalized,
            resources: parsed.resources ?? [],
            notes: parsed.notes ?? [],
            study_sessions: parsed.study_sessions ?? [],
            course_grades: parsed.course_grades ?? [],
            weekly_schedule: parsed.weekly_schedule ?? [],
            announcements: loadedAnnouncements,
            exams: loadedExams,
            student_notifications: loadedStudentNotifications,
            ai_conversations: parsed.ai_conversations ?? [],
            ai_messages: parsed.ai_messages ?? [],
            synced_at: nowIso,
          });
        } else {
          const sample = createSampleDataset(defaultAdminProfile.id);
          setUserId(defaultAdminProfile.id);
          setUserEmail(defaultAdminProfile.email);
          setUserProfile(defaultAdminProfile);
          setAllProfiles(defaultDemoProfiles);
          setCourses(sample.courses);
          setLectures(sample.lectures);
          const { normalized } = normalizeAssignmentsOverdue(sample.assignments);
          setAssignments(normalized);
          setResources(sample.resources);
          setNotes(sample.notes);
          setStudySessions(sample.study_sessions);
          setCourseGrades(sample.course_grades);
          setWeeklySchedule([]);
          setAnnouncements(sample.announcements);
          setExams(sample.exams);
          setAllStudentNotifications([]);
          setAiConversations([]);
          setAiMessages([]);
          saveDemoStore({
            ...sample,
            assignments: normalized,
            weekly_schedule: [],
            ai_conversations: [],
            ai_messages: [],
            demo_profile: defaultAdminProfile,
            demo_profiles: defaultDemoProfiles,
          });
          await saveOfflineSnapshot({
            userKey: defaultAdminProfile.id,
            user_profile: defaultAdminProfile,
            all_profiles: defaultDemoProfiles,
            courses: sample.courses,
            lectures: sample.lectures,
            assignments: normalized,
            resources: sample.resources,
            notes: sample.notes,
            study_sessions: sample.study_sessions,
            course_grades: sample.course_grades,
            weekly_schedule: [],
            announcements: sample.announcements,
            exams: sample.exams,
            ai_conversations: [],
            ai_messages: [],
            synced_at: nowIso,
          });
        }
        const meta = await getOfflineMeta();
        const queue = await getOfflineQueue();
        const bytes = await estimateOfflineStorageBytes();
        setManualOfflineMode(meta.manualOfflineMode);
        setLastSyncedAt(meta.lastSyncedAt ?? nowIso);
        setPendingSyncCount(queue.length);
        setOfflineStorageBytes(bytes);
        setAiSettings(loadAiSettings());
        return;
      }

      const meta = await getOfflineMeta();
      const queue = await getOfflineQueue();
      setManualOfflineMode(meta.manualOfflineMode);
      setPendingSyncCount(queue.length);
      setLastSyncedAt(meta.lastSyncedAt);

      const hydrateFromIndexedDb = async (): Promise<{
        hydrated: boolean;
        hasUser: boolean;
      }> => {
        const snap = await loadOfflineSnapshot("supabase-user");
        if (!snap) return { hydrated: false, hasUser: false };
        let hasUser = false;
        if (snap.user_profile && snap.user_profile.id) {
          setUserId(snap.user_profile.id);
          setUserEmail(snap.user_profile.email);
          setUserProfile(snap.user_profile);
          hasUser = true;
        }
        setAllProfiles(snap.all_profiles ?? []);
        setCourses(snap.courses ?? []);
        setLectures(snap.lectures ?? []);
        setAssignments(normalizeAssignmentsOverdue(snap.assignments ?? []).normalized);
        setResources(snap.resources ?? []);
        setNotes(snap.notes ?? []);
        setStudySessions(snap.study_sessions ?? []);
        setCourseGrades(snap.course_grades ?? []);
        setWeeklySchedule(snap.weekly_schedule ?? []);
        setAnnouncements(snap.announcements ?? []);
        setExams(snap.exams ?? []);
        setAllStudentNotifications(snap.student_notifications ?? []);
        setAiConversations(snap.ai_conversations ?? []);
        setAiMessages(snap.ai_messages ?? []);
        setLastSyncedAt(snap.synced_at);
        const bytes = await estimateOfflineStorageBytes();
        setOfflineStorageBytes(bytes);
        return { hydrated: true, hasUser };
      };

      const browserOffline =
        typeof navigator !== "undefined" && !navigator.onLine;
      const { data: localSessionData } = await supabase.auth.getSession();
      const localSessionUser = localSessionData?.session?.user ?? null;
      const explicitlySignedOut = localSessionUser
        ? false
        : await isExplicitlySignedOut();

      if (localSessionUser) {
        await setExplicitSignOutFlag(false);
        const localMeta = (localSessionUser.user_metadata ?? {}) as {
          academic_id?: string;
          must_change_password?: boolean;
        };
        setMustChangePassword(localMeta.must_change_password === true);
        if (typeof localMeta.academic_id === "string" && localMeta.academic_id) {
          setAcademicId(localMeta.academic_id);
        }
      }

      const { hydrated, hasUser: hasCachedUser } = explicitlySignedOut
        ? { hydrated: false, hasUser: false }
        : await hydrateFromIndexedDb();

      if (hydrated && hasCachedUser) {
        // عرض فوري من الكاش بدون حجب الواجهة بـ Loading Spinner (Cache-First / SWR)
        setIsDemoMode(false);
        setAiSettings(loadAiSettings());
        setIsLoading(false);
      } else if (localSessionUser) {
        // الحفاظ على الجلسة المحفوظة محلياً حتى لو لم يكتمل كاش IndexedDB بعد
        setIsDemoMode(false);
        setUserId(localSessionUser.id);
        setUserEmail(localSessionUser.email ?? null);
        setAiSettings(loadAiSettings());
        if (meta.manualOfflineMode || browserOffline) {
          setIsLoading(false);
        }
      }

      if (meta.manualOfflineMode || browserOffline) {
        if ((hydrated && hasCachedUser) || localSessionUser) return;
        setUserId(null);
        setUserEmail(null);
        setUserProfile(null);
        setAllProfiles([]);
        return;
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError && isNetworkAuthError(userError)) {
        if ((hydrated && hasCachedUser) || localSessionUser) {
          return;
        }
      }

      if (!user) {
        setUserId(null);
        setUserEmail(null);
        setAcademicId(null);
        setMustChangePassword(false);
        setUserProfile(null);
        setAllProfiles([]);
        return;
      }

      // فحص قفل الجهاز الواحد الصارم للجلسات النشطة (لحسابات الطلاب فقط؛ لا يمس بوابة /staff)
      const isStaffRoute =
        typeof window !== "undefined" &&
        window.location.pathname.startsWith("/staff");
      if (!isStaffMode() && !isStaffRoute) {
        try {
          const { data: activeSess } = await supabase.auth.getSession();
          const accessToken = activeSess.session?.access_token;
          if (accessToken) {
            const [deviceId, deviceLabel] = await Promise.all([
              getOrCreateDeviceId(),
              getDeviceLabel(),
            ]);
            const verifyRes = await fetch(
              resolveApiEndpoint("/api/auth/verify-device"),
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({ deviceId, deviceLabel }),
              }
            );
            if (verifyRes.status === 403 || verifyRes.status === 426) {
              const verifyPayload = (await verifyRes
                .json()
                .catch(() => ({}))) as { error?: string };
              setDeviceLockNotice(
                verifyPayload.error ??
                  "تم تسجيل خروجك تلقائياً لأن هذا الحساب مرتبط بجهاز آخر. إذا غيّرت جهازك تواصل مع المنسق لفك الارتباط."
              );
              await setExplicitSignOutFlag(true);
              await supabase.auth
                .signOut({ scope: "local" })
                .catch(() => undefined);
              await clearSupabaseAuthStorage().catch(() => undefined);
              setUserId(null);
              setUserEmail(null);
              setAcademicId(null);
              setMustChangePassword(false);
              setUserProfile(null);
              setAllProfiles([]);
              router.replace("/login");
              return;
            }
          }
        } catch {
          // عند انقطاع الشبكة العارض لا نقطع الجلسة المحلية لضمان عمل وضع الأوفلاين
        }
      }

      await setExplicitSignOutFlag(false);
      setIsDemoMode(false);
      setUserId(user.id);
      setUserEmail(user.email ?? null);
      const userMeta = (user.user_metadata ?? {}) as {
        academic_id?: string;
        must_change_password?: boolean;
      };
      setMustChangePassword(userMeta.must_change_password === true);
      setAcademicId(
        typeof userMeta.academic_id === "string" && userMeta.academic_id
          ? userMeta.academic_id
          : null
      );

      const { data: existingProfile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      let resolvedProfile = existingProfile as Profile | null;
      if (!resolvedProfile) {
        const inferredRole: UserRole =
          (user.email ?? "").toLowerCase() === PRIMARY_ADMIN_EMAIL
            ? "admin"
            : "student";
        const meta = (user.user_metadata ?? {}) as {
          full_name?: string;
          student_group?: string;
        };
        const inferredGroup: StudentGroup =
          meta.student_group === "B" ? "B" : "A";
        const { data: createdProfile } = await supabase
          .from("profiles")
          .upsert(
            {
              id: user.id,
              email: user.email ?? "",
              full_name: meta.full_name ?? "",
              role: inferredRole,
              student_group: inferredGroup,
            },
            { onConflict: "id" }
          )
          .select()
          .single();
        resolvedProfile = (createdProfile as Profile | null) ?? {
          id: user.id,
          email: user.email ?? "",
          full_name: meta.full_name ?? "",
          role: inferredRole,
          student_group: inferredGroup,
          created_at: new Date().toISOString(),
        };
      }
      setUserProfile(resolvedProfile);

      const [
        coursesRes,
        lecturesRes,
        assignmentsRes,
        resourcesRes,
        notesRes,
        sessionsRes,
        gradesRes,
        weeklyRes,
        aiRes,
        allProfilesRes,
        aiConvsRes,
        aiMsgsRes,
        announcementsRes,
        examsRes,
        studentNotificationsRes,
        sharedSummariesRes,
      ] = await Promise.all([
        supabase.from("courses").select("*").order("created_at", { ascending: true }),
        supabase.from("lectures").select("*").order("day_of_week").order("start_time"),
        supabase.from("assignments").select("*").order("due_date", { ascending: true }),
        supabase.from("resources").select("*").order("created_at", { ascending: false }),
        supabase.from("notes").select("*").order("updated_at", { ascending: false }),
        supabase
          .from("study_sessions")
          .select("*")
          .order("started_at", { ascending: false }),
        supabase.from("course_grades").select("*").order("created_at", { ascending: true }),
        supabase
          .from("weekly_schedule")
          .select("*")
          .order("day_of_week")
          .order("start_time"),
        supabase
          .from("ai_settings")
          .select("provider, model, api_key")
          .maybeSingle(),
        resolvedProfile.role === "admin"
          ? supabase
              .from("profiles")
              .select("*")
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [] }),
        supabase
          .from("ai_conversations")
          .select("*")
          .order("updated_at", { ascending: false }),
        supabase
          .from("ai_messages")
          .select("*")
          .order("created_at", { ascending: true }),
        supabase
          .from("announcements")
          .select("*")
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase.from("exams").select("*").order("exam_date", { ascending: true }),
        supabase
          .from("student_notifications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50)
          .then((res) => (res.error ? { data: [] } : res)),
        supabase
          .from("shared_summaries")
          .select("*")
          .order("created_at", { ascending: false })
          .then((res) => (res.error ? { data: [] } : res)),
      ]);

      setAllProfiles((allProfilesRes.data as Profile[]) ?? []);

      setCourses((coursesRes.data as Course[]) ?? []);
      setLectures(
        ((lecturesRes.data as Lecture[]) ?? []).map((l) => ({
          ...l,
          attachments: Array.isArray(l.attachments) ? l.attachments : [],
        }))
      );

      const loadedAssignments = (assignmentsRes.data as Assignment[]) ?? [];
      const { normalized, changedIds } = normalizeAssignmentsOverdue(loadedAssignments);
      setAssignments(normalized);

      if (changedIds.length > 0) {
        await supabase
          .from("assignments")
          .update({ status: "overdue" })
          .in("id", changedIds);
      }

      setResources((resourcesRes.data as Resource[]) ?? []);
      setNotes(
        ((notesRes.data as Note[]) ?? []).map((n) => ({
          ...n,
          attachments: Array.isArray(n.attachments) ? n.attachments : [],
        }))
      );
      setStudySessions((sessionsRes.data as StudySession[]) ?? []);
      setCourseGrades((gradesRes.data as CourseGrade[]) ?? []);
      const nextWeekly = ((weeklyRes.data as WeeklyScheduleItem[]) ?? []).map((w) => ({
        ...w,
        group_name: w.group_name || "all",
      }));
      const nextAnnouncements = (announcementsRes.data as Announcement[]) ?? [];
      const nextExams = (examsRes.data as Exam[]) ?? [];
      const nextStudentNotifications =
        (studentNotificationsRes.data as StudentNotification[]) ?? [];
      const nextConvs = (aiConvsRes.data as AiConversation[]) ?? [];
      const nextMsgs = ((aiMsgsRes.data as AiMessage[]) ?? []).map((m) => ({
        ...m,
        attachments: Array.isArray(m.attachments) ? m.attachments : [],
      }));
      const nextCourses = (coursesRes.data as Course[]) ?? [];
      const nextLectures = ((lecturesRes.data as Lecture[]) ?? []).map((l) => ({
        ...l,
        attachments: Array.isArray(l.attachments) ? l.attachments : [],
      }));
      const nextResources = (resourcesRes.data as Resource[]) ?? [];
      const nextNotes = ((notesRes.data as Note[]) ?? []).map((n) => ({
        ...n,
        attachments: Array.isArray(n.attachments) ? n.attachments : [],
      }));
      const nextSessions = (sessionsRes.data as StudySession[]) ?? [];
      const nextGrades = (gradesRes.data as CourseGrade[]) ?? [];
      const nextProfiles = (allProfilesRes.data as Profile[]) ?? [];

      setWeeklySchedule(nextWeekly);
      setAnnouncements(nextAnnouncements);
      setExams(nextExams);
      setAllStudentNotifications(nextStudentNotifications);
      setAiConversations(nextConvs);
      setAiMessages(nextMsgs);
      setSharedSummaries((sharedSummariesRes.data as SharedSummary[]) ?? []);

      const syncedAt = new Date().toISOString();
      const snapshot: OfflineDataSnapshot = {
        userKey: "supabase-user",
        user_profile: resolvedProfile,
        all_profiles: nextProfiles,
        courses: nextCourses,
        lectures: nextLectures,
        assignments: normalized,
        resources: nextResources,
        notes: nextNotes,
        study_sessions: nextSessions,
        course_grades: nextGrades,
        weekly_schedule: nextWeekly,
        announcements: nextAnnouncements,
        exams: nextExams,
        student_notifications: nextStudentNotifications,
        ai_conversations: nextConvs,
        ai_messages: nextMsgs,
        synced_at: syncedAt,
      };
      await saveOfflineSnapshot(snapshot);
      setLastSyncedAt(syncedAt);
      const bytes = await estimateOfflineStorageBytes();
      setOfflineStorageBytes(bytes);

      if (aiRes.data) {
        const providerRaw = aiRes.data.provider;
        const provider: AiProvider =
          providerRaw === "openrouter" || providerRaw === "groq"
            ? providerRaw
            : "gemini";
        const synced: AiSettings = {
          provider,
          model: aiRes.data.model || getDefaultAiSettings(provider).model,
          apiKey: aiRes.data.api_key || "",
        };
        saveAiSettings(synced);
        setAiSettings(synced);
      } else {
        setAiSettings(loadAiSettings());
      }
    } catch {
      const snap = await loadOfflineSnapshot("supabase-user");
      if (snap) {
        if (snap.user_profile) {
          setUserId(snap.user_profile.id);
          setUserEmail(snap.user_profile.email);
          setUserProfile(snap.user_profile);
        }
        setAllProfiles(snap.all_profiles ?? []);
        setCourses(snap.courses ?? []);
        setLectures(snap.lectures ?? []);
        setAssignments(normalizeAssignmentsOverdue(snap.assignments ?? []).normalized);
        setResources(snap.resources ?? []);
        setNotes(snap.notes ?? []);
        setStudySessions(snap.study_sessions ?? []);
        setCourseGrades(snap.course_grades ?? []);
        setWeeklySchedule(snap.weekly_schedule ?? []);
        setAnnouncements(snap.announcements ?? []);
        setExams(snap.exams ?? []);
        setAllStudentNotifications(snap.student_notifications ?? []);
        setAiConversations(snap.ai_conversations ?? []);
        setAiMessages(snap.ai_messages ?? []);
        setLastSyncedAt(snap.synced_at);
      }
    } finally {
      setIsLoading(false);
    }
  }, [router, saveDemoStore, supabase, supabaseReady]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshAll();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshAll]);

  // فحص دوري كل دقيقة لتحويل التكاليف المتجاوزة للوقت تلقائياً إلى "متأخر"
  useEffect(() => {
    const timer = window.setInterval(async () => {
      setAssignments((prev) => {
        const { normalized, changedIds } = normalizeAssignmentsOverdue(prev);
        if (changedIds.length === 0) return prev;
        if (supabaseReady && supabase && userId) {
          void supabase
            .from("assignments")
            .update({ status: "overdue" })
            .in("id", changedIds);
        } else {
          persistDemoPatch({ assignments: normalized });
        }
        return normalized;
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [persistDemoPatch, supabase, supabaseReady, userId]);

  // --- CRUD: المواد الدراسية ---
  const addCourse = useCallback(
    async (input: Omit<Course, "id" | "created_at" | "user_id">) => {
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("courses")
          .insert({ ...input, user_id: userId })
          .select()
          .single();
        if (error) throw error;
        const created = data as Course;
        setCourses((prev) => [...prev, created]);
        return created;
      }
      const created: Course = {
        ...input,
        id: generateId(),
        user_id: userId ?? "demo-student",
        created_at: new Date().toISOString(),
      };
      setCourses((prev) => {
        const next = [...prev, created];
        persistDemoPatch({ courses: next });
        return next;
      });
      return created;
    },
    [persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateCourse = useCallback(
    async (id: string, updates: Partial<Course>) => {
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("courses")
          .update(updates)
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        setCourses((prev) => prev.map((c) => (c.id === id ? (data as Course) : c)));
        return;
      }
      setCourses((prev) => {
        const next = prev.map((c) => (c.id === id ? { ...c, ...updates } : c));
        persistDemoPatch({ courses: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const deleteCourse = useCallback(
    async (id: string) => {
      if (supabaseReady && supabase) {
        const { error } = await supabase.from("courses").delete().eq("id", id);
        if (error) throw error;
      }
      setCourses((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (!supabaseReady) persistDemoPatch({ courses: next });
        return next;
      });
      setLectures((prev) => {
        const next = prev.filter((l) => l.course_id !== id);
        if (!supabaseReady) persistDemoPatch({ lectures: next });
        return next;
      });
      setAssignments((prev) => {
        const next = prev.filter((a) => a.course_id !== id);
        if (!supabaseReady) persistDemoPatch({ assignments: next });
        return next;
      });
      setResources((prev) => {
        const next = prev.filter((r) => r.course_id !== id);
        if (!supabaseReady) persistDemoPatch({ resources: next });
        return next;
      });
      setNotes((prev) => {
        const next = prev.filter((n) => n.course_id !== id);
        if (!supabaseReady) persistDemoPatch({ notes: next });
        return next;
      });
      setCourseGrades((prev) => {
        const next = prev.filter((g) => g.course_id !== id);
        if (!supabaseReady) persistDemoPatch({ course_grades: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const importSemester8Courses = useCallback(async () => {
    const existingNames = new Set(courses.map((c) => c.name.trim()));
    const toInsert = SEMESTER_8_COURSES.filter(
      (c) => !existingNames.has(c.name.trim())
    );
    const skipped = SEMESTER_8_COURSES.length - toInsert.length;

    if (toInsert.length === 0) {
      return { added: 0, skipped };
    }

    if (supabaseReady && supabase && userId) {
      const payload = toInsert.map((c) => ({ ...c, user_id: userId }));
      const { data, error } = await supabase.from("courses").insert(payload).select();
      if (error) throw error;
      const inserted = (data as Course[]) ?? [];
      setCourses((prev) => [...prev, ...inserted]);
      return { added: inserted.length, skipped };
    }

    const nowIso = new Date().toISOString();
    const createdList: Course[] = toInsert.map((c) => ({
      ...c,
      id: generateId(),
      user_id: userId ?? "demo-admin",
      created_at: nowIso,
    }));
    setCourses((prev) => {
      const next = [...prev, ...createdList];
      persistDemoPatch({ courses: next });
      return next;
    });
    return { added: createdList.length, skipped };
  }, [courses, persistDemoPatch, supabase, supabaseReady, userId]);

  // --- CRUD: المحاضرات ---
  const addLecture = useCallback(
    async (input: Omit<Lecture, "id" | "created_at" | "user_id">) => {
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("lectures")
          .insert({ ...input, user_id: userId })
          .select()
          .single();
        if (error) throw error;
        const created = data as Lecture;
        setLectures((prev) => [...prev, created]);
        return created;
      }
      const created: Lecture = {
        ...input,
        id: generateId(),
        user_id: userId ?? "demo-student",
        created_at: new Date().toISOString(),
      };
      setLectures((prev) => {
        const next = [...prev, created];
        persistDemoPatch({ lectures: next });
        return next;
      });
      return created;
    },
    [persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateLecture = useCallback(
    async (id: string, updates: Partial<Lecture>) => {
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("lectures")
          .update(updates)
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        setLectures((prev) => prev.map((l) => (l.id === id ? (data as Lecture) : l)));
        return;
      }
      setLectures((prev) => {
        const next = prev.map((l) => (l.id === id ? { ...l, ...updates } : l));
        persistDemoPatch({ lectures: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const deleteLecture = useCallback(
    async (id: string) => {
      if (supabaseReady && supabase) {
        const { error } = await supabase.from("lectures").delete().eq("id", id);
        if (error) throw error;
      }
      setLectures((prev) => {
        const next = prev.filter((l) => l.id !== id);
        if (!supabaseReady) persistDemoPatch({ lectures: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  // --- CRUD: التكاليف والمهام ---
  const addAssignment = useCallback(
    async (input: Omit<Assignment, "id" | "created_at" | "user_id">) => {
      const effectiveStatus = resolveEffectiveStatus({
        ...input,
        id: "",
        created_at: "",
      });
      const payload = {
        ...input,
        status: effectiveStatus,
        completed_at: effectiveStatus === "completed" ? new Date().toISOString() : null,
      };
      const applyLocalCreate = async () => {
        const created: Assignment = {
          ...payload,
          id: generateId(),
          user_id: userId ?? "demo-student",
          created_at: new Date().toISOString(),
        };
        setAssignments((prev) => {
          const next = [...prev, created];
          if (!supabaseReady) persistDemoPatch({ assignments: next });
          return next;
        });
        if (supabaseReady) {
          await enqueueOfflineOp({
            id: generateId(),
            entity: "assignment",
            action: "create",
            recordId: created.id,
            payload: { ...payload, user_id: userId },
            createdAt: new Date().toISOString(),
          });
          setPendingSyncCount((c) => c + 1);
        }
        return created;
      };

      if (supabaseReady && supabase && userId && !isOfflineActive) {
        try {
          const { data, error } = await supabase
            .from("assignments")
            .insert({ ...payload, user_id: userId })
            .select()
            .single();
          if (error) throw error;
          const created = data as Assignment;
          setAssignments((prev) => [...prev, created]);
          return created;
        } catch (err) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            return applyLocalCreate();
          }
          throw err;
        }
      }
      return applyLocalCreate();
    },
    [isOfflineActive, persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateAssignment = useCallback(
    async (id: string, updates: Partial<Assignment>) => {
      const target = assignments.find((a) => a.id === id);
      const merged = { ...(target ?? ({} as Assignment)), ...updates };
      const effectiveStatus = resolveEffectiveStatus(merged);
      const finalUpdates: Partial<Assignment> = {
        ...updates,
        status: effectiveStatus,
        completed_at:
          effectiveStatus === "completed"
            ? updates.completed_at ?? new Date().toISOString()
            : null,
      };

      const applyLocalUpdate = async () => {
        setAssignments((prev) => {
          const next = prev.map((a) => (a.id === id ? { ...a, ...finalUpdates } : a));
          if (!supabaseReady) persistDemoPatch({ assignments: next });
          return next;
        });
        if (supabaseReady) {
          await enqueueOfflineOp({
            id: generateId(),
            entity: "assignment",
            action: "update",
            recordId: id,
            payload: finalUpdates as Record<string, unknown>,
            createdAt: new Date().toISOString(),
          });
          setPendingSyncCount((c) => c + 1);
        }
      };

      if (supabaseReady && supabase && !isOfflineActive) {
        try {
          const { data, error } = await supabase
            .from("assignments")
            .update(finalUpdates)
            .eq("id", id)
            .select()
            .single();
          if (error) throw error;
          setAssignments((prev) => prev.map((a) => (a.id === id ? (data as Assignment) : a)));
          return;
        } catch (err) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            await applyLocalUpdate();
            return;
          }
          throw err;
        }
      }
      await applyLocalUpdate();
    },
    [assignments, isOfflineActive, persistDemoPatch, supabase, supabaseReady]
  );

  const deleteAssignment = useCallback(
    async (id: string) => {
      const applyLocalDelete = async () => {
        setAssignments((prev) => {
          const next = prev.filter((a) => a.id !== id);
          if (!supabaseReady) persistDemoPatch({ assignments: next });
          return next;
        });
        if (supabaseReady) {
          await enqueueOfflineOp({
            id: generateId(),
            entity: "assignment",
            action: "delete",
            recordId: id,
            payload: {},
            createdAt: new Date().toISOString(),
          });
          setPendingSyncCount((c) => c + 1);
        }
      };

      if (supabaseReady && supabase && !isOfflineActive) {
        try {
          const { error } = await supabase.from("assignments").delete().eq("id", id);
          if (error) throw error;
          setAssignments((prev) => prev.filter((a) => a.id !== id));
          return;
        } catch (err) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            await applyLocalDelete();
            return;
          }
          throw err;
        }
      }
      await applyLocalDelete();
    },
    [isOfflineActive, persistDemoPatch, supabase, supabaseReady]
  );

  const isAdmin = userProfile?.role === "admin";
  const studentGroup: StudentGroup = userProfile?.student_group ?? "A";

  // --- CRUD: المراجع والملفات ---
  const addResourceFile = useCallback(
    async (params: {
      course_id: string;
      title: string;
      category: Resource["category"];
      file: File;
      is_official?: boolean;
    }) => {
      const { course_id, title, category, file } = params;
      const officialFlag = isAdmin && Boolean(params.is_official);
      if (supabaseReady && supabase && userId) {
        const safeExt = file.name.split(".").pop() ?? "bin";
        const filePath = `${userId}/${generateId()}.${safeExt}`;
        const { error: uploadError } = await supabase.storage
          .from("resources")
          .upload(filePath, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type || undefined,
          });
        if (uploadError) throw uploadError;

        const { data, error } = await supabase
          .from("resources")
          .insert({
            user_id: userId,
            course_id,
            title,
            category,
            source_type: "file",
            is_official: officialFlag,
            file_path: filePath,
            file_name: file.name,
            file_size: file.size,
            mime_type: file.type || "application/octet-stream",
          })
          .select()
          .single();
        if (error) throw error;
        const created = data as Resource;
        setResources((prev) => [created, ...prev]);
        return created;
      }

      const blobUrl = URL.createObjectURL(file);
      const created: Resource = {
        id: generateId(),
        user_id: userId ?? "demo-student",
        course_id,
        title,
        category,
        source_type: "file",
        is_official: officialFlag,
        file_name: file.name,
        file_size: file.size,
        mime_type: file.type || "application/octet-stream",
        local_blob_url: blobUrl,
        created_at: new Date().toISOString(),
      };
      setResources((prev) => {
        const next = [created, ...prev];
        persistDemoPatch({ resources: next });
        return next;
      });
      return created;
    },
    [isAdmin, persistDemoPatch, supabase, supabaseReady, userId]
  );

  const addResourceLink = useCallback(
    async (params: {
      course_id: string;
      title: string;
      category: Resource["category"];
      external_url: string;
      source_type?: "link" | "gdrive";
      is_official?: boolean;
    }) => {
      const sourceType = params.source_type ?? "link";
      const officialFlag = isAdmin && Boolean(params.is_official);
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("resources")
          .insert({
            user_id: userId,
            course_id: params.course_id,
            title: params.title,
            category: params.category,
            source_type: sourceType,
            is_official: officialFlag,
            external_url: params.external_url,
          })
          .select()
          .single();
        if (error) throw error;
        const created = data as Resource;
        setResources((prev) => [created, ...prev]);
        return created;
      }
      const created: Resource = {
        id: generateId(),
        user_id: userId ?? "demo-student",
        course_id: params.course_id,
        title: params.title,
        category: params.category,
        source_type: sourceType,
        is_official: officialFlag,
        external_url: params.external_url,
        created_at: new Date().toISOString(),
      };
      setResources((prev) => {
        const next = [created, ...prev];
        persistDemoPatch({ resources: next });
        return next;
      });
      return created;
    },
    [isAdmin, persistDemoPatch, supabase, supabaseReady, userId]
  );

  const getResourcePreviewUrl = useCallback(
    async (resource: Resource) => {
      if (resource.source_type === "link" || resource.source_type === "gdrive") {
        return resource.external_url ?? null;
      }
      if (resource.local_blob_url) {
        return resource.local_blob_url;
      }
      if (supabaseReady && supabase && resource.file_path) {
        const { data, error } = await supabase.storage
          .from("resources")
          .createSignedUrl(resource.file_path, 3600);
        if (error) return null;
        return data.signedUrl;
      }
      return null;
    },
    [supabase, supabaseReady]
  );

  const deleteResource = useCallback(
    async (resource: Resource) => {
      if (supabaseReady && supabase) {
        if (resource.source_type === "file" && resource.file_path) {
          await supabase.storage.from("resources").remove([resource.file_path]);
        }
        const { error } = await supabase.from("resources").delete().eq("id", resource.id);
        if (error) throw error;
      }
      setResources((prev) => {
        const next = prev.filter((r) => r.id !== resource.id);
        if (!supabaseReady) persistDemoPatch({ resources: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  // --- CRUD: الملاحظات الذكية (مع دعم قائمة المزامنة بدون إنترنت) ---
  const addNote = useCallback(
    async (input: Omit<Note, "id" | "created_at" | "updated_at" | "user_id">) => {
      const nowIso = new Date().toISOString();
      const applyLocalCreate = async () => {
        const created: Note = {
          ...input,
          id: generateId(),
          user_id: userId ?? "demo-student",
          created_at: nowIso,
          updated_at: nowIso,
        };
        setNotes((prev) => {
          const next = [created, ...prev];
          if (!supabaseReady) persistDemoPatch({ notes: next });
          return next;
        });
        if (supabaseReady) {
          await enqueueOfflineOp({
            id: generateId(),
            entity: "note",
            action: "create",
            recordId: created.id,
            payload: { ...input, user_id: userId },
            createdAt: nowIso,
          });
          setPendingSyncCount((c) => c + 1);
        }
        return created;
      };

      if (supabaseReady && supabase && userId && !isOfflineActive) {
        try {
          const { data, error } = await supabase
            .from("notes")
            .insert({ ...input, user_id: userId })
            .select()
            .single();
          if (error) throw error;
          const created = data as Note;
          setNotes((prev) => [created, ...prev]);
          return created;
        } catch (err) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            return applyLocalCreate();
          }
          throw err;
        }
      }
      return applyLocalCreate();
    },
    [isOfflineActive, persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateNote = useCallback(
    async (id: string, updates: Partial<Note>) => {
      const nowIso = new Date().toISOString();
      const applyLocalUpdate = async () => {
        setNotes((prev) => {
          const next = prev.map((n) =>
            n.id === id ? { ...n, ...updates, updated_at: nowIso } : n
          );
          if (!supabaseReady) persistDemoPatch({ notes: next });
          return next;
        });
        if (supabaseReady) {
          await enqueueOfflineOp({
            id: generateId(),
            entity: "note",
            action: "update",
            recordId: id,
            payload: { ...updates, updated_at: nowIso } as Record<string, unknown>,
            createdAt: nowIso,
          });
          setPendingSyncCount((c) => c + 1);
        }
      };

      if (supabaseReady && supabase && !isOfflineActive) {
        try {
          const { data, error } = await supabase
            .from("notes")
            .update({ ...updates, updated_at: nowIso })
            .eq("id", id)
            .select()
            .single();
          if (error) throw error;
          setNotes((prev) => prev.map((n) => (n.id === id ? (data as Note) : n)));
          return;
        } catch (err) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            await applyLocalUpdate();
            return;
          }
          throw err;
        }
      }
      await applyLocalUpdate();
    },
    [isOfflineActive, persistDemoPatch, supabase, supabaseReady]
  );

  const deleteNote = useCallback(
    async (id: string) => {
      const applyLocalDelete = async () => {
        setNotes((prev) => {
          const next = prev.filter((n) => n.id !== id);
          if (!supabaseReady) persistDemoPatch({ notes: next });
          return next;
        });
        if (supabaseReady) {
          await enqueueOfflineOp({
            id: generateId(),
            entity: "note",
            action: "delete",
            recordId: id,
            payload: {},
            createdAt: new Date().toISOString(),
          });
          setPendingSyncCount((c) => c + 1);
        }
      };

      if (supabaseReady && supabase && !isOfflineActive) {
        try {
          const { error } = await supabase.from("notes").delete().eq("id", id);
          if (error) throw error;
          setNotes((prev) => prev.filter((n) => n.id !== id));
          return;
        } catch (err) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            await applyLocalDelete();
            return;
          }
          throw err;
        }
      }
      await applyLocalDelete();
    },
    [isOfflineActive, persistDemoPatch, supabase, supabaseReady]
  );

  // --- وسائط الملاحظات (الصور والتسجيلات الصوتية) ---
  const uploadNoteMedia = useCallback(
    async (
      file: File | Blob,
      meta: { type: "image" | "audio"; name: string; duration?: number; mimeType?: string }
    ): Promise<NoteAttachment> => {
      const id = generateId();
      const resolvedMime =
        meta.mimeType ||
        file.type ||
        (meta.type === "audio" ? "audio/webm" : "image/jpeg");
      const rawExt =
        meta.name.split(".").pop()?.toLowerCase() ||
        resolvedMime.split("/").pop()?.split(";")[0] ||
        (meta.type === "audio" ? "webm" : "jpg");
      const cleanExt = rawExt.replace(/[^a-z0-9]/g, "") || "bin";

      if (supabaseReady && supabase && userId) {
        const filePath = `${userId}/${meta.type}/${id}.${cleanExt}`;
        const { error: uploadError } = await supabase.storage
          .from("notes-media")
          .upload(filePath, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: resolvedMime,
          });
        if (uploadError) throw uploadError;

        return {
          id,
          type: meta.type,
          path: filePath,
          name: meta.name,
          mime_type: resolvedMime,
          duration: meta.duration,
          size: file.size,
        };
      }

      let localUrl = "";
      try {
        if (file.size <= 3_500_000) {
          localUrl = await blobToDataUrl(file);
        } else {
          localUrl = URL.createObjectURL(file);
        }
      } catch {
        localUrl = URL.createObjectURL(file);
      }

      return {
        id,
        type: meta.type,
        path: `demo-${meta.type}/${id}.${cleanExt}`,
        name: meta.name,
        mime_type: resolvedMime,
        duration: meta.duration,
        size: file.size,
        local_url: localUrl,
      };
    },
    [supabase, supabaseReady, userId]
  );

  const getNoteMediaUrl = useCallback(
    async (attachment: NoteAttachment): Promise<string | null> => {
      if (attachment.local_url) return attachment.local_url;
      if (supabaseReady && supabase && attachment.path) {
        const { data, error } = await supabase.storage
          .from("notes-media")
          .createSignedUrl(attachment.path, 3600);
        if (error) return null;
        return data.signedUrl;
      }
      return null;
    },
    [supabase, supabaseReady]
  );

  const deleteNoteMedia = useCallback(
    async (path: string) => {
      if (
        supabaseReady &&
        supabase &&
        path &&
        !path.startsWith("demo-") &&
        !path.startsWith("data:")
      ) {
        await supabase.storage.from("notes-media").remove([path]);
      }
    },
    [supabase, supabaseReady]
  );

  // --- محادثات ورسائل المساعد الذكي ---
  const createAiConversation = useCallback(
    async (input?: {
      title?: string;
      course_id?: string | null;
      note_id?: string | null;
      model?: string;
    }): Promise<AiConversation> => {
      const nowIso = new Date().toISOString();
      const title = input?.title?.trim() || "محادثة جديدة";
      const model = input?.model || aiSettings.model || "gemini-2.5-flash";

      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("ai_conversations")
          .insert({
            user_id: userId,
            title,
            course_id: input?.course_id || null,
            note_id: input?.note_id || null,
            model,
          })
          .select()
          .single();
        if (error) throw error;
        const created = data as AiConversation;
        setAiConversations((prev) => [created, ...prev]);
        return created;
      }

      const created: AiConversation = {
        id: generateId(),
        user_id: userId ?? "demo-student",
        title,
        course_id: input?.course_id || null,
        note_id: input?.note_id || null,
        model,
        created_at: nowIso,
        updated_at: nowIso,
      };
      setAiConversations((prev) => {
        const next = [created, ...prev];
        persistDemoPatch({ ai_conversations: next });
        return next;
      });
      return created;
    },
    [aiSettings.model, persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateAiConversation = useCallback(
    async (id: string, updates: Partial<AiConversation>) => {
      const nowIso = new Date().toISOString();
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("ai_conversations")
          .update({ ...updates, updated_at: nowIso })
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        setAiConversations((prev) =>
          prev.map((c) => (c.id === id ? (data as AiConversation) : c))
        );
        return;
      }
      setAiConversations((prev) => {
        const next = prev.map((c) =>
          c.id === id ? { ...c, ...updates, updated_at: nowIso } : c
        );
        persistDemoPatch({ ai_conversations: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const deleteAiConversation = useCallback(
    async (id: string) => {
      if (supabaseReady && supabase) {
        const { error } = await supabase
          .from("ai_conversations")
          .delete()
          .eq("id", id);
        if (error) throw error;
      }
      setAiConversations((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (!supabaseReady) persistDemoPatch({ ai_conversations: next });
        return next;
      });
      setAiMessages((prev) => {
        const next = prev.filter((m) => m.conversation_id !== id);
        if (!supabaseReady) persistDemoPatch({ ai_messages: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const appendAiMessage = useCallback(
    async (input: {
      conversation_id: string;
      role: "user" | "assistant";
      content: string;
      attachments?: NoteAttachment[];
    }): Promise<AiMessage> => {
      const nowIso = new Date().toISOString();
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("ai_messages")
          .insert({
            conversation_id: input.conversation_id,
            user_id: userId,
            role: input.role,
            content: input.content,
            attachments: input.attachments ?? [],
          })
          .select()
          .single();
        if (error) throw error;
        await supabase
          .from("ai_conversations")
          .update({ updated_at: nowIso })
          .eq("id", input.conversation_id);
        const created = data as AiMessage;
        setAiMessages((prev) => [...prev, created]);
        setAiConversations((prev) =>
          prev.map((c) =>
            c.id === input.conversation_id ? { ...c, updated_at: nowIso } : c
          )
        );
        return created;
      }

      const created: AiMessage = {
        id: generateId(),
        conversation_id: input.conversation_id,
        user_id: userId ?? "demo-student",
        role: input.role,
        content: input.content,
        attachments: input.attachments ?? [],
        created_at: nowIso,
      };
      setAiMessages((prev) => {
        const next = [...prev, created];
        persistDemoPatch({ ai_messages: next });
        return next;
      });
      setAiConversations((prev) => {
        const next = prev.map((c) =>
          c.id === input.conversation_id ? { ...c, updated_at: nowIso } : c
        );
        persistDemoPatch({ ai_conversations: next });
        return next;
      });
      return created;
    },
    [persistDemoPatch, supabase, supabaseReady, userId]
  );

  // --- جلسات المذاكرة (Pomodoro) ---
  const addStudySession = useCallback(
    async (input: Omit<StudySession, "id" | "created_at" | "user_id">) => {
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("study_sessions")
          .insert({ ...input, user_id: userId })
          .select()
          .single();
        if (error) throw error;
        const created = data as StudySession;
        setStudySessions((prev) => [created, ...prev]);
        return created;
      }
      const created: StudySession = {
        ...input,
        id: generateId(),
        user_id: userId ?? "demo-student",
        created_at: new Date().toISOString(),
      };
      setStudySessions((prev) => {
        const next = [created, ...prev];
        persistDemoPatch({ study_sessions: next });
        return next;
      });
      return created;
    },
    [persistDemoPatch, supabase, supabaseReady, userId]
  );

  // --- الدرجات والمعدل ---
  const upsertCourseGrade = useCallback(
    async (
      input: Omit<CourseGrade, "id" | "created_at" | "updated_at" | "user_id">
    ) => {
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("course_grades")
          .upsert(
            { ...input, user_id: userId },
            { onConflict: "user_id,course_id" }
          )
          .select()
          .single();
        if (error) throw error;
        const saved = data as CourseGrade;
        setCourseGrades((prev) => {
          const exists = prev.some((g) => g.course_id === saved.course_id);
          return exists
            ? prev.map((g) => (g.course_id === saved.course_id ? saved : g))
            : [...prev, saved];
        });
        return saved;
      }

      const nowIso = new Date().toISOString();
      let savedGrade: CourseGrade | null = null;
      setCourseGrades((prev) => {
        const existing = prev.find((g) => g.course_id === input.course_id);
        if (existing) {
          savedGrade = { ...existing, ...input, updated_at: nowIso };
          const next = prev.map((g) =>
            g.course_id === input.course_id ? savedGrade! : g
          );
          persistDemoPatch({ course_grades: next });
          return next;
        }
        savedGrade = {
          ...input,
          id: generateId(),
          user_id: userId ?? "demo-student",
          created_at: nowIso,
          updated_at: nowIso,
        };
        const next = [...prev, savedGrade];
        persistDemoPatch({ course_grades: next });
        return next;
      });
      return savedGrade;
    },
    [persistDemoPatch, supabase, supabaseReady, userId]
  );

  // --- إعدادات الذكاء الاصطناعي ---
  const saveUserAiSettings = useCallback(
    async (settings: AiSettings) => {
      saveAiSettings(settings);
      setAiSettings(settings);
      if (supabaseReady && supabase && userId) {
        const { error } = await supabase.from("ai_settings").upsert(
          {
            user_id: userId,
            provider: settings.provider,
            model: settings.model,
            api_key: settings.apiKey,
          },
          { onConflict: "user_id" }
        );
        if (error) {
          // تجاهل في حال عدم وجود الجدول أو عدم الاتصال
        }
      }
    },
    [supabase, supabaseReady, userId]
  );

  const clearUserAiSettings = useCallback(async () => {
    clearAiSettings();
    const defaults = getDefaultAiSettings();
    setAiSettings(defaults);
    if (supabaseReady && supabase && userId) {
      await supabase.from("ai_settings").delete().eq("user_id", userId);
    }
  }, [supabase, supabaseReady, userId]);

  // --- CRUD: الجدول الأسبوعي (weekly_schedule) ---
  const addWeeklyScheduleItem = useCallback(
    async (
      input: Omit<WeeklyScheduleItem, "id" | "created_at" | "updated_at" | "user_id">
    ) => {
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("weekly_schedule")
          .insert({ ...input, user_id: userId })
          .select()
          .single();
        if (error) throw error;
        const created = data as WeeklyScheduleItem;
        setWeeklySchedule((prev) => [...prev, created]);
        return created;
      }

      const nowIso = new Date().toISOString();
      const created: WeeklyScheduleItem = {
        ...input,
        id: generateId(),
        user_id: userId ?? "demo-student",
        created_at: nowIso,
        updated_at: nowIso,
      };
      setWeeklySchedule((prev) => {
        const next = [...prev, created];
        persistDemoPatch({ weekly_schedule: next });
        return next;
      });
      return created;
    },
    [persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateWeeklyScheduleItem = useCallback(
    async (id: string, updates: Partial<WeeklyScheduleItem>) => {
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("weekly_schedule")
          .update(updates)
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        setWeeklySchedule((prev) =>
          prev.map((item) => (item.id === id ? (data as WeeklyScheduleItem) : item))
        );
        return;
      }
      const nowIso = new Date().toISOString();
      setWeeklySchedule((prev) => {
        const next = prev.map((item) =>
          item.id === id ? { ...item, ...updates, updated_at: nowIso } : item
        );
        persistDemoPatch({ weekly_schedule: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const deleteWeeklyScheduleItem = useCallback(
    async (id: string) => {
      if (supabaseReady && supabase) {
        const { error } = await supabase.from("weekly_schedule").delete().eq("id", id);
        if (error) throw error;
      }
      setWeeklySchedule((prev) => {
        const next = prev.filter((item) => item.id !== id);
        if (!supabaseReady) persistDemoPatch({ weekly_schedule: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const importBatchSchedule = useCallback(
    async (mode: "A" | "B" | "full") => {
      const source =
        mode === "A"
          ? GROUP_A_DEFAULT_SCHEDULE
          : mode === "B"
            ? GROUP_B_DEFAULT_SCHEDULE
            : FULL_BATCH_SCHEDULE;

      const existingSignatures = new Set(weeklySchedule.map(scheduleSignature));
      const toInsert = source.filter(
        (item) => !existingSignatures.has(scheduleSignature(item))
      );
      const skipped = source.length - toInsert.length;

      if (toInsert.length === 0) {
        return { added: 0, skipped };
      }

      if (supabaseReady && supabase && userId) {
        const payload = toInsert.map((item) => ({ ...item, user_id: userId }));
        const { data, error } = await supabase
          .from("weekly_schedule")
          .insert(payload)
          .select();
        if (error) throw error;
        const inserted = (data as WeeklyScheduleItem[]) ?? [];
        setWeeklySchedule((prev) => [...prev, ...inserted]);
        return { added: inserted.length, skipped };
      }

      const nowIso = new Date().toISOString();
      const createdList: WeeklyScheduleItem[] = toInsert.map((item) => ({
        ...item,
        id: generateId(),
        user_id: userId ?? "demo-admin",
        created_at: nowIso,
        updated_at: nowIso,
      }));
      setWeeklySchedule((prev) => {
        const next = [...prev, ...createdList];
        persistDemoPatch({ weekly_schedule: next });
        return next;
      });
      return { added: createdList.length, skipped };
    },
    [persistDemoPatch, supabase, supabaseReady, userId, weeklySchedule]
  );

  const importGroupASchedule = useCallback(
    () => importBatchSchedule("A"),
    [importBatchSchedule]
  );

  const updateStudentGroup = useCallback(
    async (group: StudentGroup) => {
      setUserProfile((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, student_group: group };
        if (!supabaseReady) {
          persistDemoPatch({ demo_profile: updated });
        }
        return updated;
      });
      if (supabaseReady && supabase && userId && !isOfflineActive) {
        try {
          const { data, error } = await supabase
            .from("profiles")
            .update({ student_group: group })
            .eq("id", userId)
            .select()
            .single();
          if (!error && data) {
            setUserProfile(data as Profile);
          }
        } catch {
          // الإبقاء على التحديث المحلي إذا تعذر الوصول للسحابة مؤقتاً
        }
      }
    },
    [isOfflineActive, persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateFullName = useCallback(
    async (fullName: string) => {
      const cleaned = fullName.trim().replace(/\s+/g, " ");
      if (!cleaned) return;

      setUserProfile((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, full_name: cleaned };
        if (!supabaseReady) {
          persistDemoPatch({ demo_profile: updated });
        }
        return updated;
      });
      setAllProfiles((prev) => {
        const next = prev.map((p) =>
          p.id === userId ? { ...p, full_name: cleaned } : p
        );
        if (!supabaseReady) {
          persistDemoPatch({ demo_profiles: next });
        }
        return next;
      });

      if (supabaseReady && supabase && userId) {
        const { error: profileErr, data } = await supabase
          .from("profiles")
          .update({ full_name: cleaned })
          .eq("id", userId)
          .select()
          .single();
        if (profileErr) throw profileErr;

        const { error: authErr } = await supabase.auth.updateUser({
          data: { full_name: cleaned },
        });
        if (authErr) throw authErr;

        if (data) {
          setUserProfile(data as Profile);
        }
      }
    },
    [persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateUserRole = useCallback(
    async (targetUserId: string, role: UserRole) => {
      if (!isAdmin) return;
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("profiles")
          .update({ role })
          .eq("id", targetUserId)
          .select()
          .single();
        if (error) throw error;
        const updated = data as Profile;
        setAllProfiles((prev) =>
          prev.map((p) => (p.id === targetUserId ? updated : p))
        );
        return;
      }
      setAllProfiles((prev) => {
        const next = prev.map((p) =>
          p.id === targetUserId ? { ...p, role } : p
        );
        persistDemoPatch({ demo_profiles: next });
        return next;
      });
    },
    [isAdmin, persistDemoPatch, supabase, supabaseReady]
  );

  const removeProfileLocally = useCallback(
    (targetUserId: string) => {
      setAllProfiles((prev) => {
        const next = prev.filter((p) => p.id !== targetUserId);
        if (!supabaseReady) {
          persistDemoPatch({ demo_profiles: next });
        }
        return next;
      });
    },
    [persistDemoPatch, supabaseReady]
  );

  const setDemoRole = useCallback(
    (role: UserRole) => {
      if (supabaseReady) return;
      setUserProfile((prev) => {
        if (!prev) return prev;
        const updated: Profile = {
          ...prev,
          role,
          email: role === "admin" ? PRIMARY_ADMIN_EMAIL : "student@uniflow.demo",
          full_name:
            role === "admin" ? "أحمد حسين (مسؤول الدفعة)" : "طالب تجريبي",
        };
        setUserEmail(updated.email);
        persistDemoPatch({ demo_profile: updated });
        return updated;
      });
    },
    [persistDemoPatch, supabaseReady]
  );

  // --- بيانات تجريبية ---
  const seedDemoData = useCallback(async () => {
    const sample = createSampleDataset(userId ?? "demo-student");
    if (supabaseReady && supabase && userId) {
      await supabase.from("courses").insert(sample.courses);
      await supabase.from("lectures").insert(sample.lectures);
      await supabase.from("assignments").insert(sample.assignments);
      await supabase.from("resources").insert(sample.resources);
      await supabase.from("notes").insert(sample.notes);
      await supabase.from("study_sessions").insert(sample.study_sessions);
      await supabase.from("course_grades").insert(sample.course_grades);
      await refreshAll();
      return;
    }

    const { normalized } = normalizeAssignmentsOverdue(sample.assignments);
    setCourses((prev) => {
      const next = [...prev, ...sample.courses];
      persistDemoPatch({ courses: next });
      return next;
    });
    setLectures((prev) => {
      const next = [...prev, ...sample.lectures];
      persistDemoPatch({ lectures: next });
      return next;
    });
    setAssignments((prev) => {
      const next = [...prev, ...normalized];
      persistDemoPatch({ assignments: next });
      return next;
    });
    setResources((prev) => {
      const next = [...sample.resources, ...prev];
      persistDemoPatch({ resources: next });
      return next;
    });
    setNotes((prev) => {
      const next = [...sample.notes, ...prev];
      persistDemoPatch({ notes: next });
      return next;
    });
    setStudySessions((prev) => {
      const next = [...sample.study_sessions, ...prev];
      persistDemoPatch({ study_sessions: next });
      return next;
    });
    setCourseGrades((prev) => {
      const next = [...prev, ...sample.course_grades];
      persistDemoPatch({ course_grades: next });
      return next;
    });
  }, [persistDemoPatch, refreshAll, supabase, supabaseReady, userId]);

  // --- لوحة الإعلانات الرسمية (للمسؤول) ---
  const addAnnouncement = useCallback(
    async (
      input: Omit<Announcement, "id" | "created_at" | "updated_at" | "created_by">
    ) => {
      const nowIso = new Date().toISOString();
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("announcements")
          .insert({ ...input, created_by: userId })
          .select()
          .single();
        if (error) throw error;
        const created = data as Announcement;
        setAnnouncements((prev) => [created, ...prev]);
        return created;
      }
      const created: Announcement = {
        ...input,
        id: generateId(),
        created_by: userId ?? "demo-admin",
        created_at: nowIso,
        updated_at: nowIso,
      };
      setAnnouncements((prev) => {
        const next = [created, ...prev];
        persistDemoPatch({ announcements: next });
        return next;
      });
      return created;
    },
    [persistDemoPatch, supabase, supabaseReady, userId]
  );

  const updateAnnouncement = useCallback(
    async (id: string, updates: Partial<Announcement>) => {
      const nowIso = new Date().toISOString();
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("announcements")
          .update({ ...updates, updated_at: nowIso })
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        setAnnouncements((prev) =>
          prev.map((a) => (a.id === id ? (data as Announcement) : a))
        );
        return;
      }
      setAnnouncements((prev) => {
        const next = prev.map((a) =>
          a.id === id ? { ...a, ...updates, updated_at: nowIso } : a
        );
        persistDemoPatch({ announcements: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const deleteAnnouncement = useCallback(
    async (id: string) => {
      if (supabaseReady && supabase) {
        const { error } = await supabase.from("announcements").delete().eq("id", id);
        if (error) throw error;
      }
      setAnnouncements((prev) => {
        const next = prev.filter((a) => a.id !== id);
        if (!supabaseReady) persistDemoPatch({ announcements: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  // --- عدّاد الاختبارات (للمسؤول) ---
  const addExam = useCallback(
    async (input: Omit<Exam, "id" | "created_at" | "updated_at">) => {
      const nowIso = new Date().toISOString();
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("exams")
          .insert(input)
          .select()
          .single();
        if (error) throw error;
        const created = data as Exam;
        setExams((prev) =>
          [...prev, created].sort(
            (a, b) => new Date(a.exam_date).getTime() - new Date(b.exam_date).getTime()
          )
        );
        return created;
      }
      const created: Exam = {
        ...input,
        id: generateId(),
        created_at: nowIso,
        updated_at: nowIso,
      };
      setExams((prev) => {
        const next = [...prev, created].sort(
          (a, b) => new Date(a.exam_date).getTime() - new Date(b.exam_date).getTime()
        );
        persistDemoPatch({ exams: next });
        return next;
      });
      return created;
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const updateExam = useCallback(
    async (id: string, updates: Partial<Exam>) => {
      const nowIso = new Date().toISOString();
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("exams")
          .update({ ...updates, updated_at: nowIso })
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        setExams((prev) =>
          prev
            .map((ex) => (ex.id === id ? (data as Exam) : ex))
            .sort(
              (a, b) =>
                new Date(a.exam_date).getTime() - new Date(b.exam_date).getTime()
            )
        );
        return;
      }
      setExams((prev) => {
        const next = prev
          .map((ex) => (ex.id === id ? { ...ex, ...updates, updated_at: nowIso } : ex))
          .sort(
            (a, b) =>
              new Date(a.exam_date).getTime() - new Date(b.exam_date).getTime()
          );
        persistDemoPatch({ exams: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  const deleteExam = useCallback(
    async (id: string) => {
      if (supabaseReady && supabase) {
        const { error } = await supabase.from("exams").delete().eq("id", id);
        if (error) throw error;
      }
      setExams((prev) => {
        const next = prev.filter((ex) => ex.id !== id);
        if (!supabaseReady) persistDemoPatch({ exams: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  // --- إشعارات المذيع الذكي + المزامنة الفورية + جدولة إشعارات الجدول ---
  useEffect(() => {
    if (typeof window === "undefined") return;
    queueMicrotask(() => {
      try {
        const raw = window.localStorage.getItem(READ_NOTIFICATIONS_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setReadNotificationIds(parsed.filter((x) => typeof x === "string"));
        }
      } catch {
        // تجاهل
      }
    });
  }, []);

  const persistReadIds = useCallback((ids: string[]) => {
    try {
      window.localStorage.setItem(
        READ_NOTIFICATIONS_KEY,
        JSON.stringify(ids.slice(-200))
      );
    } catch {
      // تجاهل
    }
  }, []);

  const studentNotifications = useMemo(() => {
    if (isAdmin) return allStudentNotifications;
    return allStudentNotifications.filter(
      (n) => n.target_group === "all" || n.target_group === studentGroup
    );
  }, [allStudentNotifications, isAdmin, studentGroup]);

  const unreadNotificationsCount = useMemo(() => {
    if (studentNotifications.length === 0) return 0;
    const readSet = new Set(readNotificationIds);
    return studentNotifications.filter((n) => !readSet.has(n.id)).length;
  }, [readNotificationIds, studentNotifications]);

  const markNotificationRead = useCallback(
    (id: string) => {
      setReadNotificationIds((prev) => {
        if (prev.includes(id)) return prev;
        const next = [...prev, id];
        persistReadIds(next);
        return next;
      });
    },
    [persistReadIds]
  );

  const markAllNotificationsRead = useCallback(() => {
    const allIds = studentNotifications.map((n) => n.id);
    setReadNotificationIds((prev) => {
      const merged = Array.from(new Set([...prev, ...allIds]));
      persistReadIds(merged);
      return merged;
    });
  }, [persistReadIds, studentNotifications]);

  const sendStudentNotification = useCallback(
    async (
      input: Omit<StudentNotification, "id" | "created_at" | "created_by">
    ): Promise<StudentNotification | null> => {
      const nowIso = new Date().toISOString();
      if (supabaseReady && supabase && userId) {
        const { data, error } = await supabase
          .from("student_notifications")
          .insert({
            ...input,
            created_by: userId,
          })
          .select()
          .single();
        if (error) throw error;
        const created = data as StudentNotification;
        setAllStudentNotifications((prev) =>
          prev.some((n) => n.id === created.id) ? prev : [created, ...prev]
        );
        return created;
      }

      const created: StudentNotification = {
        ...input,
        id: generateId(),
        created_by: userId ?? "demo-admin",
        created_at: nowIso,
      };
      setAllStudentNotifications((prev) => {
        const next = [created, ...prev];
        persistDemoPatch({ student_notifications: next });
        return next;
      });
      if (isAdmin || created.target_group === "all" || created.target_group === studentGroup) {
        void sendImmediateNotification({
          title: created.title,
          body: created.body,
          channel: "broadcasts",
        });
      }
      return created;
    },
    [isAdmin, persistDemoPatch, studentGroup, supabase, supabaseReady, userId]
  );

  const deleteStudentNotification = useCallback(
    async (id: string) => {
      if (supabaseReady && supabase) {
        const { error } = await supabase
          .from("student_notifications")
          .delete()
          .eq("id", id);
        if (error) throw error;
      }
      setAllStudentNotifications((prev) => {
        const next = prev.filter((n) => n.id !== id);
        if (!supabaseReady) persistDemoPatch({ student_notifications: next });
        return next;
      });
    },
    [persistDemoPatch, supabase, supabaseReady]
  );

  // --- الدردشة العالمية: عداد غير المقروء، الكتم، وإشعارات Realtime ---
  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncPrefs = () => {
      setMutedChatRooms(getMutedChatRooms());
      setChatGlobalMutedStateInternal(getChatGlobalMuted());
    };
    queueMicrotask(() => {
      syncPrefs();
      setChatUnreadByRoom(getStoredChatUnreadCounts());
    });
    window.addEventListener("uniflow:chat-prefs-changed", syncPrefs);
    return () => {
      window.removeEventListener("uniflow:chat-prefs-changed", syncPrefs);
    };
  }, []);

  const unreadChatCount = useMemo(
    () =>
      chatUnreadByRoom.general +
      chatUnreadByRoom.group_a +
      chatUnreadByRoom.group_b,
    [chatUnreadByRoom]
  );

  const clearRoomUnread = useCallback((roomId: ChatRoomId) => {
    setChatUnreadByRoom((prev) => {
      if (prev[roomId] === 0) return prev;
      const next = { ...prev, [roomId]: 0 };
      saveChatUnreadCounts(next);
      return next;
    });
  }, []);

  const toggleMuteChatRoom = useCallback((roomId: ChatRoomId) => {
    setMutedChatRooms((prev) => {
      const next = prev.includes(roomId)
        ? prev.filter((id) => id !== roomId)
        : [...prev, roomId];
      persistMutedChatRooms(next);
      return next;
    });
  }, []);

  const setChatGlobalMutedState = useCallback((muted: boolean) => {
    setChatGlobalMutedStateInternal(muted);
    persistChatGlobalMuted(muted);
  }, []);

  useEffect(() => {
    if (!supabaseReady || !supabase || !userId || isOfflineActive) return;

    const ROOM_LABELS: Record<ChatRoomId, string> = {
      general: "عام للدفعة",
      group_a: "مجموعة A",
      group_b: "مجموعة B",
    };

    const channel = supabase
      .channel("uniflow-global-chat-notify")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
        },
        (payload) => {
          const incoming = payload.new as ChatMessage | undefined;
          if (!incoming?.id || !incoming.room_id) return;
          if (incoming.user_id === userId) return;

          const roomId = incoming.room_id;
          const isRoomOpen = activeChatRoomRef.current === roomId;
          const isMuted =
            chatGlobalMutedRef.current ||
            mutedChatRoomsRef.current.includes(roomId);

          if (isRoomOpen || isMuted) return;

          setChatUnreadByRoom((prev) => {
            const next = { ...prev, [roomId]: (prev[roomId] ?? 0) + 1 };
            saveChatUnreadCounts(next);
            return next;
          });

          const sender = incoming.sender_name?.trim() || "طالب في الدفعة";
          const snippet = incoming.content.replace(/\s+/g, " ").trim().slice(0, 90);
          setChatToast({
            roomId,
            senderName: sender,
            preview: snippet,
          });
          window.setTimeout(() => {
            setChatToast((cur) =>
              cur && cur.senderName === sender && cur.preview === snippet
                ? null
                : cur
            );
          }, 5000);

          void sendChatLocalNotification({
            title: `💬 رسالة جديدة في ${ROOM_LABELS[roomId] ?? "الدردشة"}`,
            body: `${sender}: ${snippet}`,
            roomId,
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isOfflineActive, supabase, supabaseReady, userId]);

  // --- بنك ملخصات الدفعة (shared_summaries) ---
  const pendingSharedSummariesCount = useMemo(
    () => sharedSummaries.filter((s) => s.status === "pending").length,
    [sharedSummaries]
  );

  const refreshSharedSummaries = useCallback(async () => {
    if (!supabaseReady || !supabase || isOfflineActive) return;
    const { data, error } = await supabase
      .from("shared_summaries")
      .select("*")
      .order("created_at", { ascending: false });
    if (!error && data) {
      setSharedSummaries(data as SharedSummary[]);
    }
  }, [isOfflineActive, supabase, supabaseReady]);

  const submitSharedSummary = useCallback(
    async (input: {
      course_name: string;
      title: string;
      content: string;
      image_url?: string | null;
    }): Promise<SharedSummary | null> => {
      if (!userId) return null;
      const authorName =
        userProfile?.full_name?.trim() ||
        userEmail?.split("@")[0] ||
        "طالب UniFlow";
      const targetStatus = isAdmin ? "approved" : "pending";
      const nowIso = new Date().toISOString();

      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("shared_summaries")
          .insert({
            user_id: userId,
            author_name: authorName,
            course_name: input.course_name,
            title: input.title,
            content: input.content,
            image_url: input.image_url ?? null,
            status: targetStatus,
          })
          .select()
          .single();
        if (error) throw error;
        const created = data as SharedSummary;
        setSharedSummaries((prev) => [created, ...prev]);
        return created;
      }

      const created: SharedSummary = {
        id: generateId(),
        user_id: userId,
        author_name: authorName,
        course_name: input.course_name,
        title: input.title,
        content: input.content,
        image_url: input.image_url ?? null,
        status: targetStatus,
        created_at: nowIso,
      };
      setSharedSummaries((prev) => {
        const next = [created, ...prev];
        persistDemoPatch({ shared_summaries: next });
        return next;
      });
      return created;
    },
    [
      isAdmin,
      persistDemoPatch,
      supabase,
      supabaseReady,
      userEmail,
      userId,
      userProfile?.full_name,
    ]
  );

  const approveSharedSummary = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      if (supabaseReady && supabase) {
        const { data, error } = await supabase
          .from("shared_summaries")
          .update({ status: "approved" })
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        setSharedSummaries((prev) =>
          prev.map((s) => (s.id === id ? (data as SharedSummary) : s))
        );
        return;
      }
      setSharedSummaries((prev) => {
        const next = prev.map((s) =>
          s.id === id ? { ...s, status: "approved" as const } : s
        );
        persistDemoPatch({ shared_summaries: next });
        return next;
      });
    },
    [isAdmin, persistDemoPatch, supabase, supabaseReady]
  );

  const rejectSharedSummary = useCallback(
    async (id: string) => {
      if (!isAdmin) return;
      if (supabaseReady && supabase) {
        const { error } = await supabase
          .from("shared_summaries")
          .delete()
          .eq("id", id);
        if (error) throw error;
      }
      setSharedSummaries((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (!supabaseReady) persistDemoPatch({ shared_summaries: next });
        return next;
      });
    },
    [isAdmin, persistDemoPatch, supabase, supabaseReady]
  );

  // الاشتراك اللحظي عبر Supabase Realtime في إشعارات المسؤول الجديدة
  useEffect(() => {
    if (!supabaseReady || !supabase || !userId || isOfflineActive) return;

    const channel = supabase
      .channel("student-notifications-realtime")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "student_notifications",
        },
        (payload) => {
          const incoming = payload.new as StudentNotification | undefined;
          if (!incoming || !incoming.id) return;

          setAllStudentNotifications((prev) =>
            prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]
          );

          const isRelevant =
            incoming.target_group === "all" ||
            incoming.target_group === studentGroup;
          if (isRelevant) {
            setSyncToast(`🔔 ${incoming.title}`);
            window.setTimeout(() => setSyncToast(null), 5000);
            void sendImmediateNotification({
              title: incoming.title,
              body: incoming.body,
              channel: "broadcasts",
              extra: { kind: "broadcast", notificationId: incoming.id },
            });
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "student_notifications",
        },
        (payload) => {
          const oldRow = payload.old as { id?: string } | undefined;
          if (!oldRow?.id) return;
          setAllStudentNotifications((prev) =>
            prev.filter((n) => n.id !== oldRow.id)
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isOfflineActive, studentGroup, supabase, supabaseReady, userId]);

  // جدولة إشعارات الجدول الأسبوعي تلقائياً عند تسجيل الدخول أو تعديل الجدول أو المجموعة
  useEffect(() => {
    if (isLoading) return;
    const timer = window.setTimeout(() => {
      void syncLectureNotifications(weeklySchedule, studentGroup);
    }, 450);

    const onPrefsChanged = () => {
      void syncLectureNotifications(weeklySchedule, studentGroup);
    };
    window.addEventListener("uniflow:notification-prefs-changed", onPrefsChanged);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(
        "uniflow:notification-prefs-changed",
        onPrefsChanged
      );
    };
  }, [isLoading, studentGroup, weeklySchedule]);

  // --- مزامنة طابور الأوفلاين والبيانات المحلية ---
  const flushOfflineSyncQueue = useCallback(async (): Promise<number> => {
    if (isFlushingQueueRef.current) return 0;
    if (manualOfflineMode) return 0;
    if (typeof navigator !== "undefined" && !navigator.onLine) return 0;

    const queue = await getOfflineQueue();
    if (queue.length === 0) {
      setPendingSyncCount(0);
      return 0;
    }

    if (!supabaseReady || !supabase || !userId) {
      return 0;
    }

    isFlushingQueueRef.current = true;
    let syncedCount = 0;
    const idMap = new Map<string, string>();

    try {
      for (const item of queue) {
        const table = item.entity === "note" ? "notes" : "assignments";
        const targetId = idMap.get(item.recordId) ?? item.recordId;

        try {
          if (item.action === "create") {
            const { data, error } = await supabase
              .from(table)
              .insert({ ...item.payload, user_id: userId })
              .select()
              .single();
            if (!error && data && typeof (data as { id?: string }).id === "string") {
              idMap.set(item.recordId, (data as { id: string }).id);
              await removeOfflineOp(item.id);
              syncedCount += 1;
            }
          } else if (item.action === "update") {
            const { error } = await supabase
              .from(table)
              .update(item.payload)
              .eq("id", targetId);
            if (!error) {
              await removeOfflineOp(item.id);
              syncedCount += 1;
            }
          } else if (item.action === "delete") {
            const { error } = await supabase
              .from(table)
              .delete()
              .eq("id", targetId);
            if (!error) {
              await removeOfflineOp(item.id);
              syncedCount += 1;
            }
          }
        } catch {
          // إيقاف التفريغ عند انقطاع مفاجئ حتى المحاولة القادمة
          break;
        }
      }

      const remaining = await getOfflineQueue();
      setPendingSyncCount(remaining.length);

      if (syncedCount > 0) {
        await refreshAll();
        setSyncToast(`تمت مزامنة ${syncedCount} تغييرات مع السحابة بنجاح.`);
        window.setTimeout(() => setSyncToast(null), 5000);
      }
    } finally {
      isFlushingQueueRef.current = false;
    }

    return syncedCount;
  }, [manualOfflineMode, refreshAll, supabase, supabaseReady, userId]);

  // مزامنة تلقائية صامتة فور تسجيل الدخول أو عند عودة اتصال الإنترنت
  useEffect(() => {
    if (!userId) {
      hasAutoSyncedLoginRef.current = false;
      return;
    }

    if (isOfflineActive) {
      wasOfflineRef.current = true;
      return;
    }

    if (isLoading) return;

    const runSilentBackgroundSync = async () => {
      try {
        if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.ready;
          reg.active?.postMessage({ type: "PRECACHE_ROUTES" });
        }
      } catch {
        // تجاهل
      }

      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        await flushOfflineSyncQueue();
        await refreshAll();
        setLastSyncedAt(new Date().toISOString());
        setSyncToast("تم تحديث بيانات الأوفلاين");
        window.setTimeout(() => {
          setSyncToast((cur) =>
            cur === "تم تحديث بيانات الأوفلاين" ? null : cur
          );
        }, 3200);
        return;
      }

      if (!hasAutoSyncedLoginRef.current) {
        hasAutoSyncedLoginRef.current = true;
        setLastSyncedAt(new Date().toISOString());
        setSyncToast("تم تحديث بيانات الأوفلاين");
        window.setTimeout(() => {
          setSyncToast((cur) =>
            cur === "تم تحديث بيانات الأوفلاين" ? null : cur
          );
        }, 3000);
      }
    };

    const timer = window.setTimeout(() => {
      void runSilentBackgroundSync();
    }, 650);

    return () => window.clearTimeout(timer);
  }, [flushOfflineSyncQueue, isLoading, isOfflineActive, refreshAll, userId]);

  // مزامنة تلقائية مؤجلة لما بعد الرسم الأول للواجهة عند عودة الاتصال أو إيقاف الأوفلاين
  useEffect(() => {
    if (!isOfflineActive && pendingSyncCount > 0) {
      let idleId: number | null = null;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const runFlush = () => {
        void flushOfflineSyncQueue();
      };
      if (
        typeof window !== "undefined" &&
        typeof window.requestIdleCallback === "function"
      ) {
        idleId = window.requestIdleCallback(runFlush, { timeout: 2000 });
      } else {
        timerId = globalThis.setTimeout(runFlush, 600);
      }
      return () => {
        if (
          idleId !== null &&
          typeof window !== "undefined" &&
          typeof window.cancelIdleCallback === "function"
        ) {
          window.cancelIdleCallback(idleId);
        }
        if (timerId !== null) globalThis.clearTimeout(timerId);
      };
    }
  }, [flushOfflineSyncQueue, isOfflineActive, pendingSyncCount]);

  // تحديث الكاش المحلي في IndexedDB مع كل تعديل على البيانات
  useEffect(() => {
    if (isLoading) return;
    const key = supabaseReady ? "supabase-user" : userId ?? "demo-admin";
    const timer = window.setTimeout(async () => {
      const syncedAt = lastSyncedAt ?? new Date().toISOString();
      await saveOfflineSnapshot({
        userKey: key,
        user_profile: userProfile,
        all_profiles: allProfiles,
        courses,
        lectures,
        assignments,
        resources,
        notes,
        study_sessions: studySessions,
        course_grades: courseGrades,
        weekly_schedule: weeklySchedule,
        announcements,
        exams,
        student_notifications: allStudentNotifications,
        ai_conversations: aiConversations,
        ai_messages: aiMessages,
        synced_at: syncedAt,
      });
      const bytes = await estimateOfflineStorageBytes();
      setOfflineStorageBytes(bytes);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [
    aiConversations,
    aiMessages,
    allProfiles,
    allStudentNotifications,
    announcements,
    assignments,
    courseGrades,
    courses,
    exams,
    isLoading,
    lastSyncedAt,
    lectures,
    notes,
    resources,
    studySessions,
    supabaseReady,
    userId,
    userProfile,
    weeklySchedule,
  ]);

  const toggleManualOfflineMode = useCallback(
    async (enabled: boolean) => {
      await setManualOfflineModeMeta(enabled);
      setManualOfflineMode(enabled);
      if (!enabled && typeof navigator !== "undefined" && navigator.onLine) {
        await flushOfflineSyncQueue();
        await refreshAll();
      }
    },
    [flushOfflineSyncQueue, refreshAll]
  );

  const syncForOffline = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSyncToast("لا يوجد اتصال بالإنترنت حالياً؛ تم الإبقاء على النسخة المحلية.");
      window.setTimeout(() => setSyncToast(null), 4000);
      return false;
    }

    if (manualOfflineMode) {
      await setManualOfflineModeMeta(false);
      setManualOfflineMode(false);
    }

    await flushOfflineSyncQueue();
    await refreshAll();

    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        reg.active?.postMessage({ type: "PRECACHE_ROUTES" });
      } catch {
        // تجاهل إذا لم يكن العامل جاهزاً بعد
      }
    }

    const nowIso = new Date().toISOString();
    setLastSyncedAt(nowIso);
    const bytes = await estimateOfflineStorageBytes();
    setOfflineStorageBytes(bytes);
    setSyncToast("تم حفظ وتحديث جميع بياناتك للأوفلاين بنجاح!");
    window.setTimeout(() => setSyncToast(null), 4500);
    return true;
  }, [flushOfflineSyncQueue, manualOfflineMode, refreshAll]);

  // --- تصدير نسخة احتياطية JSON ---
  const exportBackupJson = useCallback(() => {
    const backup: UniFlowBackup = {
      version: "1.0.0",
      exported_at: new Date().toISOString(),
      courses,
      lectures,
      assignments,
      resources,
      notes,
      study_sessions: studySessions,
      course_grades: courseGrades,
      weekly_schedule: weeklySchedule,
      announcements,
      exams,
      ai_conversations: aiConversations,
      ai_messages: aiMessages,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `uniflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [
    aiConversations,
    aiMessages,
    announcements,
    assignments,
    courseGrades,
    courses,
    exams,
    lectures,
    notes,
    resources,
    studySessions,
    weeklySchedule,
  ]);

  const signOut = useCallback(async () => {
    try {
      await setExplicitSignOutFlag(true);
      if (supabaseReady && supabase) {
        // استخدام scope: "local" مع مهلة قصيرة لمنع تجميد التطبيق على Android أو عند ضعف الشبكة
        await Promise.race([
          supabase.auth.signOut({ scope: "local" }),
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, 2500);
          }),
        ]);
      } else {
        document.cookie = `${DEMO_PREVIEW_COOKIE}=; path=/; max-age=0`;
      }
      await clearSupabaseAuthStorage();
    } catch {
      // ضمان مسح مفاتيح الجلسة المحلية دون تعطيل تسجيل الخروج أو مسح بيانات الأوفلاين
      await clearSupabaseAuthStorage().catch(() => undefined);
    } finally {
      // نبقي على بيانات الأوفلاين المخبأة (IndexedDB) سليمة دون حذفها
      setUserId(null);
      setUserEmail(null);
      setAcademicId(null);
      setMustChangePassword(false);
      setUserProfile(null);
      setAllProfiles([]);
      const targetLogin =
        typeof window !== "undefined" &&
        window.location.pathname.startsWith("/staff")
          ? "/staff/login"
          : "/login";
      router.replace(targetLogin);
      router.refresh();
    }
  }, [router, supabase, supabaseReady]);

  const value: UniFlowContextValue = {
    userEmail,
    userId,
    academicId,
    mustChangePassword,
    userProfile,
    allProfiles,
    isAdmin,
    studentGroup,
    isDemoMode,
    isLoading,
    theme,
    toggleTheme,
    commandPaletteOpen,
    setCommandPaletteOpen,
    courses,
    lectures,
    assignments,
    resources,
    notes,
    studySessions,
    courseGrades,
    weeklySchedule,
    announcements,
    exams,
    studentNotifications,
    unreadNotificationsCount,
    readNotificationIds,
    markNotificationRead,
    markAllNotificationsRead,
    sendStudentNotification,
    deleteStudentNotification,
    aiConversations,
    aiMessages,
    aiSettings,
    manualOfflineMode,
    isNavigatorOnline,
    isOfflineActive,
    pendingSyncCount,
    lastSyncedAt,
    offlineStorageBytes,
    syncToast,
    dismissSyncToast,
    toggleManualOfflineMode,
    syncForOffline,
    flushOfflineSyncQueue,
    addAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    addExam,
    updateExam,
    deleteExam,
    refreshAll,
    addCourse,
    updateCourse,
    deleteCourse,
    importSemester8Courses,
    addLecture,
    updateLecture,
    deleteLecture,
    addAssignment,
    updateAssignment,
    deleteAssignment,
    addResourceFile,
    addResourceLink,
    getResourcePreviewUrl,
    deleteResource,
    addNote,
    updateNote,
    deleteNote,
    uploadNoteMedia,
    getNoteMediaUrl,
    deleteNoteMedia,
    createAiConversation,
    updateAiConversation,
    deleteAiConversation,
    appendAiMessage,
    addStudySession,
    upsertCourseGrade,
    addWeeklyScheduleItem,
    updateWeeklyScheduleItem,
    deleteWeeklyScheduleItem,
    importGroupASchedule,
    importBatchSchedule,
    updateStudentGroup,
    updateFullName,
    updateUserRole,
    chatUnreadByRoom,
    unreadChatCount,
    activeChatRoomId,
    setActiveChatRoomId,
    clearRoomUnread,
    mutedChatRooms,
    toggleMuteChatRoom,
    chatGlobalMuted,
    setChatGlobalMutedState,
    chatToast,
    dismissChatToast,
    sharedSummaries,
    pendingSharedSummariesCount,
    submitSharedSummary,
    approveSharedSummary,
    rejectSharedSummary,
    refreshSharedSummaries,
    removeProfileLocally,
    setDemoRole,
    saveUserAiSettings,
    clearUserAiSettings,
    seedDemoData,
    exportBackupJson,
    signOut,
  };

  return <UniFlowContext.Provider value={value}>{children}</UniFlowContext.Provider>;
}

export function useUniFlow() {
  const ctx = useContext(UniFlowContext);
  if (!ctx) {
    throw new Error("useUniFlow must be used within UniFlowProvider");
  }
  return ctx;
}
