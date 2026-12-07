-- =============================================================================
-- ترقية الدردشة (الردود + التفاعلات Emoji + Realtime) + بنك ملخصات الدفعة (shared_summaries)
-- آمن لإعادة التشغيل في Supabase SQL Editor
-- =============================================================================

-- 1. إضافة أعمدة الرد على الرسائل في جدول chat_messages
alter table public.chat_messages
  add column if not exists reply_to_id uuid references public.chat_messages(id) on delete set null,
  add column if not exists reply_to_sender text,
  add column if not exists reply_to_content text;

create index if not exists idx_chat_messages_reply_to_id
  on public.chat_messages(reply_to_id);

-- 2. إنشاء جدول التفاعلات على الرسائل (chat_reactions)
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

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_reactions'
  ) then
    alter publication supabase_realtime add table public.chat_reactions;
  end if;
end
$$;

-- 3. إنشاء جدول بنك ملخصات الدفعة (shared_summaries) بموافقة المشرفين
create table if not exists public.shared_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null default '',
  course_name text not null default '',
  title text not null,
  content text not null,
  image_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create index if not exists idx_shared_summaries_status_created
  on public.shared_summaries(status, created_at desc);

create index if not exists idx_shared_summaries_course_name
  on public.shared_summaries(course_name);

alter table public.shared_summaries enable row level security;

drop policy if exists "shared_summaries_select_approved_own_or_admin" on public.shared_summaries;
create policy "shared_summaries_select_approved_own_or_admin"
  on public.shared_summaries for select
  to authenticated
  using (
    status = 'approved'
    or auth.uid() = user_id
    or public.is_admin()
  );

drop policy if exists "shared_summaries_insert_own" on public.shared_summaries;
create policy "shared_summaries_insert_own"
  on public.shared_summaries for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (status = 'pending' or public.is_admin())
  );

drop policy if exists "shared_summaries_update_admin" on public.shared_summaries;
create policy "shared_summaries_update_admin"
  on public.shared_summaries for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "shared_summaries_delete_own_or_admin" on public.shared_summaries;
create policy "shared_summaries_delete_own_or_admin"
  on public.shared_summaries for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());
