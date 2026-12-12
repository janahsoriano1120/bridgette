-- Admin plan control: entitlements, ledger, and admin-only functions.
-- Run AFTER admin_setup.sql. Safe to run more than once.
-- Health data is never read here. Age is returned only as a band.

create table if not exists public.user_plans (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  tier         text not null default 'free' check (tier in ('free','basic','premium','couple','family')),
  status       text not null default 'active' check (status in ('active','expired','cancelled')),
  source       text not null default 'paid' check (source in ('paid','waitlist_offer','founding_tester','comp')),
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz,
  discount_pct int not null default 0 check (discount_pct between 0 and 100),
  referred_by  text,
  updated_at   timestamptz not null default now()
);

create table if not exists public.plan_ledger (
  id             bigserial primary key,
  user_id        uuid not null references auth.users(id) on delete cascade,
  changed_by     uuid,
  changed_by_email text,
  action         text not null,
  from_tier      text,
  to_tier        text,
  from_source    text,
  to_source      text,
  from_ends_at   timestamptz,
  to_ends_at     timestamptz,
  discount_pct   int,
  reason         text not null check (length(trim(reason)) >= 3),
  created_at     timestamptz not null default now()
);
create index if not exists plan_ledger_user_idx on public.plan_ledger (user_id, created_at desc);

alter table public.user_plans  enable row level security;
alter table public.plan_ledger enable row level security;

drop policy if exists "own plan read"       on public.user_plans;
drop policy if exists "admin plans read"    on public.user_plans;
drop policy if exists "admin ledger read"   on public.plan_ledger;
create policy "own plan read"     on public.user_plans for select to authenticated using (user_id = auth.uid());
create policy "admin plans read"  on public.user_plans for select to authenticated using (is_admin());
create policy "admin ledger read" on public.plan_ledger for select to authenticated using (is_admin());
-- No insert, update or delete policies: changes only go through the functions below.

-- Admin list. No health data. Age band only.
create or replace function public.admin_users()
returns table (
  user_id uuid, email text, full_name text, role text, city text, age_band text,
  joined_at timestamptz, tier text, status text, source text, ends_at timestamptz,
  discount_pct int, referred_by text, on_waitlist boolean, tester_status text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  return query
  select p.id,
         coalesce(p.email, u.email::text),
         p.full_name::text,
         p.role::text,
         p.city::text,
         case when p.date_of_birth is null then 'Unknown'
              when extract(year from age(p.date_of_birth)) < 18 then 'Under 18'
              when extract(year from age(p.date_of_birth)) < 25 then '18-24'
              when extract(year from age(p.date_of_birth)) < 35 then '25-34'
              when extract(year from age(p.date_of_birth)) < 45 then '35-44'
              when extract(year from age(p.date_of_birth)) < 55 then '45-54'
              when extract(year from age(p.date_of_birth)) < 65 then '55-64'
              else '65+' end,
         u.created_at,
         coalesce(up.tier, nullif(lower(p.subscription_tier::text),''), 'free'),
         coalesce(up.status, 'active'),
         coalesce(up.source, 'paid'),
         up.ends_at,
         coalesce(up.discount_pct, 0),
         up.referred_by,
         exists (select 1 from waitlist w where lower(w.email) = lower(coalesce(p.email, u.email::text))),
         (select f.status::text from founding_tester_consents f
            where lower(f.email) = lower(coalesce(p.email, u.email::text)) limit 1)
  from profiles p
  join auth.users u on u.id = p.id
  left join user_plans up on up.user_id = p.id
  order by u.created_at desc;
end $$;

-- Set or change a plan. Reason is required. Writes the ledger in the same step.
create or replace function public.admin_set_plan(
  p_user uuid, p_tier text, p_source text, p_ends_at timestamptz,
  p_discount int, p_reason text, p_referred_by text default null)
returns void language plpgsql security definer set search_path = public as $$
declare old user_plans%rowtype;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'reason required'; end if;
  select * into old from user_plans where user_id = p_user;
  insert into user_plans (user_id, tier, status, source, starts_at, ends_at, discount_pct, referred_by, updated_at)
  values (p_user, p_tier, 'active', p_source, now(), p_ends_at, coalesce(p_discount,0), p_referred_by, now())
  on conflict (user_id) do update set tier = excluded.tier, status = 'active', source = excluded.source,
    ends_at = excluded.ends_at, discount_pct = excluded.discount_pct,
    referred_by = coalesce(excluded.referred_by, user_plans.referred_by), updated_at = now();
  -- keep the field the app reads in step
  update profiles set subscription_tier = p_tier where id = p_user;
  insert into plan_ledger (user_id, changed_by, changed_by_email, action, from_tier, to_tier, from_source, to_source,
                           from_ends_at, to_ends_at, discount_pct, reason)
  values (p_user, auth.uid(), auth.jwt() ->> 'email', 'set', old.tier, p_tier, old.source, p_source,
          old.ends_at, p_ends_at, coalesce(p_discount,0), p_reason);
end $$;

-- Extend by whole months, from today or from the current end date, whichever is later.
create or replace function public.admin_extend_plan(p_user uuid, p_months int, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare old user_plans%rowtype; new_end timestamptz;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'reason required'; end if;
  if p_months is null or p_months < 1 or p_months > 24 then raise exception 'months must be 1 to 24'; end if;
  select * into old from user_plans where user_id = p_user;
  if not found then raise exception 'this user has no plan record yet: set a plan first'; end if;
  new_end := greatest(coalesce(old.ends_at, now()), now()) + make_interval(months => p_months);
  update user_plans set ends_at = new_end, status = 'active', updated_at = now() where user_id = p_user;
  insert into plan_ledger (user_id, changed_by, changed_by_email, action, from_tier, to_tier, from_source, to_source,
                           from_ends_at, to_ends_at, discount_pct, reason)
  values (p_user, auth.uid(), auth.jwt() ->> 'email', 'extend ' || p_months || ' mo', old.tier, old.tier,
          old.source, old.source, old.ends_at, new_end, old.discount_pct, p_reason);
end $$;

revoke all on function public.admin_users() from public, anon;
revoke all on function public.admin_set_plan(uuid,text,text,timestamptz,int,text,text) from public, anon;
revoke all on function public.admin_extend_plan(uuid,int,text) from public, anon;
grant execute on function public.admin_users() to authenticated;
grant execute on function public.admin_set_plan(uuid,text,text,timestamptz,int,text,text) to authenticated;
grant execute on function public.admin_extend_plan(uuid,int,text) to authenticated;
