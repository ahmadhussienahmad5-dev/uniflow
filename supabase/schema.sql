-- =============================================================================
-- UniFlow Database Schema, RLS Policies & Storage Configuration
-- جاهز للتنفيذ مباشرة وإعادة التشغيل بأمان داخل Supabase SQL Editor
-- =============================================================================

-- تفعيل الإضافات المطلوبة
create extension if not exists "pgcrypto";

-- دالة تحديث حقل updated_at تلقائياً
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- 1. جدول المواد الدراسية (courses)
-- =============================================================================
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  code text not null,
  instructor text not null default '',
  color text not null default '#6366f1',
  credit_hours integer not null default 3 check (credit_hours >= 0 and credit_hours <= 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_courses_user_id on public.courses(user_id);

drop trigger if exists set_courses_updated_at on public.courses;
create trigger set_courses_updated_at
  before update on public.courses
  for each row execute function public.handle_updated_at();

alter table public.courses enable row level security;

drop policy if exists "courses_select_own" on public.courses;
create policy "courses_select_own" on public.courses
  for select using (auth.uid() = user_id);

drop policy if exists "courses_insert_own" on public.courses;
create policy "courses_insert_own" on public.courses
  for insert with check (auth.uid() = user_id);

drop policy if exists "courses_update_own" on public.courses;
create policy "courses_update_own" on public.courses
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "courses_delete_own" on public.courses;
create policy "courses_delete_own" on public.courses
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 2. جدول المحاضرات الأسبوعية (lectures)
-- day_of_week: 0 = الأحد ... 6 = السبت
-- =============================================================================
create table if not exists public.lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  day_of_week integer not null check (day_of_week >= 0 and day_of_week <= 6),
  start_time time not null,
  end_time time not null,
  location text not null default '',
  lecture_type text not null default 'lecture' check (lecture_type in ('lecture', 'section', 'lab', 'online')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lectures_user_day on public.lectures(user_id, day_of_week, start_time);
create index if not exists idx_lectures_course_id on public.lectures(course_id);

drop trigger if exists set_lectures_updated_at on public.lectures;
create trigger set_lectures_updated_at
  before update on public.lectures
  for each row execute function public.handle_updated_at();

alter table public.lectures enable row level security;

drop policy if exists "lectures_select_own" on public.lectures;
create policy "lectures_select_own" on public.lectures
  for select using (auth.uid() = user_id);

drop policy if exists "lectures_insert_own" on public.lectures;
create policy "lectures_insert_own" on public.lectures
  for insert with check (auth.uid() = user_id);

drop policy if exists "lectures_update_own" on public.lectures;
create policy "lectures_update_own" on public.lectures
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "lectures_delete_own" on public.lectures;
create policy "lectures_delete_own" on public.lectures
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 3. جدول التكاليف والمهام (assignments)
-- =============================================================================
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text not null default '',
  due_date timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'overdue')),
  priority text not null default 'medium' check (priority in ('urgent', 'medium', 'normal')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_assignments_user_due on public.assignments(user_id, due_date);
create index if not exists idx_assignments_course_id on public.assignments(course_id);

drop trigger if exists set_assignments_updated_at on public.assignments;
create trigger set_assignments_updated_at
  before update on public.assignments
  for each row execute function public.handle_updated_at();

alter table public.assignments enable row level security;

drop policy if exists "assignments_select_own" on public.assignments;
create policy "assignments_select_own" on public.assignments
  for select using (auth.uid() = user_id);

drop policy if exists "assignments_insert_own" on public.assignments;
create policy "assignments_insert_own" on public.assignments
  for insert with check (auth.uid() = user_id);

drop policy if exists "assignments_update_own" on public.assignments;
create policy "assignments_update_own" on public.assignments
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "assignments_delete_own" on public.assignments;
create policy "assignments_delete_own" on public.assignments
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 4. جدول المراجع والملفات (resources)
-- =============================================================================
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  category text not null default 'summary' check (category in ('summary', 'slides', 'book', 'past_exam', 'other')),
  source_type text not null default 'file' check (source_type in ('file', 'link')),
  file_path text,
  file_name text,
  file_size bigint,
  mime_type text,
  external_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_resources_user_id on public.resources(user_id);
create index if not exists idx_resources_course_id on public.resources(course_id);

drop trigger if exists set_resources_updated_at on public.resources;
create trigger set_resources_updated_at
  before update on public.resources
  for each row execute function public.handle_updated_at();

alter table public.resources enable row level security;

drop policy if exists "resources_select_own" on public.resources;
create policy "resources_select_own" on public.resources
  for select using (auth.uid() = user_id);

drop policy if exists "resources_insert_own" on public.resources;
create policy "resources_insert_own" on public.resources
  for insert with check (auth.uid() = user_id);

drop policy if exists "resources_update_own" on public.resources;
create policy "resources_update_own" on public.resources
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "resources_delete_own" on public.resources;
create policy "resources_delete_own" on public.resources
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 5. جدول الملاحظات الذكية (notes)
-- =============================================================================
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete set null,
  title text not null,
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notes_user_id on public.notes(user_id);
create index if not exists idx_notes_course_id on public.notes(course_id);

drop trigger if exists set_notes_updated_at on public.notes;
create trigger set_notes_updated_at
  before update on public.notes
  for each row execute function public.handle_updated_at();

alter table public.notes enable row level security;

drop policy if exists "notes_select_own" on public.notes;
create policy "notes_select_own" on public.notes
  for select using (auth.uid() = user_id);

drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own" on public.notes
  for insert with check (auth.uid() = user_id);

drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own" on public.notes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own" on public.notes
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 6. جدول جلسات المذاكرة والبومودورو (study_sessions)
-- =============================================================================
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  assignment_id uuid references public.assignments(id) on delete set null,
  duration_minutes integer not null check (duration_minutes > 0),
  session_type text not null default 'pomodoro' check (session_type in ('pomodoro', 'custom')),
  started_at timestamptz not null default now(),
  ended_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_study_sessions_user_started on public.study_sessions(user_id, started_at desc);

alter table public.study_sessions enable row level security;

drop policy if exists "study_sessions_select_own" on public.study_sessions;
create policy "study_sessions_select_own" on public.study_sessions
  for select using (auth.uid() = user_id);

drop policy if exists "study_sessions_insert_own" on public.study_sessions;
create policy "study_sessions_insert_own" on public.study_sessions
  for insert with check (auth.uid() = user_id);

drop policy if exists "study_sessions_update_own" on public.study_sessions;
create policy "study_sessions_update_own" on public.study_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "study_sessions_delete_own" on public.study_sessions;
create policy "study_sessions_delete_own" on public.study_sessions
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 7. جدول الدرجات وتوزيع التقييمات (course_grades)
-- =============================================================================
create table if not exists public.course_grades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  coursework_max numeric(5,2) not null default 20 check (coursework_max >= 0),
  midterm_max numeric(5,2) not null default 20 check (midterm_max >= 0),
  lab_max numeric(5,2) not null default 10 check (lab_max >= 0),
  final_max numeric(5,2) not null default 50 check (final_max >= 0),
  coursework_score numeric(5,2) check (coursework_score is null or coursework_score >= 0),
  midterm_score numeric(5,2) check (midterm_score is null or midterm_score >= 0),
  lab_score numeric(5,2) check (lab_score is null or lab_score >= 0),
  final_score numeric(5,2) check (final_score is null or final_score >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, course_id)
);

create index if not exists idx_course_grades_user_id on public.course_grades(user_id);
create index if not exists idx_course_grades_course_id on public.course_grades(course_id);

drop trigger if exists set_course_grades_updated_at on public.course_grades;
create trigger set_course_grades_updated_at
  before update on public.course_grades
  for each row execute function public.handle_updated_at();

alter table public.course_grades enable row level security;

drop policy if exists "course_grades_select_own" on public.course_grades;
create policy "course_grades_select_own" on public.course_grades
  for select using (auth.uid() = user_id);

drop policy if exists "course_grades_insert_own" on public.course_grades;
create policy "course_grades_insert_own" on public.course_grades
  for insert with check (auth.uid() = user_id);

drop policy if exists "course_grades_update_own" on public.course_grades;
create policy "course_grades_update_own" on public.course_grades
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "course_grades_delete_own" on public.course_grades;
create policy "course_grades_delete_own" on public.course_grades
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 8. جدول إعدادات الذكاء الاصطناعي للمستخدم (ai_settings)
-- =============================================================================
create table if not exists public.ai_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade unique,
  provider text not null default 'gemini' check (provider in ('gemini', 'openrouter', 'groq')),
  model text not null default 'gemini-4-hydrogen',
  api_key text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_settings_user_id on public.ai_settings(user_id);

drop trigger if exists set_ai_settings_updated_at on public.ai_settings;
create trigger set_ai_settings_updated_at
  before update on public.ai_settings
  for each row execute function public.handle_updated_at();

alter table public.ai_settings enable row level security;

drop policy if exists "ai_settings_select_own" on public.ai_settings;
create policy "ai_settings_select_own" on public.ai_settings
  for select using (auth.uid() = user_id);

drop policy if exists "ai_settings_insert_own" on public.ai_settings;
create policy "ai_settings_insert_own" on public.ai_settings
  for insert with check (auth.uid() = user_id);

drop policy if exists "ai_settings_update_own" on public.ai_settings;
create policy "ai_settings_update_own" on public.ai_settings
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "ai_settings_delete_own" on public.ai_settings;
create policy "ai_settings_delete_own" on public.ai_settings
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 9. جدول الجدول الأسبوعي (weekly_schedule)
-- day_of_week: 0 = الأحد ... 6 = السبت
-- =============================================================================
create table if not exists public.weekly_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day_of_week integer not null check (day_of_week >= 0 and day_of_week <= 6),
  start_time time not null,
  end_time time not null,
  subject_name text not null,
  session_type text not null default 'نظري' check (session_type in ('نظري', 'عملي', 'تمارين', 'نشاط')),
  room text not null default '',
  lecturer text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_weekly_schedule_user_day on public.weekly_schedule(user_id, day_of_week, start_time);

drop trigger if exists set_weekly_schedule_updated_at on public.weekly_schedule;
create trigger set_weekly_schedule_updated_at
  before update on public.weekly_schedule
  for each row execute function public.handle_updated_at();

alter table public.weekly_schedule enable row level security;

drop policy if exists "weekly_schedule_select_own" on public.weekly_schedule;
create policy "weekly_schedule_select_own" on public.weekly_schedule
  for select using (auth.uid() = user_id);

drop policy if exists "weekly_schedule_insert_own" on public.weekly_schedule;
create policy "weekly_schedule_insert_own" on public.weekly_schedule
  for insert with check (auth.uid() = user_id);

drop policy if exists "weekly_schedule_update_own" on public.weekly_schedule;
create policy "weekly_schedule_update_own" on public.weekly_schedule
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "weekly_schedule_delete_own" on public.weekly_schedule;
create policy "weekly_schedule_delete_own" on public.weekly_schedule
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 10. إعداد Supabase Storage Bucket (resources) وسياسات الحماية
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resources',
  'resources',
  false,
  52428800, -- 50 MB
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- سياسات التخزين: كل مستخدم يصل فقط إلى مجلده الخاص (<user_id>/...)
drop policy if exists "resources_bucket_select_own" on storage.objects;
create policy "resources_bucket_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resources'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "resources_bucket_insert_own" on storage.objects;
create policy "resources_bucket_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resources'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "resources_bucket_update_own" on storage.objects;
create policy "resources_bucket_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'resources'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'resources'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "resources_bucket_delete_own" on storage.objects;
create policy "resources_bucket_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resources'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
