export type AssignmentStatus = "pending" | "in_progress" | "completed" | "overdue";
export type AssignmentPriority = "urgent" | "medium" | "normal";
export type ResourceCategory = "summary" | "slides" | "book" | "past_exam" | "other";
export type ResourceSourceType = "file" | "link" | "gdrive";
export type LectureType = "lecture" | "section" | "lab" | "online";
export type UserRole = "admin" | "student";
export type StudentGroup = "A" | "B";
export type ScheduleGroup = "all" | "A" | "B";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  student_group: StudentGroup;
  created_at: string;
  updated_at?: string;
}

export interface Course {
  id: string;
  user_id?: string | null;
  name: string;
  code: string;
  instructor: string;
  color: string;
  credit_hours: number;
  drive_folder_url?: string;
  created_at: string;
  updated_at?: string;
}

export interface NoteAttachment {
  id: string;
  type: "image" | "audio";
  path: string;
  name: string;
  mime_type: string;
  duration?: number;
  size?: number;
  local_url?: string;
}

export interface Lecture {
  id: string;
  user_id?: string;
  course_id: string;
  title: string;
  day_of_week: number; // 0 = الأحد ... 6 = السبت
  start_time: string;
  end_time: string;
  location: string;
  lecture_type: LectureType;
  attachments?: NoteAttachment[];
  created_at: string;
  updated_at?: string;
}

export interface Assignment {
  id: string;
  user_id?: string;
  course_id: string;
  title: string;
  description: string;
  due_date: string;
  status: AssignmentStatus;
  priority: AssignmentPriority;
  completed_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Resource {
  id: string;
  user_id?: string;
  course_id: string;
  title: string;
  category: ResourceCategory;
  source_type: ResourceSourceType;
  is_official: boolean;
  file_path?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  external_url?: string | null;
  local_blob_url?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Note {
  id: string;
  user_id?: string;
  course_id: string;
  lecture_id?: string | null;
  title: string;
  content: string;
  attachments?: NoteAttachment[];
  created_at: string;
  updated_at: string;
}

export interface StudySession {
  id: string;
  user_id?: string;
  course_id?: string | null;
  assignment_id?: string | null;
  duration_minutes: number;
  session_type: "pomodoro" | "custom";
  started_at: string;
  ended_at: string;
  created_at?: string;
}

export interface CourseGrade {
  id: string;
  user_id?: string;
  course_id: string;
  coursework_max: number;
  midterm_max: number;
  lab_max: number;
  final_max: number;
  coursework_score: number | null;
  midterm_score: number | null;
  lab_score: number | null;
  final_score: number | null;
  created_at: string;
  updated_at?: string;
}

export type WeeklySessionType = "نظري" | "عملي" | "تمارين" | "نشاط";

export interface WeeklyScheduleItem {
  id: string;
  user_id?: string | null;
  day_of_week: number; // 0 = الأحد ... 6 = السبت
  start_time: string;
  end_time: string;
  subject_name: string;
  session_type: WeeklySessionType;
  group_name: ScheduleGroup;
  room: string;
  lecturer: string;
  notes: string;
  created_at: string;
  updated_at?: string;
}

export interface UniFlowBackup {
  version: string;
  exported_at: string;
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
  ai_conversations?: AiConversation[];
  ai_messages?: AiMessage[];
}

export type AiProvider = "gemini" | "openrouter" | "groq";

export interface AiSettings {
  provider: AiProvider;
  apiKey: string;
  model: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AiConversation {
  id: string;
  user_id?: string;
  course_id?: string | null;
  note_id?: string | null;
  title: string;
  model: string;
  created_at: string;
  updated_at: string;
}

export interface AiMessage {
  id: string;
  conversation_id: string;
  user_id?: string;
  role: "user" | "assistant";
  content: string;
  attachments?: NoteAttachment[];
  created_at: string;
}

export type AnnouncementPriority = "normal" | "important" | "urgent";

export interface Announcement {
  id: string;
  title: string;
  content: string;
  priority: AnnouncementPriority;
  target_group: ScheduleGroup;
  course_id?: string | null;
  is_pinned: boolean;
  expires_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export type ExamType = "midterm" | "practical" | "quiz" | "final";

export interface Exam {
  id: string;
  course_id: string;
  title: string;
  exam_type: ExamType;
  exam_date: string;
  location: string;
  target_group: ScheduleGroup;
  notes: string;
  created_at: string;
  updated_at?: string;
}

export type OfflineSyncEntity = "note" | "assignment";
export type OfflineSyncAction = "create" | "update" | "delete";

export interface OfflineSyncQueueItem {
  id: string;
  entity: OfflineSyncEntity;
  action: OfflineSyncAction;
  recordId: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export type StudentNotificationType =
  | "assignment"
  | "announcement"
  | "exam"
  | "lecture";

export interface StudentNotification {
  id: string;
  title: string;
  body: string;
  type: StudentNotificationType;
  target_group: ScheduleGroup;
  course_name: string;
  doctor_name: string;
  due_date: string;
  created_by?: string | null;
  created_at: string;
}

export type ChatRoomId = "general" | "group_a" | "group_b";

export interface ChatRoom {
  id: ChatRoomId;
  name: string;
  description?: string;
  is_locked: boolean;
  updated_at?: string;
}

export interface ChatMessage {
  id: string;
  room_id: ChatRoomId;
  user_id: string;
  sender_name: string;
  sender_group: StudentGroup;
  content: string;
  course_tag?: string | null;
  is_pinned: boolean;
  reply_to_id?: string | null;
  reply_to_sender?: string | null;
  reply_to_content?: string | null;
  created_at: string;
}

export interface ChatReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export type SharedSummaryStatus = "pending" | "approved" | "rejected";

export interface SharedSummary {
  id: string;
  user_id: string;
  author_name: string;
  course_name: string;
  title: string;
  content: string;
  image_url?: string | null;
  status: SharedSummaryStatus;
  created_at: string;
}

export interface FlashcardItem {
  id: string;
  question: string;
  answer: string;
}

export interface FlashcardDeck {
  id: string;
  title: string;
  course_name: string;
  cards: FlashcardItem[];
  known_ids: string[];
  review_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface BatchPollOption {
  id: string;
  label: string;
}

export interface BatchPoll {
  id: string;
  question: string;
  options: BatchPollOption[];
  target_group: ScheduleGroup;
  is_closed: boolean;
  created_by?: string | null;
  created_at: string;
}

export interface BatchPollVote {
  id: string;
  poll_id: string;
  user_id: string;
  option_id: string;
  created_at: string;
}

export interface DailyChatSummary {
  id: string;
  room_id: ChatRoomId;
  summary_date: string;
  summary_text: string;
  messages_count: number;
  created_by?: string | null;
  created_at: string;
}

export interface AndroidUpdateConfig {
  latest_version: string;
  apk_url: string;
  notes: string;
}

export type StudentFeedbackCategory = "bug" | "suggestion";
export type StudentFeedbackStatus = "open" | "resolved";

export interface StudentFeedback {
  id: string;
  user_id: string;
  sender_name: string;
  category: StudentFeedbackCategory;
  message: string;
  status: StudentFeedbackStatus;
  created_at: string;
}
