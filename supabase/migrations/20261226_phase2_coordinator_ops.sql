-- =============================================================================
-- UniFlow Attendance V2 - Phase 2: Coordinator Operations & Unified Excel Import
-- Additive-Only Migration: Preserves all Phase 1 tables, data & RLS policies.
-- Safe to re-run (idempotent).
-- =============================================================================

-- 1. user_roles: add optional display_name for staff directory presentation
alter table public.user_roles
  add column if not exists display_name text not null default '';

-- 2. students_roster: operational tracking columns & high-speed filter indexes
alter table public.students_roster
  add column if not exists activation_code_generated_at timestamptz;

alter table public.students_roster
  add column if not exists last_device_reset_at timestamptz;

alter table public.students_roster
  add column if not exists last_device_reset_reason text;

create index if not exists idx_students_roster_groups
  on public.students_roster(program_id, theory_group, practical_group);

create index if not exists idx_students_roster_activated
  on public.students_roster(program_id, is_activated);

-- 3. courses: unique index per program + normalized code for idempotent Excel upserts
--    Partial index (program_id is not null) preserves all legacy UniFlow v1 courses.
create unique index if not exists uq_courses_program_code
  on public.courses(program_id, upper(trim(code)))
  where program_id is not null;

-- 4. course_sections: preserve Excel lecturer name before account linking + identity index
alter table public.course_sections
  add column if not exists lecturer_name text not null default '';

create index if not exists idx_course_sections_term_course
  on public.course_sections(term_id, course_id, section_type);

-- 5. Atomic helper function to switch the single active academic term (service_role only)
create or replace function public.activate_academic_term(p_term_id uuid)
returns public.academic_terms
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.academic_terms;
begin
  if not exists (select 1 from public.academic_terms where id = p_term_id) then
    raise exception 'Academic term % not found.', p_term_id;
  end if;

  update public.academic_terms
    set is_active = false
    where is_active = true and id <> p_term_id;

  update public.academic_terms
    set is_active = true
    where id = p_term_id
    returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.activate_academic_term(uuid) from public, anon, authenticated;
grant execute on function public.activate_academic_term(uuid) to service_role;
