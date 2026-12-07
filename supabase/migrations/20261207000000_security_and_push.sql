-- 1. Security: no more phone -> email lookup before login.
--    Engineers log in with phone (stored as <phone>@prokolpo.app); people with an
--    existing PMS login (Mitu, Moon) log in with their email.
drop function if exists public.st_login_email(text);

-- 2. Security: engineers see mistri names and trades, but not phone numbers.
create or replace function public.st_labourers(p_ids uuid[] default null)
returns table (id uuid, name text, phone text, trade text, verified boolean, added_by uuid)
language sql stable security definer set search_path = public
as $$
  select l.id, l.name, case when public.is_staff() then l.phone end, l.trade, l.verified, l.added_by
    from public.labourers l
   where public.my_role() is not null
     and (case when p_ids is null then l.active and l.voided_at is null else l.id = any (p_ids) end)
   order by l.name
$$;

create or replace function public.st_site_labourers(p_project uuid)
returns table (id uuid, name text, phone text, trade text, verified boolean, added_by uuid)
language sql stable security definer set search_path = public
as $$
  select l.id, l.name, case when public.is_staff() then l.phone end, l.trade, l.verified, l.added_by
    from public.project_labourers pl
    join public.labourers l on l.id = pl.labourer_id
   where pl.project_id = p_project and pl.active and l.active and l.voided_at is null
     and (public.is_staff() or public.is_my_project(p_project))
   order by l.name
$$;

-- 3. Web push.
-- One row per phone/browser that turned notifications on.
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.my_role() is not null);

-- VAPID key pair. Created and read only by the `push` edge function (service role).
-- No policies and no grants: nobody can read the private key through the API.
create table if not exists public.push_config (
  id           int primary key default 1 check (id = 1),
  public_key   text not null,
  private_key  text not null,
  created_at   timestamptz not null default now()
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

create or replace function public.st_vapid_public_key()
returns text language sql stable security definer set search_path = public
as $$ select public_key from public.push_config where id = 1 and public.my_role() is not null $$;
revoke execute on function public.st_vapid_public_key() from public, anon;
grant execute on function public.st_vapid_public_key() to authenticated;
