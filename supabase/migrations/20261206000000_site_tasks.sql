-- Prokolpo Site Tasks: database schema (runs on the Prokolpo PMS Supabase project)
--
-- Shares PMS tables:
--   projects          = sites (adds engineer_id)
--   labourers         = mistri (adds verified, added_by)
--   project_labourers = which mistri work at which site
-- PMS money tables (attendance, labour_payments, ...) are NOT touched.
-- The app reads PMS tables only on the server (service role), so engineers can
-- never reach contract amounts or other PMS data from the browser.
-- Dates are Bangladesh time (Asia/Dhaka).

-- ============================================================
-- 1. Types and helpers
-- ============================================================

do $$ begin create type public.app_role as enum ('admin', 'manager', 'engineer');
exception when duplicate_object then null; end $$;
do $$ begin create type public.task_status as enum ('todo', 'in_progress', 'done');
exception when duplicate_object then null; end $$;
do $$ begin create type public.day_type as enum ('full', 'half', 'absent');
exception when duplicate_object then null; end $$;

create or replace function public.bd_today()
returns date language sql stable set search_path = public
as $$ select (now() at time zone 'Asia/Dhaka')::date $$;

-- ============================================================
-- 2. People who can use the Site Tasks app (separate from PMS roles)
-- ============================================================

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null,
  phone       text unique,                 -- used to log in; null = logs in with email
  role        public.app_role not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create or replace function public.my_role()
returns public.app_role language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() and active $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.my_role() in ('admin', 'manager'), false) $$;

-- ============================================================
-- 3. Columns added to PMS tables
-- ============================================================

alter table public.projects  add column if not exists engineer_id uuid references public.profiles (id);
alter table public.labourers add column if not exists verified    boolean not null default true;
alter table public.labourers add column if not exists added_by    uuid references public.profiles (id);
create index if not exists projects_engineer_idx on public.projects (engineer_id);

create or replace function public.is_my_project(p uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.projects where id = p and engineer_id = auth.uid()) $$;

-- ============================================================
-- 4. Tasks and task updates
-- ============================================================

create table if not exists public.tasks (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  title         text not null,
  due_date      date,
  status        public.task_status not null default 'todo',
  progress      smallint not null default 0 check (progress between 0 and 100),
  created_by    uuid references public.profiles (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  completed_at  timestamptz
);
create index if not exists tasks_project_idx on public.tasks (project_id, status);

create table if not exists public.task_updates (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null references public.tasks (id) on delete cascade,
  engineer_id  uuid not null references public.profiles (id) default auth.uid(),
  update_date  date not null default public.bd_today(),
  progress     smallint not null check (progress between 0 and 100),
  note         text,
  problem      text,
  created_at   timestamptz not null default now()
);
create index if not exists task_updates_task_idx on public.task_updates (task_id, created_at desc);
create index if not exists task_updates_date_idx on public.task_updates (update_date);

create or replace function public.apply_task_update()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  update public.tasks
     set progress     = new.progress,
         status       = case when new.progress >= 100 then 'done'
                             when new.progress > 0   then 'in_progress'
                             else status end,
         completed_at = case when new.progress >= 100 then coalesce(completed_at, now()) else null end
   where id = new.task_id;
  return new;
end $$;

drop trigger if exists task_updates_apply on public.task_updates;
create trigger task_updates_apply after insert on public.task_updates
  for each row execute function public.apply_task_update();

-- ============================================================
-- 5. Daily reports, mistri attendance (separate from PMS attendance), comments
-- ============================================================

create table if not exists public.daily_reports (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  engineer_id     uuid not null references public.profiles (id) default auth.uid(),
  report_date     date not null default public.bd_today(),
  left_or_problem text,
  submitted_at    timestamptz not null default now(),
  checked_by      uuid references public.profiles (id),
  checked_at      timestamptz,
  unique (project_id, report_date)
);
create index if not exists daily_reports_date_idx on public.daily_reports (report_date);

create table if not exists public.site_attendance (
  id           uuid primary key default gen_random_uuid(),
  report_id    uuid not null references public.daily_reports (id) on delete cascade,
  labourer_id  uuid not null references public.labourers (id),
  day          public.day_type not null,
  work         text,
  unique (report_id, labourer_id)
);
create index if not exists site_attendance_labourer_idx on public.site_attendance (labourer_id);

create table if not exists public.report_comments (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.daily_reports (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) default auth.uid(),
  body        text not null,
  created_at  timestamptz not null default now()
);

create or replace function public.mark_report_checked(p_report uuid, p_checked boolean default true)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  update public.daily_reports
     set checked_by = case when p_checked then auth.uid() end,
         checked_at = case when p_checked then now() end
   where id = p_report;
end $$;

create or replace function public.guard_report_edit()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if public.is_staff() then return new; end if;
  if new.checked_by is distinct from old.checked_by or new.checked_at is distinct from old.checked_at then
    raise exception 'only admin or manager can mark reports checked';
  end if;
  if old.report_date <> public.bd_today() or old.checked_at is not null then
    raise exception 'this report can no longer be edited';
  end if;
  new.report_date := old.report_date;
  new.project_id  := old.project_id;
  return new;
end $$;

drop trigger if exists daily_reports_guard on public.daily_reports;
create trigger daily_reports_guard before update on public.daily_reports
  for each row execute function public.guard_report_edit();

-- Weekly mistri summary (staff only). full = 1 day, half = 0.5.
create or replace function public.mistri_summary(p_from date, p_to date)
returns table (labourer_id uuid, name text, trade text, days_worked numeric, sites text[], all_checked boolean)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  return query
  select l.id, l.name, l.trade,
         sum(case a.day when 'full' then 1 when 'half' then 0.5 else 0 end)::numeric,
         array_agg(distinct p.name) filter (where a.day <> 'absent'),
         bool_and(r.checked_at is not null)
    from public.site_attendance a
    join public.daily_reports r on r.id = a.report_id
    join public.projects p      on p.id = r.project_id
    join public.labourers l     on l.id = a.labourer_id
   where r.report_date between p_from and p_to
   group by l.id, l.name, l.trade
   order by l.name;
end $$;

revoke execute on function public.mistri_summary(date, date) from anon;

-- ============================================================
-- 6. Row level security on this app's own tables
-- (PMS tables keep their existing setup: RLS on, no browser access.)
-- ============================================================

alter table public.profiles        enable row level security;
alter table public.tasks           enable row level security;
alter table public.task_updates    enable row level security;
alter table public.daily_reports   enable row level security;
alter table public.site_attendance enable row level security;
alter table public.report_comments enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff() or (role <> 'engineer' and public.my_role() is not null));

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (public.is_staff() or public.is_my_project(project_id));
drop policy if exists tasks_write on public.tasks;
create policy tasks_write on public.tasks for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

drop policy if exists task_updates_read on public.task_updates;
create policy task_updates_read on public.task_updates for select to authenticated
  using (public.is_staff() or engineer_id = auth.uid());
drop policy if exists task_updates_add on public.task_updates;
create policy task_updates_add on public.task_updates for insert to authenticated
  with check (engineer_id = auth.uid()
              and exists (select 1 from public.tasks t where t.id = task_id and public.is_my_project(t.project_id)));

drop policy if exists reports_read on public.daily_reports;
create policy reports_read on public.daily_reports for select to authenticated
  using (public.is_staff() or engineer_id = auth.uid());
drop policy if exists reports_add on public.daily_reports;
create policy reports_add on public.daily_reports for insert to authenticated
  with check (engineer_id = auth.uid() and public.is_my_project(project_id)
              and report_date = public.bd_today() and checked_by is null);
drop policy if exists reports_edit on public.daily_reports;
create policy reports_edit on public.daily_reports for update to authenticated
  using (public.is_staff() or engineer_id = auth.uid())
  with check (public.is_staff() or engineer_id = auth.uid());

drop policy if exists site_attendance_read on public.site_attendance;
create policy site_attendance_read on public.site_attendance for select to authenticated
  using (public.is_staff()
         or exists (select 1 from public.daily_reports r where r.id = report_id and r.engineer_id = auth.uid()));
drop policy if exists site_attendance_write on public.site_attendance;
create policy site_attendance_write on public.site_attendance for all to authenticated
  using (exists (select 1 from public.daily_reports r where r.id = report_id and r.engineer_id = auth.uid()
                 and r.report_date = public.bd_today() and r.checked_at is null))
  with check (exists (select 1 from public.daily_reports r where r.id = report_id and r.engineer_id = auth.uid()
                 and r.report_date = public.bd_today() and r.checked_at is null));

drop policy if exists comments_read on public.report_comments;
create policy comments_read on public.report_comments for select to authenticated
  using (public.is_staff()
         or exists (select 1 from public.daily_reports r where r.id = report_id and r.engineer_id = auth.uid()));
drop policy if exists comments_add on public.report_comments;
create policy comments_add on public.report_comments for insert to authenticated
  with check (public.is_staff() and author_id = auth.uid());
