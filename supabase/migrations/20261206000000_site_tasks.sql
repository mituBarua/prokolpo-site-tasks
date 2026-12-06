-- Prokolpo Site Tasks: database schema
-- Shares `projects` (sites) and `mistri` with the Prokolpo PMS.
-- Run once in the Supabase SQL editor, or with `supabase db push`.
-- All dates are Bangladesh time (Asia/Dhaka).

-- ============================================================
-- 1. Types and helpers
-- ============================================================

do $$ begin
  create type public.app_role as enum ('admin', 'manager', 'engineer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.task_status as enum ('todo', 'in_progress', 'done');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.day_type as enum ('full', 'half', 'absent');
exception when duplicate_object then null; end $$;

-- Today's date in Bangladesh, used as the default work/report date.
create or replace function public.bd_today()
returns date language sql stable
as $$ select (now() at time zone 'Asia/Dhaka')::date $$;

-- ============================================================
-- 2. People (one row per login)
-- Logins are created only by admins through the `admin-users`
-- edge function. Nobody can sign up on their own.
-- ============================================================

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null,
  phone       text not null unique,
  role        public.app_role not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Role of the logged-in user (null if no profile or access turned off).
create or replace function public.my_role()
returns public.app_role language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() and active $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.my_role() = 'admin', false) $$;

-- Admin or manager (Pratik, Mitu, Moon).
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.my_role() in ('admin', 'manager'), false) $$;

-- ============================================================
-- 3. Shared with PMS: projects (= sites) and mistri
-- If PMS already created these tables, `create table if not exists`
-- skips them and only the missing columns below are added.
-- ============================================================

create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

alter table public.projects
  add column if not exists engineer_id uuid references public.profiles (id),
  add column if not exists address     text,
  add column if not exists is_active   boolean not null default true;

create index if not exists projects_engineer_idx on public.projects (engineer_id);

create table if not exists public.mistri (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

alter table public.mistri
  add column if not exists phone              text,
  add column if not exists trade              text,           -- kath, rong, tiles, helper...
  add column if not exists current_project_id uuid references public.projects (id),
  add column if not exists is_active          boolean not null default true,
  add column if not exists verified           boolean not null default true,
  add column if not exists added_by           uuid references public.profiles (id);

-- One mistri per phone number, so the same person is never added twice.
-- Mistri without a phone are allowed (they show "verify" in the app).
create unique index if not exists mistri_phone_unique
  on public.mistri (phone) where phone is not null;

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

-- Each "Save update" from the engineer's phone is one row.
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

-- An update moves the task's progress and status. Engineers cannot
-- edit tasks directly; this trigger does it for them.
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
create trigger task_updates_apply
  after insert on public.task_updates
  for each row execute function public.apply_task_update();

-- ============================================================
-- 5. Daily reports (one per site per day), attendance, comments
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

-- Who came to the site that day, what they did, how much.
create table if not exists public.attendance (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.daily_reports (id) on delete cascade,
  mistri_id   uuid not null references public.mistri (id),
  day         public.day_type not null,
  work        text,                       -- "Wardrobe frame — 70%"
  unique (report_id, mistri_id)
);

create index if not exists attendance_mistri_idx on public.attendance (mistri_id);

create table if not exists public.report_comments (
  id          uuid primary key default gen_random_uuid(),
  report_id   uuid not null references public.daily_reports (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) default auth.uid(),
  body        text not null,
  created_at  timestamptz not null default now()
);

-- Is this site one of mine? (for engineers)
create or replace function public.is_my_project(p uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.projects where id = p and engineer_id = auth.uid()) $$;

-- Staff mark a report as checked (engineers can't set these columns).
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

-- Engineers cannot touch the checked columns, and cannot edit a
-- report after its day is over or after it has been checked.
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
create trigger daily_reports_guard
  before update on public.daily_reports
  for each row execute function public.guard_report_edit();

-- ============================================================
-- 6. Mistri summary for the Mistri log page (any date range)
-- full day = 1, half day = 0.5
-- ============================================================

create or replace function public.mistri_summary(p_from date, p_to date)
returns table (
  mistri_id   uuid,
  name        text,
  trade       text,
  days_worked numeric,
  sites       text[],
  all_checked boolean
)
language sql stable security invoker set search_path = public
as $$
  select m.id, m.name, m.trade,
         sum(case a.day when 'full' then 1 when 'half' then 0.5 else 0 end),
         array_agg(distinct p.name) filter (where a.day <> 'absent'),
         bool_and(r.checked_at is not null)
    from public.attendance a
    join public.daily_reports r on r.id = a.report_id
    join public.projects p      on p.id = r.project_id
    join public.mistri m        on m.id = a.mistri_id
   where r.report_date between p_from and p_to
   group by m.id, m.name, m.trade
   order by m.name
$$;

-- ============================================================
-- 7. Row level security
-- Admin (Pratik, Mitu) and manager (Moon): see everything.
-- Engineer: only their own sites.
-- ============================================================

alter table public.profiles        enable row level security;
alter table public.projects        enable row level security;
alter table public.mistri          enable row level security;
alter table public.tasks           enable row level security;
alter table public.task_updates    enable row level security;
alter table public.daily_reports   enable row level security;
alter table public.attendance      enable row level security;
alter table public.report_comments enable row level security;

-- profiles: staff see everyone; engineers see themselves and staff names
-- (to show who commented on their report).
-- No insert/update policies: only the admin-users edge function
-- (service role) creates people, resets passwords, turns access off.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff() or (role <> 'engineer' and public.my_role() is not null));

-- projects: staff see and manage all (Moon can put an engineer on a site);
-- engineers see only their own sites.
drop policy if exists st_projects_read on public.projects;
create policy st_projects_read on public.projects for select to authenticated
  using (public.is_staff() or engineer_id = auth.uid());
drop policy if exists st_projects_write on public.projects;
create policy st_projects_write on public.projects for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- mistri: everyone logged in can see the list (needed to pick
-- mistri in the report); engineers can add a new one (unverified);
-- only staff can edit.
drop policy if exists st_mistri_read on public.mistri;
create policy st_mistri_read on public.mistri for select to authenticated
  using (public.my_role() is not null);
drop policy if exists st_mistri_add on public.mistri;
create policy st_mistri_add on public.mistri for insert to authenticated
  with check (public.is_staff()
              or (public.my_role() = 'engineer' and verified = false and added_by = auth.uid()));
drop policy if exists st_mistri_edit on public.mistri;
create policy st_mistri_edit on public.mistri for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- tasks: staff manage; engineers read tasks of their sites.
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (public.is_staff() or public.is_my_project(project_id));
drop policy if exists tasks_write on public.tasks;
create policy tasks_write on public.tasks for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- task_updates: engineers add updates on their own sites' tasks.
drop policy if exists task_updates_read on public.task_updates;
create policy task_updates_read on public.task_updates for select to authenticated
  using (public.is_staff() or engineer_id = auth.uid());
drop policy if exists task_updates_add on public.task_updates;
create policy task_updates_add on public.task_updates for insert to authenticated
  with check (
    engineer_id = auth.uid()
    and exists (select 1 from public.tasks t where t.id = task_id and public.is_my_project(t.project_id))
  );

-- daily_reports: engineers send/edit today's report for their sites.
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

-- attendance: follows its report.
drop policy if exists attendance_read on public.attendance;
create policy attendance_read on public.attendance for select to authenticated
  using (public.is_staff()
         or exists (select 1 from public.daily_reports r where r.id = report_id and r.engineer_id = auth.uid()));
drop policy if exists attendance_write on public.attendance;
create policy attendance_write on public.attendance for all to authenticated
  using (exists (select 1 from public.daily_reports r
                  where r.id = report_id and r.engineer_id = auth.uid()
                    and r.report_date = public.bd_today() and r.checked_at is null))
  with check (exists (select 1 from public.daily_reports r
                  where r.id = report_id and r.engineer_id = auth.uid()
                    and r.report_date = public.bd_today() and r.checked_at is null));

-- report_comments: staff write; the report's engineer can read.
drop policy if exists comments_read on public.report_comments;
create policy comments_read on public.report_comments for select to authenticated
  using (public.is_staff()
         or exists (select 1 from public.daily_reports r where r.id = report_id and r.engineer_id = auth.uid()));
drop policy if exists comments_add on public.report_comments;
create policy comments_add on public.report_comments for insert to authenticated
  with check (public.is_staff() and author_id = auth.uid());
