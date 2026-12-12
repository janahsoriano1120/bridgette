-- Admin pipeline and people profiles. Run AFTER admin_setup.sql and admin_plans.sql. Safe to run more than once.
-- Stores only pipeline stages, a stage per person, referrals and admin notes.
-- The profile function returns relationships and counts only, never health records.

create table if not exists public.crm_stages (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  color      text not null default '#5C7340',
  position   int  not null default 0,
  auto_key   text,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_people (
  email             text primary key,
  stage_id          uuid references public.crm_stages(id) on delete set null,
  referred_by_email text,
  updated_by        text,
  updated_at        timestamptz not null default now()
);

create table if not exists public.crm_events (
  id         bigserial primary key,
  email      text not null,
  kind       text not null check (kind in ('note','stage','referral')),
  body       text not null,
  by_email   text,
  created_at timestamptz not null default now()
);
create index if not exists crm_events_email_idx on public.crm_events (email, created_at desc);

alter table public.crm_stages enable row level security;
alter table public.crm_people enable row level security;
alter table public.crm_events enable row level security;

drop policy if exists "admin crm_stages" on public.crm_stages;
drop policy if exists "admin crm_people" on public.crm_people;
drop policy if exists "admin crm_events" on public.crm_events;
create policy "admin crm_stages" on public.crm_stages for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin crm_people" on public.crm_people for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin crm_events" on public.crm_events for all to authenticated using (is_admin()) with check (is_admin());

-- Starter stages. Rename, recolor, reorder, add or delete them from the admin page.
insert into public.crm_stages (name, color, position, auto_key)
select v.name, v.color, v.position, v.auto_key
from (values
  ('Waitlist',  '#B8A58A', 1, 'waitlist'),
  ('Invited',   '#C9972B', 2, 'invited'),
  ('Applied',   '#C4611A', 3, 'applied'),
  ('Approved',  '#8FA46E', 4, 'approved'),
  ('Signed up', '#5C7340', 5, 'signed_up'),
  ('Paying',    '#27341F', 6, 'paying')
) as v(name, color, position, auto_key)
where not exists (select 1 from public.crm_stages);

-- Relationships for one person. Names and counts only: no specialties, no health records,
-- no titles of in-app activity, and no names of children.
create or replace function public.admin_person(p_user uuid, p_email text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb := jsonb_build_object('doctors','[]'::jsonb,'patients','[]'::jsonb,'caregivers','[]'::jsonb,
                                      'caregiver_for','[]'::jsonb,'kids',0,'last_active',null,'activity_90d',0);
        x jsonb; n int; n2 int; t timestamptz; t2 timestamptz;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_user is null then return r; end if;

  begin  -- doctors this person is connected to
    select coalesce(jsonb_agg(jsonb_build_object('name', d.full_name, 'clinic', d.clinic,
             'since', to_jsonb(pp)->>'created_at') order by d.full_name), '[]'::jsonb) into x
    from provider_patients pp join profiles d on d.id = pp.provider_id
    where pp.patient_id = p_user and coalesce(pp.is_active, true);
    r := r || jsonb_build_object('doctors', x);
  exception when others then null; end;

  begin  -- if this person is a doctor: who they are connected to
    select coalesce(jsonb_agg(jsonb_build_object('name', pt.full_name, 'email', coalesce(pt.email,'')) order by pt.full_name), '[]'::jsonb) into x
    from provider_patients pp join profiles pt on pt.id = pp.patient_id
    where pp.provider_id = p_user and coalesce(pp.is_active, true);
    r := r || jsonb_build_object('patients', x);
  exception when others then null; end;

  begin  -- caregivers this person has added
    select coalesce(jsonb_agg(jsonb_build_object('name', c.caregiver_name, 'email', c.caregiver_email,
             'tier', c.tier, 'status', c.status)), '[]'::jsonb) into x
    from caregiver_links c where c.patient_id = p_user and coalesce(c.status,'') <> 'revoked';
    r := r || jsonb_build_object('caregivers', x);
  exception when others then null; end;

  begin  -- people this person looks after
    select coalesce(jsonb_agg(jsonb_build_object('name', pt.full_name, 'email', coalesce(pt.email,''),
             'tier', c.tier, 'status', c.status)), '[]'::jsonb) into x
    from caregiver_links c join profiles pt on pt.id = c.patient_id
    where lower(c.caregiver_email) = lower(p_email) and coalesce(c.status,'') <> 'revoked';
    r := r || jsonb_build_object('caregiver_for', x);
  exception when others then null; end;

  begin  -- dependent profiles: a count only
    select count(*) into n from kids where parent_id = p_user;
    r := r || jsonb_build_object('kids', n);
  exception when others then null; end;

  begin  -- last active and a total, never what they did
    select max(created_at), count(*) filter (where created_at > now() - interval '90 days') into t, n
    from activity_events where user_id = p_user;
    r := r || jsonb_build_object('last_active', t, 'activity_90d', coalesce(n,0));
  exception when others then null; end;

  begin  -- AI feature use: counts and dates only, never what was analyzed
    select count(*) filter (where coalesce(to_jsonb(f)->>'health_flag', to_jsonb(f)->>'ai_notes') is not null),
           count(*) filter (where coalesce(to_jsonb(f)->>'health_flag', to_jsonb(f)->>'ai_notes') is not null
                            and f.created_at > now() - interval '30 days'),
           max(f.created_at) filter (where coalesce(to_jsonb(f)->>'health_flag', to_jsonb(f)->>'ai_notes') is not null)
    into n, n2, t2 from food_logs f where f.patient_id = p_user;
    r := r || jsonb_build_object('ai_food', jsonb_build_object('total', coalesce(n,0), 'd30', coalesce(n2,0), 'last', t2));
  exception when others then null; end;

  begin
    select count(*), count(*) filter (where created_at > now() - interval '30 days'), max(created_at)
    into n, n2, t2 from label_scans where user_id = p_user;
    r := r || jsonb_build_object('ai_labels', jsonb_build_object('total', coalesce(n,0), 'd30', coalesce(n2,0), 'last', t2));
  exception when others then null; end;

  return r;
end $$;

revoke all on function public.admin_person(uuid, text) from public, anon;
grant execute on function public.admin_person(uuid, text) to authenticated;

-- Lead source from in-app invites. Names and emails only, no health data.
-- Caregiver invite: a patient invited this email as a caregiver before the account existed.
-- Doctor invite: the person was connected to a doctor within a day of creating their account.
create or replace function public.admin_lead_sources()
returns table (email text, kind text, inviter_name text, inviter_email text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  begin
    return query
    select lower(c.caregiver_email)::text, 'caregiver'::text, pt.full_name::text,
           lower(coalesce(pt.email, au.email))::text
    from caregiver_links c
    join profiles pt on pt.id = c.patient_id
    left join auth.users au on au.id = pt.id
    join auth.users cu on lower(cu.email) = lower(c.caregiver_email)
    where nullif(to_jsonb(c)->>'created_at','')::timestamptz < cu.created_at;
  exception when others then null; end;
  begin
    return query
    select lower(pu.email)::text, 'doctor'::text, d.full_name::text, lower(coalesce(d.email, du.email))::text
    from provider_patients pp
    join auth.users pu on pu.id = pp.patient_id
    join profiles d on d.id = pp.provider_id
    left join auth.users du on du.id = pp.provider_id
    where nullif(to_jsonb(pp)->>'created_at','')::timestamptz
          between pu.created_at - interval '1 day' and pu.created_at + interval '1 day';
  exception when others then null; end;
end $$;

revoke all on function public.admin_lead_sources() from public, anon;
grant execute on function public.admin_lead_sources() to authenticated;

-- Payment history. Admin-recorded for now (GCash, bank transfer, card machine, store payouts).
-- Never put card numbers, account numbers or passwords in this table: references only.
create table if not exists public.payments (
  id           bigserial primary key,
  email        text not null,
  amount       numeric(12,2) not null check (amount >= 0),
  currency     text not null default 'PHP',
  status       text not null default 'paid' check (status in ('paid','refunded','failed','pending')),
  method       text,
  reference    text,
  plan         text,
  note         text,
  paid_at      timestamptz not null default now(),
  recorded_by  text,
  created_at   timestamptz not null default now()
);
create index if not exists payments_email_idx on public.payments (lower(email), paid_at desc);
alter table public.payments enable row level security;
drop policy if exists "admin payments" on public.payments;
create policy "admin payments" on public.payments for all to authenticated using (is_admin()) with check (is_admin());

-- Invitation log. The send-invite function writes here; admins read it.
create table if not exists public.crm_invites (
  id         uuid primary key default gen_random_uuid(),
  email      text not null,
  name       text,
  kind       text not null check (kind in ('founding_tester','patient','provider')),
  note       text,
  status     text not null default 'sent' check (status in ('sent','failed')),
  error      text,
  invited_by text,
  sent_at    timestamptz not null default now()
);
create index if not exists crm_invites_email_idx on public.crm_invites (lower(email), sent_at desc);
alter table public.crm_invites enable row level security;
drop policy if exists "admin crm_invites" on public.crm_invites;
create policy "admin crm_invites" on public.crm_invites for select to authenticated using (is_admin());
