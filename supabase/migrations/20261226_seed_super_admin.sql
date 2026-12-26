-- =============================================================================
-- UniFlow Attendance V2 - Phase 1 Seed: Developer Super Admin & Academic Roster
-- Idempotent (ON CONFLICT) and Additive-Only. Does not alter existing tables.
-- =============================================================================

do $$
declare
  v_term_id uuid;
  v_program_id uuid;
  v_user_id uuid;
begin
  -- 1. Insert or activate the current academic term
  insert into public.academic_terms (name, is_active)
  values ('الفصل الدراسي الثاني 2026-2027', true)
  on conflict (name) do update
    set is_active = true
  returning id into v_term_id;

  -- 2. Insert or resolve the IT program
  insert into public.programs (college_name, program_name, study_type)
  values (
    'كلية الحاسبات وتكنولوجيا المعلومات',
    'تقنية معلومات',
    'انتظام - بنين'
  )
  on conflict (college_name, program_name, study_type) do update
    set study_type = excluded.study_type
  returning id into v_program_id;

  -- 3. Lookup developer Auth user by Gmail
  select id
  into v_user_id
  from auth.users
  where lower(email) = 'ahmadhussienahmad5@gmail.com'
  limit 1;

  -- 4. Grant super_admin role if user exists in auth.users
  if v_user_id is not null then
    insert into public.user_roles (user_id, role, program_id, assigned_by)
    values (v_user_id, 'super_admin', v_program_id, v_user_id)
    on conflict (user_id) do update
      set role = 'super_admin',
          program_id = coalesce(public.user_roles.program_id, excluded.program_id);
  else
    raise notice 'auth.users record for ahmadhussienahmad5@gmail.com not found yet; roster row seeded without user_id.';
  end if;

  -- 5. Upsert and link developer student roster record (dual access: super_admin + student portal)
  insert into public.students_roster (
    academic_id,
    full_name,
    program_id,
    level,
    theory_group,
    practical_group,
    user_id,
    is_activated
  )
  values (
    '202530100072',
    'أحمد حسين أحمد حسين البخيتي',
    v_program_id,
    'الأول',
    'م1',
    'A',
    v_user_id,
    true
  )
  on conflict (academic_id) do update
    set full_name = excluded.full_name,
        program_id = excluded.program_id,
        level = excluded.level,
        theory_group = excluded.theory_group,
        practical_group = excluded.practical_group,
        user_id = coalesce(excluded.user_id, public.students_roster.user_id),
        is_activated = true;
end;
$$;
