-- =============================================================================
-- UniFlow Attendance V2 - Phase 3.5: M1 Timetable Cleanup, Auto-Sessions,
-- Excuses, Staff Announcements & Anti-Takeover Hardening
-- Safe to re-run (idempotent) on uniflow-staging / production.
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. Anti-Takeover Hardening Columns on public.user_roles
-- =============================================================================
alter table public.user_roles
  add column if not exists is_suspended boolean not null default false;

alter table public.user_roles
  add column if not exists suspended_at timestamptz;

alter table public.user_roles
  add column if not exists suspended_reason text;

alter table public.user_roles
  add column if not exists suspended_by uuid references auth.users(id) on delete set null;

alter table public.user_roles
  add column if not exists last_login_ip text;

alter table public.user_roles
  add column if not exists last_login_ua text;

alter table public.user_roles
  add column if not exists last_login_at timestamptz;

create index if not exists idx_user_roles_is_suspended
  on public.user_roles(is_suspended);

-- =============================================================================
-- 2. Schedule & Auto-Session Columns on public.course_sections & attendance_sessions
-- =============================================================================
alter table public.course_sections
  add column if not exists room_name text not null default '';

alter table public.course_sections
  add column if not exists instructor_name text not null default '';

alter table public.course_sections
  add column if not exists auto_open_enabled boolean not null default true;

alter table public.course_sections
  add column if not exists auto_close_minutes integer not null default 60;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_course_sections_auto_close_minutes'
      and conrelid = 'public.course_sections'::regclass
  ) then
    alter table public.course_sections
      add constraint chk_course_sections_auto_close_minutes
      check (auto_close_minutes in (60, 90));
  end if;
end;
$$;

-- Keep legacy room/lecturer_name and new room_name/instructor_name in sync
update public.course_sections
set room_name = room
where coalesce(trim(room_name), '') = '' and coalesce(trim(room), '') <> '';

update public.course_sections
set instructor_name = lecturer_name
where coalesce(trim(instructor_name), '') = '' and coalesce(trim(lecturer_name), '') <> '';

create index if not exists idx_course_sections_day_start
  on public.course_sections(term_id, day_of_week, start_time);

-- Allow system auto-opened sessions even when lecturer_user_id has not been linked yet
alter table public.attendance_sessions
  alter column lecturer_user_id drop not null;

alter table public.attendance_sessions
  add column if not exists is_auto_opened boolean not null default false;

alter table public.attendance_sessions
  add column if not exists is_override_session boolean not null default false;

alter table public.attendance_sessions
  add column if not exists override_reason text;

-- =============================================================================
-- 3. Cleanup M2 Students, Malformed Day/Time Courses & Seed 18 Official M1 Sections
-- =============================================================================
do $$
declare
  v_term_id uuid;
  v_program_id uuid;
  v_course_id uuid;
  v_section_id uuid;
  v_existing_lecturer_id uuid;
  v_rec record;
  v_valid_section_ids uuid[] := '{}'::uuid[];
begin
  -- 3A. Remove all M2 / C / D students cleanly (NEVER touch 202530100072 or M1 students)
  delete from public.attendance_records ar
  where ar.student_academic_id in (
    select sr.academic_id
    from public.students_roster sr
    where sr.academic_id <> '202530100072'
      and (
        replace(trim(coalesce(sr.theory_group, '')), ' ', '') in ('م2', '2', 'الثانية', 'الثانيه', 'مجموعة2', 'المجموعةالثانية')
        or upper(trim(coalesce(sr.practical_group, ''))) in ('C', 'D', 'ج', 'د')
      )
  );

  delete from public.student_enrollments se
  where se.student_academic_id in (
    select sr.academic_id
    from public.students_roster sr
    where sr.academic_id <> '202530100072'
      and (
        replace(trim(coalesce(sr.theory_group, '')), ' ', '') in ('م2', '2', 'الثانية', 'الثانيه', 'مجموعة2', 'المجموعةالثانية')
        or upper(trim(coalesce(sr.practical_group, ''))) in ('C', 'D', 'ج', 'د')
      )
  );

  delete from public.students_roster sr
  where sr.academic_id <> '202530100072'
    and (
      replace(trim(coalesce(sr.theory_group, '')), ' ', '') in ('م2', '2', 'الثانية', 'الثانيه', 'مجموعة2', 'المجموعةالثانية')
      or upper(trim(coalesce(sr.practical_group, ''))) in ('C', 'D', 'ج', 'د')
    );

  -- Normalize remaining students' theory_group to م1 when blank
  update public.students_roster
  set theory_group = 'م1'
  where coalesce(trim(theory_group), '') = ''
    or replace(trim(theory_group), ' ', '') in ('1', 'م1', 'الأولى', 'الاولى');

  -- 3B. Remove M2 / C / D sections and malformed day/time sections
  delete from public.course_sections cs
  where replace(trim(coalesce(cs.target_group, '')), ' ', '') ~* '(م2|الثانية|الثانيه|\mC\M|\mD\M)'
     or exists (
       select 1
       from public.courses c
       where c.id = cs.course_id
         and c.program_id is not null
         and (
           trim(c.name) ~ '^[0-9]{1,2}:[0-9]{2}'
           or trim(c.name) in (
             'اليوم', 'السبت', 'الأحد', 'الاحد', 'الإثنين', 'الاثنين',
             'الثلاثاء', 'الأربعاء', 'الاربعاء', 'الخميس', 'الجمعة',
             'وقت البداية', 'وقت النهاية', 'الوقت', 'الفترة', 'القاعة', 'المعمل',
             '08:00', '10:00', '12:00', '14:00', '16:00'
           )
           or trim(c.name) ~* '^(اليوم|وقت|08:00|10:00|12:00|14:00|16:00)'
         )
     );

  -- Remove malformed courses (strictly program-scoped, preserving UniFlow v1 personal courses)
  delete from public.courses c
  where c.program_id is not null
    and (
      trim(c.name) ~ '^[0-9]{1,2}:[0-9]{2}'
      or trim(c.name) in (
        'اليوم', 'السبت', 'الأحد', 'الاحد', 'الإثنين', 'الاثنين',
        'الثلاثاء', 'الأربعاء', 'الاربعاء', 'الخميس', 'الجمعة',
        'وقت البداية', 'وقت النهاية', 'الوقت', 'الفترة', 'القاعة', 'المعمل',
        '08:00', '10:00', '12:00', '14:00', '16:00'
      )
      or trim(c.name) ~* '^(اليوم|وقت|08:00|10:00|12:00|14:00|16:00)'
    );

  -- 3C. Resolve Active Term & IT Program
  select id into v_term_id
  from public.academic_terms
  where is_active = true
  order by created_at desc
  limit 1;

  if v_term_id is null then
    insert into public.academic_terms (name, is_active)
    values ('الفصل الدراسي الثاني 2026-2027', true)
    on conflict (name) do update set is_active = true
    returning id into v_term_id;
  end if;

  select id into v_program_id
  from public.programs
  where program_name ilike '%تقنية معلومات%'
  order by created_at asc
  limit 1;

  if v_program_id is null then
    select id into v_program_id
    from public.programs
    order by created_at asc
    limit 1;
  end if;

  if v_program_id is null then
    insert into public.programs (college_name, program_name, study_type)
    values ('كلية الحاسبات وتكنولوجيا المعلومات', 'تقنية معلومات', 'انتظام - بنين')
    on conflict (college_name, program_name, study_type) do update
      set program_name = excluded.program_name
    returning id into v_program_id;
  end if;

  -- 3D. Ensure the 9 Canonical M1 Courses Exist Cleanly
  for v_rec in
    select * from (values
      ('WEB101',  'تصميم الويب',               'core', 'الأول', '#1E40AF'),
      ('CS102',   'برمجة الحاسوب (2)',         'core', 'الأول', '#2563EB'),
      ('DLD102',  'التصميم المنطقي الرقمي',    'core', 'الأول', '#0F766E'),
      ('STAT201', 'الإحصاء والاحتمالات',       'core', 'الأول', '#D97706'),
      ('MATH102', 'الرياضيات (2)',             'core', 'الأول', '#7C3AED'),
      ('ARB102',  'مهارات اللغة العربية (2)',  'core', 'الأول', '#059669'),
      ('ENG102',  'مهارات اللغة الإنجليزية (2)','core','الأول', '#0284C7'),
      ('CS101',   'برمجة حاسوب (1)',           'core', 'الأول', '#B45309'),
      ('IT101',   'أساسيات تقنية المعلومات',   'core', 'الأول', '#4338CA')
    ) as t(code, name, course_type, level, color)
  loop
    select id into v_course_id
    from public.courses
    where program_id = v_program_id
      and upper(trim(code)) = upper(v_rec.code)
    limit 1;

    if v_course_id is null then
      select id into v_course_id
      from public.courses
      where program_id = v_program_id
        and trim(name) = trim(v_rec.name)
      limit 1;
    end if;

    if v_course_id is null then
      insert into public.courses (
        user_id, code, name, course_type, program_id, level,
        is_remedial, absence_limit_percent, color, instructor
      )
      values (
        null, v_rec.code, v_rec.name, v_rec.course_type, v_program_id, v_rec.level,
        false, 25, v_rec.color, ''
      )
      returning id into v_course_id;
    else
      update public.courses
      set name = v_rec.name,
          code = v_rec.code,
          level = v_rec.level,
          absence_limit_percent = coalesce(absence_limit_percent, 25)
      where id = v_course_id;
    end if;
  end loop;

  -- 3E. Upsert the EXACT 18 Official M1 Sections (0=Sun..6=Sat)
  for v_rec in
    select * from (values
      -- Saturday (6)
      (6, '08:00'::time, '10:00'::time, 'WEB101',  'theory',    'م1', 'أ. محمد الحكيم',          'ق 504'),
      (6, '10:00'::time, '12:00'::time, 'CS102',   'practical', 'B',  'أ. مروان',                'معمل 401'),
      (6, '12:00'::time, '14:00'::time, 'DLD102',  'practical', 'A',  'أ. آثار العبسي',          'معمل التصميم الرقمي ق طبية'),
      (6, '12:00'::time, '14:00'::time, 'WEB101',  'practical', 'B',  'أ. محمد الحكيم',          'معمل 501'),
      -- Sunday (0)
      (0, '08:00'::time, '10:00'::time, 'STAT201', 'tutorial',  'A',  'أ. آلاء مريط',            'معمل 201 ق طبية'),
      (0, '08:00'::time, '10:00'::time, 'DLD102',  'practical', 'B',  'أ. آثار العبسي',          'معمل الجرافكس'),
      (0, '10:00'::time, '12:00'::time, 'MATH102', 'theory',    'م1', 'د. رفعت الأنوري',         'ق 505'),
      (0, '12:00'::time, '14:00'::time, 'ARB102',  'theory',    'م1', 'أ. محمود الفضلي',         'ق الشهيد أبو طالب'),
      -- Monday (1)
      (1, '08:00'::time, '10:00'::time, 'DLD102',  'theory',    'م1', 'د. وليد شاهر',            'ق الشهيد أبو طالب'),
      (1, '10:00'::time, '12:00'::time, 'STAT201', 'tutorial',  'B',  'أ. آلاء مريط',            'معمل الجرافكس'),
      (1, '12:00'::time, '14:00'::time, 'ENG102',  'theory',    'م1', 'أ. عاصم العرجاجي',        'ق الشهيد أبو طالب'),
      -- Tuesday (2)
      (2, '08:00'::time, '10:00'::time, 'CS102',   'theory',    'م1', 'أ. محمد السوطي',          'ق 504'),
      (2, '10:00'::time, '12:00'::time, 'CS101',   'theory',    'م1', 'د. نبيل المخلافي',        'ق 404'),
      (2, '12:00'::time, '14:00'::time, 'STAT201', 'theory',    'م1', 'د. عبدالعزيز شايع',       'ق 404'),
      (2, '14:00'::time, '16:00'::time, 'MATH102', 'tutorial',  'م1', 'د. رفعت الأنوري',         'ق 505'),
      -- Wednesday (3)
      (3, '08:00'::time, '10:00'::time, 'IT101',   'theory',    'م1', 'أ.م.د. عبداللطيف غلاب',   'ق 508'),
      (3, '10:00'::time, '12:00'::time, 'WEB101',  'practical', 'A',  'أ. محمد الحكيم',          'معمل 502'),
      (3, '12:00'::time, '14:00'::time, 'CS102',   'practical', 'A',  'أ. مروان',                'معمل مركز الحاسوب')
    ) as s(day_of_week, start_time, end_time, course_code, section_type, target_group, instructor_name, room_name)
  loop
    select id into v_course_id
    from public.courses
    where program_id = v_program_id
      and upper(trim(code)) = upper(v_rec.course_code)
    limit 1;

    -- Preserve any already-assigned lecturer_user_id on a matching section
    select id, lecturer_user_id into v_section_id, v_existing_lecturer_id
    from public.course_sections
    where term_id = v_term_id
      and course_id = v_course_id
      and section_type = v_rec.section_type
      and trim(target_group) = trim(v_rec.target_group)
    order by created_at asc
    limit 1;

    if v_section_id is null then
      insert into public.course_sections (
        course_id, term_id, section_type, target_group,
        lecturer_user_id, lecturer_name, instructor_name,
        room, room_name, day_of_week, start_time, end_time,
        auto_open_enabled, auto_close_minutes
      )
      values (
        v_course_id, v_term_id, v_rec.section_type, v_rec.target_group,
        null, v_rec.instructor_name, v_rec.instructor_name,
        v_rec.room_name, v_rec.room_name, v_rec.day_of_week, v_rec.start_time, v_rec.end_time,
        true, 60
      )
      returning id into v_section_id;
    else
      update public.course_sections
      set lecturer_name = v_rec.instructor_name,
          instructor_name = v_rec.instructor_name,
          room = v_rec.room_name,
          room_name = v_rec.room_name,
          day_of_week = v_rec.day_of_week,
          start_time = v_rec.start_time,
          end_time = v_rec.end_time,
          auto_open_enabled = coalesce(auto_open_enabled, true),
          auto_close_minutes = case when auto_close_minutes in (60, 90) then auto_close_minutes else 60 end
      where id = v_section_id;
    end if;

    v_valid_section_ids := array_append(v_valid_section_ids, v_section_id);
  end loop;

  -- Remove any leftover duplicate or non-M1 sections for this program & active term
  delete from public.course_sections cs
  where cs.term_id = v_term_id
    and cs.course_id in (select id from public.courses where program_id = v_program_id)
    and not (cs.id = any(v_valid_section_ids));

  -- Remove orphaned program courses that have zero sections left
  delete from public.courses c
  where c.program_id = v_program_id
    and upper(trim(c.code)) not in (
      'WEB101', 'CS102', 'DLD102', 'STAT201', 'MATH102', 'ARB102', 'ENG102', 'CS101', 'IT101'
    )
    and not exists (
      select 1 from public.course_sections cs where cs.course_id = c.id
    );

  -- 3F. Re-enroll all M1 students automatically into their matching official sections
  --     - target_group = 'م1': all M1 students
  --     - target_group = 'A': students with practical_group = 'A'
  --     - target_group = 'B': students with practical_group = 'B'
  delete from public.student_enrollments se
  using public.course_sections cs, public.students_roster sr
  where se.section_id = cs.id
    and se.student_academic_id = sr.academic_id
    and cs.id = any(v_valid_section_ids)
    and (
      (cs.target_group = 'A' and upper(trim(coalesce(sr.practical_group, ''))) <> 'A')
      or (cs.target_group = 'B' and upper(trim(coalesce(sr.practical_group, ''))) <> 'B')
    );

  insert into public.student_enrollments (student_academic_id, section_id)
  select sr.academic_id, cs.id
  from public.students_roster sr
  join public.course_sections cs on cs.id = any(v_valid_section_ids)
  where (sr.program_id = v_program_id or sr.program_id is null)
    and (
      (cs.target_group = 'م1' and coalesce(trim(sr.theory_group), 'م1') in ('م1', '1', ''))
      or (cs.target_group = 'A' and upper(trim(coalesce(sr.practical_group, ''))) = 'A')
      or (cs.target_group = 'B' and upper(trim(coalesce(sr.practical_group, ''))) = 'B')
    )
  on conflict (student_academic_id, section_id) do nothing;
end;
$$;

-- =============================================================================
-- 4. Student Attendance Excuses Table (public.attendance_excuses)
-- =============================================================================
create table if not exists public.attendance_excuses (
  id uuid primary key default gen_random_uuid(),
  student_id text not null references public.students_roster(academic_id) on delete cascade,
  section_id uuid not null references public.course_sections(id) on delete cascade,
  session_id uuid references public.attendance_sessions(id) on delete set null,
  lecture_date date not null default current_date,
  reason_text text not null check (char_length(trim(reason_text)) >= 5 and char_length(reason_text) <= 2000),
  attachment_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists idx_attendance_excuses_section_status
  on public.attendance_excuses(section_id, status, created_at desc);

create index if not exists idx_attendance_excuses_student
  on public.attendance_excuses(student_id, created_at desc);

alter table public.attendance_excuses enable row level security;

drop policy if exists "attendance_excuses_select_scoped" on public.attendance_excuses;
create policy "attendance_excuses_select_scoped" on public.attendance_excuses
  for select to authenticated
  using (
    public.get_my_role() = 'super_admin'
    or student_id = public.get_my_academic_id()
    or public.is_lecturer_of_section(section_id)
    or public.is_coordinator_of_section(section_id)
  );

drop policy if exists "attendance_excuses_insert_student" on public.attendance_excuses;
create policy "attendance_excuses_insert_student" on public.attendance_excuses
  for insert to authenticated
  with check (
    student_id = public.get_my_academic_id()
    and status = 'pending'
    and public.is_student_enrolled_in_section(section_id)
  );

drop policy if exists "attendance_excuses_update_staff" on public.attendance_excuses;
create policy "attendance_excuses_update_staff" on public.attendance_excuses
  for update to authenticated
  using (
    public.get_my_role() = 'super_admin'
    or public.is_lecturer_of_section(section_id)
  )
  with check (
    public.get_my_role() = 'super_admin'
    or public.is_lecturer_of_section(section_id)
  );

-- =============================================================================
-- 5. Anti-Takeover Hardening Tables (staff_security_events & staff_login_attempts)
-- =============================================================================
create table if not exists public.staff_security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email text,
  event_type text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  ip_address text,
  user_agent text,
  reason text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_security_events_created
  on public.staff_security_events(created_at desc);

create index if not exists idx_staff_security_events_user
  on public.staff_security_events(user_id, created_at desc);

alter table public.staff_security_events enable row level security;
revoke insert, update, delete on public.staff_security_events from anon, authenticated;

drop policy if exists "staff_security_events_select_super_admin" on public.staff_security_events;
create policy "staff_security_events_select_super_admin" on public.staff_security_events
  for select to authenticated
  using (public.get_my_role() = 'super_admin');

-- Login attempts table: strictly service_role ONLY (no client access)
create table if not exists public.staff_login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text,
  ip_address text not null,
  user_agent text,
  succeeded boolean not null default false,
  failure_reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_login_attempts_email_created
  on public.staff_login_attempts(email, created_at desc);

create index if not exists idx_staff_login_attempts_ip_created
  on public.staff_login_attempts(ip_address, created_at desc);

alter table public.staff_login_attempts enable row level security;
revoke all on public.staff_login_attempts from anon, authenticated;

-- =============================================================================
-- 6. Staff Exam News & Announcements (public.staff_announcements)
-- =============================================================================
create table if not exists public.staff_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) >= 2 and char_length(title) <= 200),
  body text not null check (char_length(trim(body)) >= 2 and char_length(body) <= 4000),
  category text not null default 'announcement' check (category in ('exam', 'announcement', 'schedule_change', 'urgent')),
  target_scope text not null default 'all_m1' check (target_scope in ('all_m1', 'group_A', 'group_B', 'section')),
  section_id uuid references public.course_sections(id) on delete set null,
  exam_date timestamptz,
  is_pinned boolean not null default false,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null default '',
  author_role text not null check (author_role in ('super_admin', 'coordinator', 'lecturer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_staff_announcements_updated_at on public.staff_announcements;
create trigger set_staff_announcements_updated_at
  before update on public.staff_announcements
  for each row execute function public.handle_updated_at();

create index if not exists idx_staff_announcements_pinned_created
  on public.staff_announcements(is_pinned desc, created_at desc);

create index if not exists idx_staff_announcements_scope_section
  on public.staff_announcements(target_scope, section_id);

create or replace function public.get_my_practical_group()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select upper(trim(coalesce(sr.practical_group, '')))
  from public.students_roster sr
  where sr.user_id = auth.uid()
  limit 1;
$$;

grant execute on function public.get_my_practical_group() to authenticated;

alter table public.staff_announcements enable row level security;
-- Writes go strictly through Zero-Trust server API routes using service_role
revoke insert, update, delete on public.staff_announcements from anon, authenticated;

drop policy if exists "staff_announcements_select_scoped" on public.staff_announcements;
create policy "staff_announcements_select_scoped" on public.staff_announcements
  for select to authenticated
  using (
    public.get_my_role() in ('super_admin', 'coordinator', 'lecturer')
    or target_scope = 'all_m1'
    or (target_scope = 'group_A' and public.get_my_practical_group() = 'A')
    or (target_scope = 'group_B' and public.get_my_practical_group() = 'B')
    or (
      target_scope = 'section'
      and section_id is not null
      and public.is_student_enrolled_in_section(section_id)
    )
  );
