-- =============================================================================
-- UniFlow Database Schema, Roles (Admin / Student), Groups (A / B), RLS & Storage
-- جاهز للتنفيذ وإعادة التشغيل بأمان داخل Supabase SQL Editor
-- =============================================================================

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
-- 1. جدول الملفات الشخصية والصلاحيات (profiles)
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  role text not null default 'student' check (role in ('admin', 'student')),
  student_group text not null default 'A' check (student_group in ('A', 'B')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_group on public.profiles(student_group);

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- دالة مساعدة للتحقق من كون المستخدم مسؤولاً بدون تكرار في RLS
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- منع الطالب من ترقية صلاحيته بنفسه عند تحديث ملفه الشخصي
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    new.role := old.role;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role
  before update on public.profiles
  for each row execute function public.protect_profile_role();

-- Trigger تلقائي لإدراج المستخدم الجديد في profiles وتعيين المسؤول الرئيسي
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
  assigned_group text;
begin
  assigned_role := case
    when lower(coalesce(new.email, '')) = 'ahmadhussienahmad5@gmail.com' then 'admin'
    else 'student'
  end;

  assigned_group := case
    when coalesce(new.raw_user_meta_data->>'student_group', 'A') in ('A', 'B')
      then new.raw_user_meta_data->>'student_group'
    else 'A'
  end;

  insert into public.profiles (id, email, full_name, role, student_group)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    assigned_role,
    assigned_group
  )
  on conflict (id) do update set
    email = excluded.email,
    role = case
      when lower(excluded.email) = 'ahmadhussienahmad5@gmail.com' then 'admin'
      else public.profiles.role
    end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- مزامنة المستخدمين المسجلين حالياً إلى profiles وتعيين المسؤول الرئيسي
insert into public.profiles (id, email, full_name, role, student_group)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(u.raw_user_meta_data->>'full_name', ''),
  case
    when lower(coalesce(u.email, '')) = 'ahmadhussienahmad5@gmail.com' then 'admin'
    else 'student'
  end,
  case
    when coalesce(u.raw_user_meta_data->>'student_group', 'A') in ('A', 'B')
      then u.raw_user_meta_data->>'student_group'
    else 'A'
  end
from auth.users u
on conflict (id) do update set
  email = excluded.email,
  role = case
    when lower(excluded.email) = 'ahmadhussienahmad5@gmail.com' then 'admin'
    else public.profiles.role
  end;

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles
  for update to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- =============================================================================
-- 2. جدول المواد الدراسية (courses) - قراءة للجميع، إدارة للمسؤول فقط
-- =============================================================================
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  name text not null,
  code text not null,
  instructor text not null default '',
  color text not null default '#6366f1',
  credit_hours integer not null default 3 check (credit_hours >= 0 and credit_hours <= 12),
  drive_folder_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.courses alter column user_id drop not null;
alter table public.courses add column if not exists drive_folder_url text not null default '';

create index if not exists idx_courses_user_id on public.courses(user_id);

drop trigger if exists set_courses_updated_at on public.courses;
create trigger set_courses_updated_at
  before update on public.courses
  for each row execute function public.handle_updated_at();

alter table public.courses enable row level security;

drop policy if exists "courses_select_own" on public.courses;
drop policy if exists "courses_insert_own" on public.courses;
drop policy if exists "courses_update_own" on public.courses;
drop policy if exists "courses_delete_own" on public.courses;
drop policy if exists "courses_select_authenticated" on public.courses;
drop policy if exists "courses_insert_admin" on public.courses;
drop policy if exists "courses_update_admin" on public.courses;
drop policy if exists "courses_delete_admin" on public.courses;

create policy "courses_select_authenticated" on public.courses
  for select to authenticated using (true);

create policy "courses_insert_admin" on public.courses
  for insert to authenticated with check (public.is_admin());

create policy "courses_update_admin" on public.courses
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "courses_delete_admin" on public.courses
  for delete to authenticated using (public.is_admin());

-- إدراج المواد الثماني تلقائياً بدون تكرار
insert into public.courses (user_id, name, code, instructor, color, credit_hours)
select v.admin_id, v.name, v.code, v.instructor, v.color, v.credit_hours
from (
  select
    (select id from auth.users where lower(email) = 'ahmadhussienahmad5@gmail.com' limit 1) as admin_id,
    t.name, t.code, t.instructor, t.color, t.credit_hours
  from (values
    ('تصميم الويب', 'WEB101', 'أ. محمد الحكيم', '#6366F1', 3),
    ('التصميم المنطقي الرقمي', 'DLD102', 'د. وليد شاهر (العملي: أ. آثار العبسي)', '#8B5CF6', 3),
    ('برمجة الحاسوب (2)', 'CS102', 'أ. محمد السوطي (العملي: أ. مروان)', '#10B981', 3),
    ('الإحصاء والاحتمالات', 'STAT201', 'د. عبدالعزيز سابع (التمارين: أ. آلاء مريط)', '#F59E0B', 3),
    ('الرياضيات (2)', 'MATH102', 'د. رفعت الأثوري', '#06B6D4', 3),
    ('أساسيات تقنية المعلومات', 'IT101', 'أ.م.د. عبداللطيف غلاب', '#3B82F6', 3),
    ('مهارات اللغة العربية (2)', 'ARB102', 'أ. محمود الفضلي', '#EC4899', 2),
    ('مهارات اللغة الإنجليزية (2)', 'ENG102', 'أ. عاصم المرحاحي', '#EF4444', 2)
  ) as t(name, code, instructor, color, credit_hours)
) v
where not exists (
  select 1 from public.courses c where c.name = v.name
);

-- =============================================================================
-- 3. جدول المحاضرات الفرعية (lectures) - خاص بالمستخدم أو مرتبط بالملاحظات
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
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lectures
  add column if not exists attachments jsonb not null default '[]'::jsonb;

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
-- 4. جدول التكاليف والمهام (assignments) - خاص بكل طالب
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
-- 5. جدول المراجع والملفات (resources) - رسمي للجميع أو شخصي للطالب
-- =============================================================================
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  category text not null default 'summary' check (category in ('summary', 'slides', 'book', 'past_exam', 'other')),
  source_type text not null default 'file' check (source_type in ('file', 'link', 'gdrive')),
  is_official boolean not null default false,
  file_path text,
  file_name text,
  file_size bigint,
  mime_type text,
  external_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.resources add column if not exists is_official boolean not null default false;
alter table public.resources drop constraint if exists resources_source_type_check;
alter table public.resources add constraint resources_source_type_check
  check (source_type in ('file', 'link', 'gdrive'));

create index if not exists idx_resources_user_id on public.resources(user_id);
create index if not exists idx_resources_course_id on public.resources(course_id);
create index if not exists idx_resources_official on public.resources(is_official);

drop trigger if exists set_resources_updated_at on public.resources;
create trigger set_resources_updated_at
  before update on public.resources
  for each row execute function public.handle_updated_at();

alter table public.resources enable row level security;

drop policy if exists "resources_select_own" on public.resources;
drop policy if exists "resources_insert_own" on public.resources;
drop policy if exists "resources_update_own" on public.resources;
drop policy if exists "resources_delete_own" on public.resources;
drop policy if exists "resources_select_official_or_own" on public.resources;
drop policy if exists "resources_insert_personal_or_admin" on public.resources;
drop policy if exists "resources_update_personal_or_admin" on public.resources;
drop policy if exists "resources_delete_personal_or_admin" on public.resources;

create policy "resources_select_official_or_own" on public.resources
  for select to authenticated
  using (is_official = true or auth.uid() = user_id);

create policy "resources_insert_personal_or_admin" on public.resources
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and (is_official = false or public.is_admin())
  );

create policy "resources_update_personal_or_admin" on public.resources
  for update to authenticated
  using ((is_official = false and auth.uid() = user_id) or public.is_admin())
  with check ((is_official = false and auth.uid() = user_id) or public.is_admin());

create policy "resources_delete_personal_or_admin" on public.resources
  for delete to authenticated
  using ((is_official = false and auth.uid() = user_id) or public.is_admin());

-- =============================================================================
-- 6. جدول الملاحظات الذكية (notes) - خاص بكل طالب
-- =============================================================================
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete set null,
  title text not null,
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.notes
  add column if not exists attachments jsonb not null default '[]'::jsonb;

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
-- 7. جدول جلسات المذاكرة والبومودورو (study_sessions) - خاص بكل طالب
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
-- 8. جدول الدرجات وتوزيع التقييمات (course_grades) - خاص بكل طالب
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
-- 9. جدول إعدادات الذكاء الاصطناعي للمستخدم (ai_settings) - خاص بكل طالب
-- =============================================================================
create table if not exists public.ai_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade unique,
  provider text not null default 'gemini' check (provider in ('gemini', 'openrouter', 'groq')),
  model text not null default 'gemini-2.5-flash',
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
-- 10. جدول الجدول الأسبوعي للدفعة (weekly_schedule) - قراءة للجميع، إدارة للمسؤول
-- group_name: 'all' (مشترك) | 'A' | 'B'
-- =============================================================================
create table if not exists public.weekly_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  day_of_week integer not null check (day_of_week >= 0 and day_of_week <= 6),
  start_time time not null,
  end_time time not null,
  subject_name text not null,
  session_type text not null default 'نظري' check (session_type in ('نظري', 'عملي', 'تمارين', 'نشاط')),
  group_name text not null default 'all' check (group_name in ('all', 'A', 'B')),
  room text not null default '',
  lecturer text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.weekly_schedule alter column user_id drop not null;
alter table public.weekly_schedule add column if not exists group_name text not null default 'all';
alter table public.weekly_schedule drop constraint if exists weekly_schedule_group_name_check;
alter table public.weekly_schedule add constraint weekly_schedule_group_name_check
  check (group_name in ('all', 'A', 'B'));

create index if not exists idx_weekly_schedule_day_group on public.weekly_schedule(day_of_week, group_name, start_time);

drop trigger if exists set_weekly_schedule_updated_at on public.weekly_schedule;
create trigger set_weekly_schedule_updated_at
  before update on public.weekly_schedule
  for each row execute function public.handle_updated_at();

alter table public.weekly_schedule enable row level security;

drop policy if exists "weekly_schedule_select_own" on public.weekly_schedule;
drop policy if exists "weekly_schedule_insert_own" on public.weekly_schedule;
drop policy if exists "weekly_schedule_update_own" on public.weekly_schedule;
drop policy if exists "weekly_schedule_delete_own" on public.weekly_schedule;
drop policy if exists "weekly_schedule_select_authenticated" on public.weekly_schedule;
drop policy if exists "weekly_schedule_insert_admin" on public.weekly_schedule;
drop policy if exists "weekly_schedule_update_admin" on public.weekly_schedule;
drop policy if exists "weekly_schedule_delete_admin" on public.weekly_schedule;

create policy "weekly_schedule_select_authenticated" on public.weekly_schedule
  for select to authenticated using (true);

create policy "weekly_schedule_insert_admin" on public.weekly_schedule
  for insert to authenticated with check (public.is_admin());

create policy "weekly_schedule_update_admin" on public.weekly_schedule
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "weekly_schedule_delete_admin" on public.weekly_schedule
  for delete to authenticated using (public.is_admin());

-- =============================================================================
-- 11. إعداد Supabase Storage Bucket (resources) وسياسات الحماية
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

-- القراءة: ملفات المستخدم الخاصة أو الملفات الرسمية المنشورة من المسؤول
drop policy if exists "resources_bucket_select_own" on storage.objects;
drop policy if exists "resources_bucket_select_own_or_official" on storage.objects;
create policy "resources_bucket_select_own_or_official"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resources'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.resources r
        where r.file_path = name and r.is_official = true
      )
    )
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
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  )
  with check (
    bucket_id = 'resources'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "resources_bucket_delete_own" on storage.objects;
create policy "resources_bucket_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resources'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- =============================================================================
-- 12. جداول محادثات المساعد الذكي (ai_conversations & ai_messages)
-- =============================================================================
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  note_id uuid references public.notes(id) on delete set null,
  title text not null default 'محادثة جديدة',
  model text not null default 'gemini-2.5-flash',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_conversations_user_updated
  on public.ai_conversations(user_id, updated_at desc);

drop trigger if exists set_ai_conversations_updated_at on public.ai_conversations;
create trigger set_ai_conversations_updated_at
  before update on public.ai_conversations
  for each row execute function public.handle_updated_at();

alter table public.ai_conversations enable row level security;

drop policy if exists "ai_conversations_select_own" on public.ai_conversations;
create policy "ai_conversations_select_own" on public.ai_conversations
  for select using (auth.uid() = user_id);

drop policy if exists "ai_conversations_insert_own" on public.ai_conversations;
create policy "ai_conversations_insert_own" on public.ai_conversations
  for insert with check (auth.uid() = user_id);

drop policy if exists "ai_conversations_update_own" on public.ai_conversations;
create policy "ai_conversations_update_own" on public.ai_conversations
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "ai_conversations_delete_own" on public.ai_conversations;
create policy "ai_conversations_delete_own" on public.ai_conversations
  for delete using (auth.uid() = user_id);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_messages_conv_created
  on public.ai_messages(conversation_id, created_at asc);

alter table public.ai_messages enable row level security;

drop policy if exists "ai_messages_select_own" on public.ai_messages;
create policy "ai_messages_select_own" on public.ai_messages
  for select using (auth.uid() = user_id);

drop policy if exists "ai_messages_insert_own" on public.ai_messages;
create policy "ai_messages_insert_own" on public.ai_messages
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "ai_messages_delete_own" on public.ai_messages;
create policy "ai_messages_delete_own" on public.ai_messages
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- 13. إعداد حاوية تخزين وسائط الملاحظات (notes-media) الخاصة بكل طالب
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'notes-media',
  'notes-media',
  false,
  26214400,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/wav',
    'audio/ogg',
    'audio/x-m4a',
    'audio/aac'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "notes_media_select_own" on storage.objects;
create policy "notes_media_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'notes-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "notes_media_insert_own" on storage.objects;
create policy "notes_media_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'notes-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "notes_media_update_own" on storage.objects;
create policy "notes_media_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'notes-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'notes-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "notes_media_delete_own" on storage.objects;
create policy "notes_media_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'notes-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- =============================================================================
-- 14. لوحة الإعلانات الرسمية (announcements) - القراءة للجميع والإدارة للمسؤول
-- =============================================================================
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  priority text not null default 'normal' check (priority in ('normal', 'important', 'urgent')),
  target_group text not null default 'all' check (target_group in ('all', 'A', 'B')),
  course_id uuid references public.courses(id) on delete set null,
  is_pinned boolean not null default false,
  expires_at timestamptz,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_announcements_active
  on public.announcements(is_pinned desc, created_at desc);

drop trigger if exists set_announcements_updated_at on public.announcements;
create trigger set_announcements_updated_at
  before update on public.announcements
  for each row execute function public.handle_updated_at();

alter table public.announcements enable row level security;

drop policy if exists "announcements_select_authenticated" on public.announcements;
create policy "announcements_select_authenticated"
  on public.announcements for select
  to authenticated
  using (true);

drop policy if exists "announcements_insert_admin" on public.announcements;
create policy "announcements_insert_admin"
  on public.announcements for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "announcements_update_admin" on public.announcements;
create policy "announcements_update_admin"
  on public.announcements for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "announcements_delete_admin" on public.announcements;
create policy "announcements_delete_admin"
  on public.announcements for delete
  to authenticated
  using (public.is_admin());

-- =============================================================================
-- 15. جدول عدّاد الاختبارات (exams) - القراءة للجميع والإدارة للمسؤول
-- =============================================================================
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  exam_type text not null default 'midterm' check (exam_type in ('midterm', 'practical', 'quiz', 'final')),
  exam_date timestamptz not null,
  location text not null default '',
  target_group text not null default 'all' check (target_group in ('all', 'A', 'B')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_exams_date
  on public.exams(exam_date asc);

drop trigger if exists set_exams_updated_at on public.exams;
create trigger set_exams_updated_at
  before update on public.exams
  for each row execute function public.handle_updated_at();

alter table public.exams enable row level security;

drop policy if exists "exams_select_authenticated" on public.exams;
create policy "exams_select_authenticated"
  on public.exams for select
  to authenticated
  using (true);

drop policy if exists "exams_insert_admin" on public.exams;
create policy "exams_insert_admin"
  on public.exams for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "exams_update_admin" on public.exams;
create policy "exams_update_admin"
  on public.exams for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "exams_delete_admin" on public.exams;
create policy "exams_delete_admin"
  on public.exams for delete
  to authenticated
  using (public.is_admin());

-- =============================================================================
-- 16. جدول إشعارات المذيع الذكي للطلاب (student_notifications)
-- =============================================================================
create table if not exists public.student_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  type text not null default 'announcement'
    check (type in ('assignment', 'announcement', 'exam', 'lecture')),
  target_group text not null default 'all'
    check (target_group in ('all', 'A', 'B')),
  course_name text not null default '',
  doctor_name text not null default '',
  due_date text not null default '',
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_student_notifications_created_at
  on public.student_notifications(created_at desc);

create index if not exists idx_student_notifications_target_group
  on public.student_notifications(target_group);

alter table public.student_notifications enable row level security;

drop policy if exists "student_notifications_select_authenticated" on public.student_notifications;
create policy "student_notifications_select_authenticated"
  on public.student_notifications for select
  to authenticated
  using (true);

drop policy if exists "student_notifications_insert_admin" on public.student_notifications;
create policy "student_notifications_insert_admin"
  on public.student_notifications for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "student_notifications_update_admin" on public.student_notifications;
create policy "student_notifications_update_admin"
  on public.student_notifications for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "student_notifications_delete_admin" on public.student_notifications;
create policy "student_notifications_delete_admin"
  on public.student_notifications for delete
  to authenticated
  using (public.is_admin());

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'student_notifications'
  ) then
    alter publication supabase_realtime add table public.student_notifications;
  end if;
end
$$;

-- =============================================================================
-- 17. نظام الدردشة الذكي للدفعة (chat_rooms & chat_messages)
-- =============================================================================
create table if not exists public.chat_rooms (
  id text primary key check (id in ('general', 'group_a', 'group_b')),
  name text not null,
  description text not null default '',
  is_locked boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.chat_rooms (id, name, description, is_locked)
values
  ('general', 'عام للدفعة', 'غرفة النقاش العام لجميع طلاب الدفعة', false),
  ('group_a', 'مجموعة A', 'غرفة نقاش وتعاون طلاب مجموعة A', false),
  ('group_b', 'مجموعة B', 'غرفة نقاش وتعاون طلاب مجموعة B', false)
on conflict (id) do nothing;

drop trigger if exists set_chat_rooms_updated_at on public.chat_rooms;
create trigger set_chat_rooms_updated_at
  before update on public.chat_rooms
  for each row execute function public.handle_updated_at();

alter table public.chat_rooms enable row level security;

drop policy if exists "chat_rooms_select_authenticated" on public.chat_rooms;
create policy "chat_rooms_select_authenticated"
  on public.chat_rooms for select
  to authenticated
  using (true);

drop policy if exists "chat_rooms_insert_admin" on public.chat_rooms;
create policy "chat_rooms_insert_admin"
  on public.chat_rooms for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "chat_rooms_update_admin" on public.chat_rooms;
create policy "chat_rooms_update_admin"
  on public.chat_rooms for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "chat_rooms_delete_admin" on public.chat_rooms;
create policy "chat_rooms_delete_admin"
  on public.chat_rooms for delete
  to authenticated
  using (public.is_admin());

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sender_name text not null default '',
  sender_group text not null default 'A' check (sender_group in ('A', 'B')),
  content text not null check (char_length(trim(content)) > 0 and char_length(content) <= 4000),
  course_tag text,
  is_pinned boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_room_created
  on public.chat_messages(room_id, created_at asc);

create index if not exists idx_chat_messages_room_pinned
  on public.chat_messages(room_id, is_pinned)
  where is_pinned = true;

create index if not exists idx_chat_messages_course_tag
  on public.chat_messages(room_id, course_tag);

alter table public.chat_messages enable row level security;

drop policy if exists "chat_messages_select_authenticated" on public.chat_messages;
create policy "chat_messages_select_authenticated"
  on public.chat_messages for select
  to authenticated
  using (true);

drop policy if exists "chat_messages_insert_unlocked_or_admin" on public.chat_messages;
create policy "chat_messages_insert_unlocked_or_admin"
  on public.chat_messages for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      public.is_admin()
      or exists (
        select 1 from public.chat_rooms r
        where r.id = room_id and r.is_locked = false
      )
    )
  );

drop policy if exists "chat_messages_update_admin" on public.chat_messages;
create policy "chat_messages_update_admin"
  on public.chat_messages for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "chat_messages_delete_own_or_admin" on public.chat_messages;
create policy "chat_messages_delete_own_or_admin"
  on public.chat_messages for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_rooms'
  ) then
    alter publication supabase_realtime add table public.chat_rooms;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end
$$;
