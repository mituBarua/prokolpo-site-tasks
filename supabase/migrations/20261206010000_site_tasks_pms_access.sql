-- Prokolpo Site Tasks: role-checked access to PMS tables.
-- The browser never reads PMS tables directly (they hold contract amounts).
-- These functions return only the columns this app needs, after checking the caller's role.

create or replace function public.st_sites(p_engineer uuid default null)
returns table (id uuid, name text, engineer_id uuid, site_address text, status text)
language sql stable security definer set search_path = public
as $$
  select p.id, p.name, p.engineer_id, p.site_address, p.status::text
    from public.projects p
   where p.voided_at is null and p.status in ('ongoing', 'on_hold')
     and (
       (public.is_staff() and (p_engineer is null or p.engineer_id = p_engineer))
       or (public.my_role() = 'engineer' and p.engineer_id = auth.uid())
     )
   order by p.name
$$;

create or replace function public.st_site(p_id uuid)
returns table (id uuid, name text, engineer_id uuid, site_address text, status text)
language sql stable security definer set search_path = public
as $$
  select p.id, p.name, p.engineer_id, p.site_address, p.status::text
    from public.projects p
   where p.id = p_id and p.voided_at is null
     and (public.is_staff() or (public.my_role() = 'engineer' and p.engineer_id = auth.uid()))
$$;

create or replace function public.st_site_names(p_ids uuid[])
returns table (id uuid, name text)
language sql stable security definer set search_path = public
as $$
  select p.id, p.name from public.projects p
   where p.id = any (p_ids)
     and (public.is_staff() or (public.my_role() = 'engineer' and p.engineer_id = auth.uid()))
$$;

create or replace function public.st_labourers(p_ids uuid[] default null)
returns table (id uuid, name text, phone text, trade text, verified boolean, added_by uuid)
language sql stable security definer set search_path = public
as $$
  select l.id, l.name, l.phone, l.trade, l.verified, l.added_by
    from public.labourers l
   where public.my_role() is not null
     and (case when p_ids is null then l.active and l.voided_at is null else l.id = any (p_ids) end)
   order by l.name
$$;

create or replace function public.st_site_labourers(p_project uuid)
returns table (id uuid, name text, phone text, trade text, verified boolean, added_by uuid)
language sql stable security definer set search_path = public
as $$
  select l.id, l.name, l.phone, l.trade, l.verified, l.added_by
    from public.project_labourers pl
    join public.labourers l on l.id = pl.labourer_id
   where pl.project_id = p_project and pl.active and l.active and l.voided_at is null
     and (public.is_staff() or public.is_my_project(p_project))
   order by l.name
$$;

create or replace function public.st_labourer_sites(p_labourer uuid)
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select pl.project_id from public.project_labourers pl
   where pl.labourer_id = p_labourer and pl.active and public.is_staff()
$$;

create or replace function public.st_unverified_labourers()
returns table (id uuid, name text, phone text, trade text, added_by uuid)
language sql stable security definer set search_path = public
as $$
  select l.id, l.name, l.phone, l.trade, l.added_by from public.labourers l
   where not l.verified and l.active and l.voided_at is null and public.is_staff()
   order by l.created_at
$$;

-- Put a mistri on a site (adds or re-activates the PMS project_labourers row).
create or replace function public.st_add_labourer_to_site(p_labourer uuid, p_project uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not (public.is_staff() or public.is_my_project(p_project)) then raise exception 'not allowed'; end if;
  update public.project_labourers set active = true where project_id = p_project and labourer_id = p_labourer;
  if not found then
    insert into public.project_labourers (project_id, labourer_id, active) values (p_project, p_labourer, true);
  end if;
end $$;

-- Phone digits match against existing mistri, to avoid adding the same person twice.
create or replace function public.st_find_labourer_by_phone(p_digits text)
returns table (id uuid, name text, trade text)
language sql stable security definer set search_path = public
as $$
  select l.id, l.name, l.trade from public.labourers l
   where public.my_role() is not null and p_digits <> ''
     and l.voided_at is null and regexp_replace(coalesce(l.phone, ''), '\D', '', 'g') = p_digits
   limit 1
$$;

-- New mistri from site (engineer: unverified) or from office (staff: verified).
create or replace function public.st_add_labourer(p_name text, p_phone text, p_trade text, p_project uuid)
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_id uuid;
begin
  if not (public.is_staff() or (p_project is not null and public.is_my_project(p_project))) then raise exception 'not allowed'; end if;
  insert into public.labourers (name, phone, trade, active, verified, added_by, created_by)
  values (p_name, nullif(p_phone, ''), nullif(p_trade, ''), true, public.is_staff(), auth.uid(), auth.uid())
  returning id into v_id;
  if p_project is not null then perform public.st_add_labourer_to_site(v_id, p_project); end if;
  return v_id;
end $$;

-- Office edits a mistri and sets the one site they work at now.
create or replace function public.st_save_labourer(p_id uuid, p_name text, p_phone text, p_trade text, p_active boolean, p_project uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  update public.labourers
     set name = p_name, phone = nullif(p_phone, ''), trade = nullif(p_trade, ''), active = p_active, verified = true
   where id = p_id;
  update public.project_labourers set active = false
   where labourer_id = p_id and active and (p_project is null or project_id <> p_project);
  if p_project is not null then perform public.st_add_labourer_to_site(p_id, p_project); end if;
end $$;

create or replace function public.st_confirm_labourer(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  update public.labourers set verified = true where id = p_id;
end $$;

-- New site from the Assign page. A PMS project always has a client; contract amount is filled in the PMS.
create or replace function public.st_create_site(p_name text, p_client text, p_engineer uuid)
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_client uuid; v_project uuid;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  insert into public.clients (name, created_by) values (p_client, auth.uid()) returning id into v_client;
  insert into public.projects (client_id, name, status, engineer_id, created_by)
  values (v_client, p_name, 'ongoing', p_engineer, auth.uid()) returning id into v_project;
  return v_project;
end $$;

create or replace function public.st_set_site_engineer(p_project uuid, p_engineer uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  update public.projects set engineer_id = p_engineer where id = p_project;
end $$;

-- Login with phone: returns the login email for that phone (null if none).
create or replace function public.st_login_email(p_phone text)
returns text language sql stable security definer set search_path = public, auth
as $$
  select u.email from public.profiles pr join auth.users u on u.id = pr.id
   where pr.phone = regexp_replace(p_phone, '\D', '', 'g') and pr.active
$$;

-- Only logged-in users call these; st_login_email is needed before login.
do $$
declare f text;
begin
  foreach f in array array[
    'st_sites(uuid)', 'st_site(uuid)', 'st_site_names(uuid[])', 'st_labourers(uuid[])',
    'st_site_labourers(uuid)', 'st_labourer_sites(uuid)', 'st_unverified_labourers()',
    'st_add_labourer_to_site(uuid, uuid)', 'st_find_labourer_by_phone(text)',
    'st_add_labourer(text, text, text, uuid)', 'st_save_labourer(uuid, text, text, text, boolean, uuid)',
    'st_confirm_labourer(uuid)', 'st_create_site(text, text, uuid)', 'st_set_site_engineer(uuid, uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
grant execute on function public.st_login_email(text) to anon, authenticated;
