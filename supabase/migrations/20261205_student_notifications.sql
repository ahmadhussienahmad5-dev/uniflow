-- =============================================================================
-- جدول إشعارات المذيع الذكي للطلاب (student_notifications)
-- القراءة للجميع (authenticated)، والإدراج والتعديل والحذف للمسؤول (is_admin()) فقط
-- مع تفعيل Supabase Realtime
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
