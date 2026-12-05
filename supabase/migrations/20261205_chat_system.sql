-- =============================================================================
-- نظام الدردشة الذكي للدفعة (chat_rooms & chat_messages)
-- 3 غرف افتراضية (general, group_a, group_b) + وسم المادة + التثبيت وقفل الغرف
-- سياسات RLS محكمة + تفعيل Supabase Realtime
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
