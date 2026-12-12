-- Practice panel for the provider web app (Group and Clinic plans).
-- A practice is a group of doctors. Patients stay private to their own doctor unless the patient
-- agrees to share them with the practice. Nothing about a patient is visible to colleagues without that agreement.
-- Run once in the Supabase SQL editor. Safe to run more than once.

create table if not exists practices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists practice_members (
  practice_id uuid not null references practices(id) on delete cascade,
  provider_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'doctor' check (role in ('owner','doctor')),
  status text not null default 'invited' check (status in ('invited','active')),
  created_at timestamptz not null default now(),
  primary key (practice_id, provider_id)
);
alter table practices enable row level security;
alter table practice_members enable row level security;

-- The patient's agreement to share with the doctor's practice. Off by default. The patient app turns it on.
alter table provider_patients add column if not exists practice_consent boolean not null default false;

-- Everything goes through the functions below. No direct reads or writes on the two tables.
drop policy if exists "no direct practice access" on practices;
drop policy if exists "no direct member access" on practice_members;

create or replace function is_active_member(p_practice uuid, p_user uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from practice_members where practice_id = p_practice and provider_id = p_user and status = 'active')
$$;

create or replace function create_practice(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null or not exists (select 1 from profiles where id = auth.uid() and role = 'provider') then raise exception 'providers only'; end if;
  if coalesce(trim(p_name),'') = '' then raise exception 'name needed'; end if;
  if exists (select 1 from practice_members where provider_id = auth.uid() and status = 'active') then raise exception 'already in a practice'; end if;
  insert into practices(name, owner_id) values (trim(p_name), auth.uid()) returning id into v_id;
  insert into practice_members(practice_id, provider_id, role, status) values (v_id, auth.uid(), 'owner', 'active');
  return v_id;
end $$;

-- Owner invites a colleague by their Bridgette provider code (shown on their Settings page).
create or replace function invite_to_practice(p_practice uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare v_pid uuid;
begin
  if not exists (select 1 from practice_members where practice_id = p_practice and provider_id = auth.uid() and role = 'owner' and status = 'active') then raise exception 'owners only'; end if;
  select id into v_pid from profiles where upper(user_code) = upper(trim(p_code)) and role = 'provider' limit 1;
  if v_pid is null then return 'not_found'; end if;
  if v_pid = auth.uid() then return 'self'; end if;
  if exists (select 1 from practice_members where provider_id = v_pid and status = 'active') then return 'in_practice'; end if;
  if (select count(*) from practice_members where practice_id = p_practice) >= 10 then return 'full'; end if;
  insert into practice_members(practice_id, provider_id, role, status) values (p_practice, v_pid, 'doctor', 'invited')
  on conflict (practice_id, provider_id) do nothing;
  return 'ok';
end $$;

create or replace function my_practice_invites() returns table(practice_id uuid, practice_name text, owner_name text)
language sql security definer set search_path = public stable as $$
  select p.id, p.name, o.full_name
  from practice_members m join practices p on p.id = m.practice_id join profiles o on o.id = p.owner_id
  where m.provider_id = auth.uid() and m.status = 'invited'
$$;

create or replace function respond_practice(p_practice uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_accept then
    if exists (select 1 from practice_members where provider_id = auth.uid() and status = 'active') then raise exception 'already in a practice'; end if;
    update practice_members set status = 'active' where practice_id = p_practice and provider_id = auth.uid() and status = 'invited';
  else
    delete from practice_members where practice_id = p_practice and provider_id = auth.uid() and status = 'invited';
  end if;
end $$;

create or replace function leave_practice(p_practice uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from practice_members where practice_id = p_practice and provider_id = auth.uid() and role = 'owner') then
    delete from practices where id = p_practice and owner_id = auth.uid();
  else
    delete from practice_members where practice_id = p_practice and provider_id = auth.uid();
  end if;
end $$;

create or replace function my_practice() returns table(practice_id uuid, practice_name text, my_role text)
language sql security definer set search_path = public stable as $$
  select p.id, p.name, m.role from practice_members m join practices p on p.id = m.practice_id
  where m.provider_id = auth.uid() and m.status = 'active' limit 1
$$;

create or replace function practice_roster(p_practice uuid) returns table(provider_id uuid, full_name text, specialty text, role text, status text)
language sql security definer set search_path = public stable as $$
  select m.provider_id, pr.full_name, pr.specialty, m.role, m.status
  from practice_members m join profiles pr on pr.id = m.provider_id
  where m.practice_id = p_practice and is_active_member(p_practice, auth.uid())
  order by (m.role = 'owner') desc, pr.full_name
$$;

-- Patients across the practice. A colleague's patient appears ONLY if the patient agreed to share with the practice.
-- Patients who have not agreed are not listed at all, so a colleague cannot even tell they exist.
create or replace function practice_panel(p_practice uuid) returns table(patient_id uuid, patient_name text, seen_by uuid, seen_by_name text, is_mine boolean, shared boolean)
language sql security definer set search_path = public stable as $$
  select pp.patient_id,
         case when pp.provider_id = auth.uid() or pp.practice_consent then pt.full_name else null end,
         pp.provider_id, dr.full_name, (pp.provider_id = auth.uid()), pp.practice_consent
  from provider_patients pp
  join practice_members m on m.provider_id = pp.provider_id and m.practice_id = p_practice and m.status = 'active'
  join profiles pt on pt.id = pp.patient_id
  join profiles dr on dr.id = pp.provider_id
  where pp.is_active = true and is_active_member(p_practice, auth.uid())
    and (pp.provider_id = auth.uid() or pp.practice_consent)
$$;

grant execute on function create_practice(text), invite_to_practice(uuid, text), my_practice_invites(), respond_practice(uuid, boolean),
  leave_practice(uuid), my_practice(), practice_roster(uuid), practice_panel(uuid) to authenticated;
