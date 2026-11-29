export type AssignmentStatus = "pending" | "in_progress" | "completed" | "overdue";
export type AssignmentPriority = "urgent" | "medium" | "normal";
export type ResourceCategory = "summary" | "slides" | "book" | "past_exam" | "other";
export type ResourceSourceType = "file" | "link";
export type LectureType = "lecture" | "section" | "lab" | "online";

export interface Course {
  id: string;
  user_id?: string;
  name: string;
  code: string;
  instructor: string;
  color: string;
  credit_hours: number;
  created_at: string;
  updated_at?: string;
}

export interface Lecture {
  id: string;
  user_id?: string;
  course_id: string;
  title: string;
  day_of_week: number; // 0 = الأحد ... 6 = السبت
  start_time: string; // HH:MM or HH:MM:SS
  end_time: string;
  location: string;
  lecture_type: LectureType;
  created_at: string;
  updated_at?: string;
}

export interface Assignment {
  id: string;
  user_id?: string;
  course_id: string;
  title: string;
  description: string;
  due_date: string; // ISO string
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
  file_path?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  external_url?: string | null;
  local_blob_url?: string | null; // للمعاينة المحلية المؤقتة في وضع التجربة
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
  user_id?: string;
  day_of_week: number; // 0 = الأحد ... 6 = السبت
  start_time: string;
  end_time: string;
  subject_name: string;
  session_type: WeeklySessionType;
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

