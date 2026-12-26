-- =============================================================================
-- UniFlow Attendance V2 - Phase 1: Core Architecture & Zero-Trust Security
-- Additive-Only Migration: Preserves all existing UniFlow tables, data & auth.
-- Safe to re-run (idempotent).
-- =============================================================================

create extension if not exists "pgcrypto";

-- Ensure standard updated_at trigger helper exists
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
-- 1. academic_terms
-- =============================================================================
create table if not exists public.academic_terms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_academic_terms_is_active
  on public.academic_terms(is_active);

-- =============================================================================
-- 2. programs
-- =============================================================================
create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  college_name text not null,
  program_name text not null,
  study_type text not null,
  created_at timestamptz not null default now(),
  constraint uq_programs_college_name_study unique (college_name, program_name, study_type)
);

-- =============================================================================
-- 3. user_roles (Strict Zero-Trust: SELECT own row only; writes via service_role)
-- =============================================================================
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('student', 'lecturer', 'coordinator', 'super_admin')),
  program_id uuid references public.programs(id) on delete set null,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_roles_role on public.user_roles(role);
create index if not exists idx_user_roles_program_id on public.user_roles(program_id);

-- =============================================================================
-- 4. students_roster
-- =============================================================================
create table if not exists public.students_roster (
  academic_id text primary key check (academic_id ~ '^[0-9]{12}$'),
  full_name text not null,
  university_email text generated always as (academic_id || '@student.ust.edu.ye') stored,
  program_id uuid references public.programs(id) on delete set null,
  level text not null default '',
  theory_group text not null default '',
  practical_group text not null default '',
  user_id uuid unique references auth.users(id) on delete set null,
  bound_device_id text,
  activation_code_hash text,
  is_activated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_students_roster_updated_at on public.students_roster;
create trigger set_students_roster_updated_at
  before update on public.students_roster
  for each row execute function public.handle_updated_at();

create index if not exists idx_students_roster_user_id
  on public.students_roster(user_id);
create index if not exists idx_students_roster_program_id
  on public.students_roster(program_id);

-- =============================================================================
-- 5. courses (Additive-Only extension of existing public.courses table)
-- =============================================================================
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  name text not null,
  code text not null,
  instructor text not null default '',
  color text not null default '#1E40AF',
  credit_hours integer not null default 3 check (credit_hours >= 0 and credit_hours <= 12),
  drive_folder_url text not null default '',
  course_type text not null default 'core',
  program_id uuid references public.programs(id) on delete set null,
  level text,
  is_remedial boolean not null default false,
  absence_limit_percent integer not null default 25 check (absence_limit_percent >= 1 and absence_limit_percent <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Additive columns when public.courses already exists from UniFlow v1
alter table public.courses
  add column if not exists course_type text not null default 'core';
alter table public.courses
  add column if not exists program_id uuid references public.programs(id) on delete set null;
alter table public.courses
  add column if not exists level text;
alter table public.courses
  add column if not exists is_remedial boolean not null default false;
alter table public.courses
  add column if not exists absence_limit_percent integer not null default 25;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_courses_absence_limit_percent'
      and conrelid = 'public.courses'::regclass
  ) then
    alter table public.courses
      add constraint chk_courses_absence_limit_percent
      check (absence_limit_percent >= 1 and absence_limit_percent <= 100);
  end if;
end;
$$;

create index if not exists idx_courses_program_id
  on public.courses(program_id);

-- =============================================================================
-- 6. course_sections
-- =============================================================================
create table if not exists public.course_sections (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  term_id uuid not null references public.academic_terms(id) on delete restrict,
  section_type text not null check (section_type in ('theory', 'practical', 'tutorial', 'remedial', 'activity')),
  target_group text not null default '',
  lecturer_user_id uuid references auth.users(id) on delete set null,
  room text not null default '',
  day_of_week integer check (day_of_week >= 0 and day_of_week <= 6),
  start_time time,
  end_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_course_sections_updated_at on public.course_sections;
create trigger set_course_sections_updated_at
  before update on public.course_sections
  for each row execute function public.handle_updated_at();

create index if not exists idx_course_sections_course_id
  on public.course_sections(course_id);
create index if not exists idx_course_sections_lecturer_term
  on public.course_sections(lecturer_user_id, term_id);

-- =============================================================================
-- 7. student_enrollments
-- =============================================================================
create table if not exists public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_academic_id text not null references public.students_roster(academic_id) on delete cascade,
  section_id uuid not null references public.course_sections(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint uq_student_enrollments_student_section unique (student_academic_id, section_id)
);

create index if not exists idx_student_enrollments_student_section
  on public.student_enrollments(student_academic_id, section_id);
create index if not exists idx_student_enrollments_section_id
  on public.student_enrollments(section_id);

-- =============================================================================
-- 8. attendance_sessions
-- =============================================================================
create table if not exists public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.course_sections(id) on delete cascade,
  lecturer_user_id uuid not null references auth.users(id) on delete restrict,
  session_date date not null default current_date,
  is_open boolean not null default true,
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);

create index if not exists idx_attendance_sessions_section_open
  on public.attendance_sessions(section_id, is_open);
create index if not exists idx_attendance_sessions_lecturer
  on public.attendance_sessions(lecturer_user_id);

-- =============================================================================
-- 9. attendance_session_secrets (Zero-Trust: service_role ONLY)
-- =============================================================================
create table if not exists public.attendance_session_secrets (
  session_id uuid primary key references public.attendance_sessions(id) on delete cascade,
  secret_seed text not null,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 10. attendance_records
-- =============================================================================
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.attendance_sessions(id) on delete cascade,
  student_academic_id text not null references public.students_roster(academic_id) on delete cascade,
  status text not null check (status in ('present', 'absent', 'excused')),
  method text not null check (method in ('qr', 'code', 'manual')),
  receipt_code text unique,
  device_id text,
  marked_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint uq_attendance_records_session_student unique (session_id, student_academic_id)
);

create index if not exists idx_attendance_records_session_student
  on public.attendance_records(session_id, student_academic_id);
create index if not exists idx_attendance_records_student
  on public.attendance_records(student_academic_id);

-- =============================================================================
-- 11. audit_logs (Append-Only Immutable Audit Trail)
-- =============================================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role text,
  action text not null,
  target_table text not null,
  target_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at
  on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_target
  on public.audit_logs(target_table, target_id);

-- Enforce immutability of audit_logs at the database trigger level
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_logs is append-only; UPDATE and DELETE are forbidden.';
end;
$$;

drop trigger if exists trg_audit_logs_no_update on public.audit_logs;
create trigger trg_audit_logs_no_update
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_log_mutation();

-- =============================================================================
-- SECURITY DEFINER Helper Functions (Recursion-Safe RLS Helpers)
-- =============================================================================

create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select ur.role
  from public.user_roles ur
  where ur.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.get_my_program_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select ur.program_id
  from public.user_roles ur
  where ur.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.get_my_academic_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select sr.academic_id
  from public.students_roster sr
  where sr.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.is_lecturer_of_section(p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.course_sections cs
    where cs.id = p_section_id
      and cs.lecturer_user_id = auth.uid()
  );
$$;

create or replace function public.is_coordinator_of_section(p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.course_sections cs
    join public.courses c on c.id = cs.course_id
    where cs.id = p_section_id
      and public.get_my_role() = 'coordinator'
      and c.program_id is not null
      and c.program_id = public.get_my_program_id()
  );
$$;

create or replace function public.is_student_enrolled_in_section(p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.student_enrollments se
    where se.section_id = p_section_id
      and se.student_academic_id = public.get_my_academic_id()
  );
$$;

create or replace function public.is_lecturer_of_student(p_academic_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.student_enrollments se
    join public.course_sections cs on cs.id = se.section_id
    where se.student_academic_id = p_academic_id
      and cs.lecturer_user_id = auth.uid()
  );
$$;

create or replace function public.is_coordinator_of_audit_log(
  p_target_table text,
  p_target_id text,
  p_old_data jsonb,
  p_new_data jsonb
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    public.get_my_role() = 'coordinator'
    and public.get_my_program_id() is not null
    and (
      coalesce(p_new_data->>'program_id', p_old_data->>'program_id') = public.get_my_program_id()::text
      or (
        p_target_table = 'students_roster'
        and exists (
          select 1
          from public.students_roster sr
          where sr.academic_id = p_target_id
            and sr.program_id = public.get_my_program_id()
        )
      )
      or (
        p_target_table = 'courses'
        and exists (
          select 1
          from public.courses c
          where c.id::text = p_target_id
            and c.program_id = public.get_my_program_id()
        )
      )
    )
  );
$$;

grant execute on function public.get_my_role() to authenticated;
grant execute on function public.get_my_program_id() to authenticated;
grant execute on function public.get_my_academic_id() to authenticated;
grant execute on function public.is_lecturer_of_section(uuid) to authenticated;
grant execute on function public.is_coordinator_of_section(uuid) to authenticated;
grant execute on function public.is_student_enrolled_in_section(uuid) to authenticated;
grant execute on function public.is_lecturer_of_student(text) to authenticated;
grant execute on function public.is_coordinator_of_audit_log(text, text, jsonb, jsonb) to authenticated;

-- =============================================================================
-- Enable Row-Level Security (RLS) on ALL Attendance Core Tables
-- =============================================================================
alter table public.academic_terms enable row level security;
alter table public.programs enable row level security;
alter table public.user_roles enable row level security;
alter table public.students_roster enable row level security;
alter table public.courses enable row level security;
alter table public.course_sections enable row level security;
alter table public.student_enrollments enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_session_secrets enable row level security;
alter table public.attendance_records enable row level security;
alter table public.audit_logs enable row level security;

-- =============================================================================
-- Privilege Hardening (Defense-in-Depth alongside RLS)
-- =============================================================================

-- user_roles: No client writes allowed under any circumstances
revoke insert, update, delete on public.user_roles from anon, authenticated;

-- attendance_session_secrets: Completely sealed from anon and authenticated
revoke all on public.attendance_session_secrets from anon, authenticated;

-- audit_logs: Append-only; no client UPDATE/DELETE/INSERT
revoke insert, update, delete on public.audit_logs from anon, authenticated;

-- =============================================================================
-- RLS Policies
-- =============================================================================

-- 1) academic_terms: authenticated read; super_admin full management
drop policy if exists "academic_terms_select_authenticated" on public.academic_terms;
create policy "academic_terms_select_authenticated" on public.academic_terms
  for select to authenticated
  using (true);

drop policy if exists "academic_terms_manage_super_admin" on public.academic_terms;
create policy "academic_terms_manage_super_admin" on public.academic_terms
  for all to authenticated
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

-- 2) programs: authenticated read; super_admin full management
drop policy if exists "programs_select_authenticated" on public.programs;
create policy "programs_select_authenticated" on public.programs
  for select to authenticated
  using (true);

drop policy if exists "programs_manage_super_admin" on public.programs;
create policy "programs_manage_super_admin" on public.programs
  for all to authenticated
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

-- 3) user_roles: SELECT own row ONLY. Zero INSERT/UPDATE/DELETE policies.
drop policy if exists "user_roles_select_own" on public.user_roles;
create policy "user_roles_select_own" on public.user_roles
  for select to authenticated
  using (user_id = auth.uid());

-- 4) students_roster:
--    - Student (and super_admin using student portal): SELECT own row
--    - Lecturer: SELECT students enrolled in their sections
--    - Coordinator: SELECT/INSERT/UPDATE/DELETE students in their program_id
--    - super_admin: full administrative access
drop policy if exists "students_roster_select_scoped" on public.students_roster;
create policy "students_roster_select_scoped" on public.students_roster
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.get_my_role() = 'super_admin'
    or (
      public.get_my_role() = 'coordinator'
      and program_id is not null
      and program_id = public.get_my_program_id()
    )
    or (
      public.get_my_role() = 'lecturer'
      and public.is_lecturer_of_student(academic_id)
    )
  );

drop policy if exists "students_roster_manage_coordinator" on public.students_roster;
create policy "students_roster_manage_coordinator" on public.students_roster
  for all to authenticated
  using (
    public.get_my_role() = 'coordinator'
    and program_id is not null
    and program_id = public.get_my_program_id()
  )
  with check (
    public.get_my_role() = 'coordinator'
    and program_id is not null
    and program_id = public.get_my_program_id()
  );

drop policy if exists "students_roster_manage_super_admin" on public.students_roster;
create policy "students_roster_manage_super_admin" on public.students_roster
  for all to authenticated
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

-- 5) courses (Additive policies; existing UniFlow v1 policies are preserved!)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'courses'
      and policyname = 'courses_select_authenticated'
  ) then
    create policy "courses_select_authenticated" on public.courses
      for select to authenticated
      using (true);
  end if;
end;
$$;

drop policy if exists "courses_manage_coordinator" on public.courses;
create policy "courses_manage_coordinator" on public.courses
  for all to authenticated
  using (
    public.get_my_role() = 'coordinator'
    and program_id is not null
    and program_id = public.get_my_program_id()
  )
  with check (
    public.get_my_role() = 'coordinator'
    and program_id is not null
    and program_id = public.get_my_program_id()
  );

drop policy if exists "courses_manage_super_admin" on public.courses;
create policy "courses_manage_super_admin" on public.courses
  for all to authenticated
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

-- 6) course_sections:
--    - Student (and super_admin in student view): SELECT enrolled sections
--    - Lecturer: SELECT assigned sections
--    - Coordinator: manage sections for courses in their program_id
--    - super_admin: full management
drop policy if exists "course_sections_select_scoped" on public.course_sections;
create policy "course_sections_select_scoped" on public.course_sections
  for select to authenticated
  using (
    public.get_my_role() = 'super_admin'
    or lecturer_user_id = auth.uid()
    or public.is_student_enrolled_in_section(id)
    or public.is_coordinator_of_section(id)
  );

drop policy if exists "course_sections_manage_coordinator" on public.course_sections;
create policy "course_sections_manage_coordinator" on public.course_sections
  for all to authenticated
  using (public.is_coordinator_of_section(id))
  with check (
    public.get_my_role() = 'coordinator'
    and exists (
      select 1
      from public.courses c
      where c.id = course_id
        and c.program_id is not null
        and c.program_id = public.get_my_program_id()
    )
  );

drop policy if exists "course_sections_manage_super_admin" on public.course_sections;
create policy "course_sections_manage_super_admin" on public.course_sections
  for all to authenticated
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

-- 7) student_enrollments:
--    - Student: SELECT own enrollments
--    - Lecturer: SELECT enrollments in their assigned sections
--    - Coordinator: manage enrollments within their program_id
--    - super_admin: full management
drop policy if exists "student_enrollments_select_scoped" on public.student_enrollments;
create policy "student_enrollments_select_scoped" on public.student_enrollments
  for select to authenticated
  using (
    public.get_my_role() = 'super_admin'
    or student_academic_id = public.get_my_academic_id()
    or public.is_lecturer_of_section(section_id)
    or public.is_coordinator_of_section(section_id)
  );

drop policy if exists "student_enrollments_manage_coordinator" on public.student_enrollments;
create policy "student_enrollments_manage_coordinator" on public.student_enrollments
  for all to authenticated
  using (public.is_coordinator_of_section(section_id))
  with check (
    public.is_coordinator_of_section(section_id)
    and exists (
      select 1
      from public.students_roster sr
      where sr.academic_id = student_academic_id
        and sr.program_id = public.get_my_program_id()
    )
  );

drop policy if exists "student_enrollments_manage_super_admin" on public.student_enrollments;
create policy "student_enrollments_manage_super_admin" on public.student_enrollments
  for all to authenticated
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

-- 8) attendance_sessions:
--    - Student: SELECT sessions for their enrolled sections (never sees secret_seed)
--    - Lecturer: SELECT/INSERT/UPDATE/DELETE sessions for their own sections
--    - Coordinator: manage sessions for sections in their program_id
--    - super_admin: full management
drop policy if exists "attendance_sessions_select_scoped" on public.attendance_sessions;
create policy "attendance_sessions_select_scoped" on public.attendance_sessions
  for select to authenticated
  using (
    public.get_my_role() = 'super_admin'
    or lecturer_user_id = auth.uid()
    or public.is_lecturer_of_section(section_id)
    or public.is_coordinator_of_section(section_id)
    or public.is_student_enrolled_in_section(section_id)
  );

drop policy if exists "attendance_sessions_manage_lecturer" on public.attendance_sessions;
create policy "attendance_sessions_manage_lecturer" on public.attendance_sessions
  for all to authenticated
  using (
    public.get_my_role() = 'lecturer'
    and lecturer_user_id = auth.uid()
    and public.is_lecturer_of_section(section_id)
  )
  with check (
    public.get_my_role() = 'lecturer'
    and lecturer_user_id = auth.uid()
    and public.is_lecturer_of_section(section_id)
  );

drop policy if exists "attendance_sessions_manage_coordinator" on public.attendance_sessions;
create policy "attendance_sessions_manage_coordinator" on public.attendance_sessions
  for all to authenticated
  using (public.is_coordinator_of_section(section_id))
  with check (public.is_coordinator_of_section(section_id));

drop policy if exists "attendance_sessions_manage_super_admin" on public.attendance_sessions;
create policy "attendance_sessions_manage_super_admin" on public.attendance_sessions
  for all to authenticated
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

-- 9) attendance_session_secrets:
--    INTENTIONALLY NO POLICIES FOR authenticated OR anon.
--    All reads/writes MUST go through server-side service_role only.

-- 10) attendance_records:
--     - Student: SELECT own records only (inserts happen via verified server API)
--     - Lecturer: SELECT/INSERT/UPDATE/DELETE records for sessions in their sections
--     - Coordinator: manage records for sections in their program_id
--     - super_admin: full management
drop policy if exists "attendance_records_select_scoped" on public.attendance_records;
create policy "attendance_records_select_scoped" on public.attendance_records
  for select to authenticated
  using (
    public.get_my_role() = 'super_admin'
    or student_academic_id = public.get_my_academic_id()
    or exists (
      select 1
      from public.attendance_sessions s
      where s.id = session_id
        and (
          public.is_lecturer_of_section(s.section_id)
          or public.is_coordinator_of_section(s.section_id)
        )
    )
  );

drop policy if exists "attendance_records_manage_lecturer" on public.attendance_records;
create policy "attendance_records_manage_lecturer" on public.attendance_records
  for all to authenticated
  using (
    public.get_my_role() = 'lecturer'
    and exists (
      select 1
      from public.attendance_sessions s
      where s.id = session_id
        and public.is_lecturer_of_section(s.section_id)
    )
  )
  with check (
    public.get_my_role() = 'lecturer'
    and exists (
      select 1
      from public.attendance_sessions s
      where s.id = session_id
        and public.is_lecturer_of_section(s.section_id)
    )
  );

drop policy if exists "attendance_records_manage_coordinator" on public.attendance_records;
create policy "attendance_records_manage_coordinator" on public.attendance_records
  for all to authenticated
  using (
    exists (
      select 1
      from public.attendance_sessions s
      where s.id = session_id
        and public.is_coordinator_of_section(s.section_id)
    )
  )
  with check (
    exists (
      select 1
      from public.attendance_sessions s
      where s.id = session_id
        and public.is_coordinator_of_section(s.section_id)
    )
  );

drop policy if exists "attendance_records_manage_super_admin" on public.attendance_records;
create policy "attendance_records_manage_super_admin" on public.attendance_records
  for all to authenticated
  using (public.get_my_role() = 'super_admin')
  with check (public.get_my_role() = 'super_admin');

-- 11) audit_logs:
--     - super_admin: SELECT all
--     - coordinator: SELECT logs scoped to their program_id
--     - Everyone else: NO access; NO UPDATE/DELETE for anyone
drop policy if exists "audit_logs_select_super_admin" on public.audit_logs;
create policy "audit_logs_select_super_admin" on public.audit_logs
  for select to authenticated
  using (public.get_my_role() = 'super_admin');

drop policy if exists "audit_logs_select_coordinator" on public.audit_logs;
create policy "audit_logs_select_coordinator" on public.audit_logs
  for select to authenticated
  using (
    public.is_coordinator_of_audit_log(target_table, target_id, old_data, new_data)
  );
