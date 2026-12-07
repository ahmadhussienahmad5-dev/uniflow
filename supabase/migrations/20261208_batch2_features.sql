-- =============================================================================
-- الدفعة الثانية من ميزات UniFlow:
-- 1. التصويتات السريعة للدفعة (batch_polls & batch_poll_votes + Realtime)
-- 2. ملخص الدردشة اليومي بالذكاء الاصطناعي (daily_chat_summaries)
-- 3. إعدادات التطبيق وإشعار التحديثات (app_config)
-- 4. بلاغات الأخطاء واقتراحات الطلاب (student_feedback)
-- آمن تماماً لإعادة التشغيل في Supabase SQL Editor (idempotent)
-- =============================================================================

-- 1. جدول التصويتات السريعة للدفعة (batch_polls)
create table if not exists public.batch_polls (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(trim(question)) > 0),
  options jsonb not null default '[]'::jsonb,
  target_group text not null default 'all' check (target_group in ('all', 'A', 'B')),
  is_closed boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_batch_polls_active_created
  on public.batch_polls(is_closed, created_at desc);

alter table public.batch_polls replica identity full;
alter table public.batch_polls enable row level security;

drop policy if exists "batch_polls_select_authenticated" on public.batch_polls;
create policy "batch_polls_select_authenticated"
  on public.batch_polls for select
  to authenticated
  using (true);

drop policy if exists "batch_polls_insert_admin" on public.batch_polls;
create policy "batch_polls_insert_admin"
  on public.batch_polls for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "batch_polls_update_admin" on public.batch_polls;
create policy "batch_polls_update_admin"
  on public.batch_polls for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "batch_polls_delete_admin" on public.batch_polls;
create policy "batch_polls_delete_admin"
  on public.batch_polls for delete
  to authenticated
  using (public.is_admin());

-- 2. جدول أصوات التصويتات (batch_poll_votes)
create table if not exists public.batch_poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.batch_polls(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  option_id text not null check (char_length(trim(option_id)) > 0),
  created_at timestamptz not null default now(),
  constraint batch_poll_votes_unique_poll_user unique (poll_id, user_id)
);

create index if not exists idx_batch_poll_votes_poll_id
  on public.batch_poll_votes(poll_id);

alter table public.batch_poll_votes replica identity full;
alter table public.batch_poll_votes enable row level security;

drop policy if exists "batch_poll_votes_select_authenticated" on public.batch_poll_votes;
create policy "batch_poll_votes_select_authenticated"
  on public.batch_poll_votes for select
  to authenticated
  using (true);

drop policy if exists "batch_poll_votes_insert_own_open" on public.batch_poll_votes;
create policy "batch_poll_votes_insert_own_open"
  on public.batch_poll_votes for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.batch_polls p
      where p.id = poll_id and p.is_closed = false
    )
  );

drop policy if exists "batch_poll_votes_update_own_open" on public.batch_poll_votes;
create policy "batch_poll_votes_update_own_open"
  on public.batch_poll_votes for update
  to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.batch_polls p
      where p.id = poll_id and p.is_closed = false
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.batch_polls p
      where p.id = poll_id and p.is_closed = false
    )
  );

-- تفعيل Realtime على جدولي التصويتات
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'batch_polls'
  ) then
    alter publication supabase_realtime add table public.batch_polls;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'batch_poll_votes'
  ) then
    alter publication supabase_realtime add table public.batch_poll_votes;
  end if;
end
$$;

-- 3. جدول ملخصات الدردشة اليومية (daily_chat_summaries)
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

-- 4. جدول إعدادات التطبيق (app_config)
create table if not exists public.app_config (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists set_app_config_updated_at on public.app_config;
create trigger set_app_config_updated_at
  before update on public.app_config
  for each row execute function public.handle_updated_at();

alter table public.app_config enable row level security;

drop policy if exists "app_config_select_all" on public.app_config;
create policy "app_config_select_all"
  on public.app_config for select
  using (true);

drop policy if exists "app_config_insert_admin" on public.app_config;
create policy "app_config_insert_admin"
  on public.app_config for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "app_config_update_admin" on public.app_config;
create policy "app_config_update_admin"
  on public.app_config for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

insert into public.app_config (key, value)
values (
  'android_update',
  '{"latest_version": "1.2.0", "apk_url": "", "notes": ""}'::jsonb
)
on conflict (key) do nothing;

-- 5. جدول بلاغات الأخطاء واقتراحات الطلاب (student_feedback)
create table if not exists public.student_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sender_name text not null default '',
  category text not null check (category in ('bug', 'suggestion')),
  message text not null check (char_length(trim(message)) > 0),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

create index if not exists idx_student_feedback_status_created
  on public.student_feedback(status, created_at desc);

create index if not exists idx_student_feedback_user_id
  on public.student_feedback(user_id);

alter table public.student_feedback enable row level security;

drop policy if exists "student_feedback_select_own_or_admin" on public.student_feedback;
create policy "student_feedback_select_own_or_admin"
  on public.student_feedback for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "student_feedback_insert_own" on public.student_feedback;
create policy "student_feedback_insert_own"
  on public.student_feedback for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "student_feedback_update_admin" on public.student_feedback;
create policy "student_feedback_update_admin"
  on public.student_feedback for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "student_feedback_delete_admin" on public.student_feedback;
create policy "student_feedback_delete_admin"
  on public.student_feedback for delete
  to authenticated
  using (public.is_admin());
