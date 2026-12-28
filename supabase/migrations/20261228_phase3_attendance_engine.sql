-- =============================================================================
-- UniFlow Attendance V2 - Phase 3: Dynamic QR Attendance Engine
-- Additive-Only Migration: Preserves all Phase 1 & 2 tables, data & RLS policies.
-- Safe to re-run (idempotent).
-- =============================================================================

-- 1. attendance_sessions: lecture title, duration, auto-expiry, and explicit status
alter table public.attendance_sessions
  add column if not exists title text not null default '';

alter table public.attendance_sessions
  add column if not exists duration_minutes integer not null default 15;

alter table public.attendance_sessions
  add column if not exists expires_at timestamptz;

alter table public.attendance_sessions
  add column if not exists status text not null default 'open';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_attendance_sessions_duration'
      and conrelid = 'public.attendance_sessions'::regclass
  ) then
    alter table public.attendance_sessions
      add constraint chk_attendance_sessions_duration
      check (duration_minutes >= 1 and duration_minutes <= 240);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_attendance_sessions_status'
      and conrelid = 'public.attendance_sessions'::regclass
  ) then
    alter table public.attendance_sessions
      add constraint chk_attendance_sessions_status
      check (status in ('open', 'closed'));
  end if;
end;
$$;

-- Sync status with legacy is_open column for any existing rows
update public.attendance_sessions
set status = case when is_open then 'open' else 'closed' end
where (is_open = false and status <> 'closed')
   or (is_open = true and status <> 'open');

create index if not exists idx_attendance_sessions_status_expires
  on public.attendance_sessions(status, expires_at);

create index if not exists idx_attendance_sessions_section_opened
  on public.attendance_sessions(section_id, opened_at desc);

-- 2. attendance_records: support 'late' status, manual_reason, updated_at, and Anti-Buddy-Punching index
alter table public.attendance_records
  add column if not exists manual_reason text;

alter table public.attendance_records
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists set_attendance_records_updated_at on public.attendance_records;
create trigger set_attendance_records_updated_at
  before update on public.attendance_records
  for each row execute function public.handle_updated_at();

-- Safely widen attendance_records.status check constraint to include 'late'
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.attendance_records'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.attendance_records drop constraint %I', v_con.conname);
  end loop;

  alter table public.attendance_records
    add constraint chk_attendance_records_status
    check (status in ('present', 'late', 'absent', 'excused'));
end;
$$;

-- Anti-Buddy-Punching DB Guard: one device_id can only check in ONE student per session
create unique index if not exists uq_attendance_records_session_device
  on public.attendance_records(session_id, device_id)
  where device_id is not null and device_id <> '';

create index if not exists idx_attendance_records_session_created
  on public.attendance_records(session_id, created_at desc);
