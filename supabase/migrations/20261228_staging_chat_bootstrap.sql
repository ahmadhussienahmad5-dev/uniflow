-- =============================================================================
-- UniFlow Staging Bootstrap: Batch Chat System (chat_rooms, chat_messages,
-- chat_reactions, daily_chat_summaries) + RLS + Supabase Realtime
-- Standalone & Safe to re-run (CREATE TABLE IF NOT EXISTS / Idempotent)
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Ensure helper functions exist (compatible with both Staging & Production)
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_is_super boolean := false;
  v_is_profile_admin boolean := false;
begin
  if to_regclass('public.user_roles') is not null then
    execute 'select exists (
      select 1 from public.user_roles
      where user_id = auth.uid() and role = ''super_admin''
    )' into v_is_super;
    if v_is_super then
      return true;
    end if;
  end if;

  if to_regclass('public.profiles') is not null then
    begin
      execute 'select exists (
        select 1 from public.profiles
        where id = auth.uid() and is_admin = true
      )' into v_is_profile_admin;
      if v_is_profile_admin then
        return true;
      end if;
    exception when undefined_column then
      return false;
    end;
  end if;

  return false;
end;
$$;

grant execute on function public.is_admin() to authenticated;

-- 2. chat_rooms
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

-- 3. chat_messages (with reply threading columns)
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sender_name text not null default '',
  sender_group text not null default 'A' check (sender_group in ('A', 'B')),
  content text not null check (char_length(trim(content)) > 0 and char_length(content) <= 4000),
  course_tag text,
  is_pinned boolean not null default false,
  reply_to_id uuid references public.chat_messages(id) on delete set null,
  reply_to_sender text,
  reply_to_content text,
  created_at timestamptz not null default now()
);

alter table public.chat_messages
  add column if not exists reply_to_id uuid references public.chat_messages(id) on delete set null,
  add column if not exists reply_to_sender text,
  add column if not exists reply_to_content text;

create index if not exists idx_chat_messages_room_created
  on public.chat_messages(room_id, created_at asc);

create index if not exists idx_chat_messages_room_pinned
  on public.chat_messages(room_id, is_pinned)
  where is_pinned = true;

create index if not exists idx_chat_messages_course_tag
  on public.chat_messages(room_id, course_tag);

create index if not exists idx_chat_messages_reply_to_id
  on public.chat_messages(reply_to_id);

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

-- 4. chat_reactions
create table if not exists public.chat_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  constraint chat_reactions_unique_user_emoji unique (message_id, user_id, emoji)
);

create index if not exists idx_chat_reactions_message_id
  on public.chat_reactions(message_id);

alter table public.chat_reactions replica identity full;
alter table public.chat_reactions enable row level security;

drop policy if exists "chat_reactions_select_authenticated" on public.chat_reactions;
create policy "chat_reactions_select_authenticated"
  on public.chat_reactions for select
  to authenticated
  using (true);

drop policy if exists "chat_reactions_insert_own" on public.chat_reactions;
create policy "chat_reactions_insert_own"
  on public.chat_reactions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "chat_reactions_delete_own" on public.chat_reactions;
create policy "chat_reactions_delete_own"
  on public.chat_reactions for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. daily_chat_summaries
create table if not exists public.daily_chat_summaries (
  id uuid primary key default gen_random_uuid(),
  room_id text not null,
  summary_date date not null default current_date,
  summary_text text not null,
  messages_count int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint daily_chat_summaries_unique_room_date unique (room_id, summary_date)
);

create index if not exists idx_daily_chat_summaries_room_date
  on public.daily_chat_summaries(room_id, summary_date desc);

alter table public.daily_chat_summaries enable row level security;

drop policy if exists "daily_chat_summaries_select_authenticated" on public.daily_chat_summaries;
create policy "daily_chat_summaries_select_authenticated"
  on public.daily_chat_summaries for select
  to authenticated
  using (true);

drop policy if exists "daily_chat_summaries_insert_admin" on public.daily_chat_summaries;
create policy "daily_chat_summaries_insert_admin"
  on public.daily_chat_summaries for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "daily_chat_summaries_update_admin" on public.daily_chat_summaries;
create policy "daily_chat_summaries_update_admin"
  on public.daily_chat_summaries for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 6. Enable Supabase Realtime for chat tables (idempotent)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_rooms'
    ) then
      alter publication supabase_realtime add table public.chat_rooms;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
    ) then
      alter publication supabase_realtime add table public.chat_messages;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_reactions'
    ) then
      alter publication supabase_realtime add table public.chat_reactions;
    end if;
  end if;
end
$$;
