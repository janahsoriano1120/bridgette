-- Booking requests from patients, public booking page support.
-- Run once in the Supabase SQL editor. Requires provider_schedule (provider_schedule.sql) first.

create table if not exists public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references auth.users(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  visit_type text,
  patient_name text not null,
  patient_email text not null,
  patient_phone text,
  chief_complaint text not null,
  symptoms text,
  duration text,
  chronic_conditions text,
  purpose text,
  medications text,
  consent_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now()
);
alter table public.booking_requests
  add column if not exists location_id text,
  add column if not exists location_name text,
  add column if not exists is_tele boolean not null default false;

create index if not exists booking_requests_provider_idx on public.booking_requests (provider_id, start_at);

alter table public.booking_requests enable row level security;
revoke all on public.booking_requests from anon, authenticated;
grant select on public.booking_requests to authenticated;
grant update (status) on public.booking_requests to authenticated;

drop policy if exists "provider reads own booking requests" on public.booking_requests;
create policy "provider reads own booking requests" on public.booking_requests
  for select to authenticated using (provider_id = auth.uid());
drop policy if exists "provider answers own booking requests" on public.booking_requests;
create policy "provider answers own booking requests" on public.booking_requests
  for update to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- Google (or other) calendars connected by a doctor. The secret link is never readable from the browser.
create table if not exists public.provider_calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references auth.users(id) on delete cascade,
  label text,
  ical_url text not null,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
alter table public.provider_calendar_feeds enable row level security;
revoke all on public.provider_calendar_feeds from anon, authenticated;
grant select (id, provider_id, label, last_synced_at, last_error, created_at) on public.provider_calendar_feeds to authenticated;
drop policy if exists "provider reads own calendar feeds" on public.provider_calendar_feeds;
create policy "provider reads own calendar feeds" on public.provider_calendar_feeds
  for select to authenticated using (provider_id = auth.uid());

-- Busy times copied from the doctor's connected calendar. Only start and end, never event names.
create table if not exists public.provider_busy (
  id bigint generated always as identity primary key,
  provider_id uuid not null references auth.users(id) on delete cascade,
  feed_id uuid not null references public.provider_calendar_feeds(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null
);
create index if not exists provider_busy_idx on public.provider_busy (provider_id, start_at);
alter table public.provider_busy enable row level security;
revoke all on public.provider_busy from anon, authenticated;
grant select on public.provider_busy to authenticated;
drop policy if exists "provider reads own busy times" on public.provider_busy;
create policy "provider reads own busy times" on public.provider_busy
  for select to authenticated using (provider_id = auth.uid());

-- Payment QR images (GCash, Maya, bank QR). Each doctor writes only inside their own folder.
insert into storage.buckets (id, name, public) values ('payment-qr', 'payment-qr', true) on conflict (id) do nothing;
drop policy if exists "payment qr public read" on storage.objects;
create policy "payment qr public read" on storage.objects for select using (bucket_id = 'payment-qr');
drop policy if exists "payment qr own insert" on storage.objects;
create policy "payment qr own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "payment qr own update" on storage.objects;
create policy "payment qr own update" on storage.objects for update to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "payment qr own delete" on storage.objects;
create policy "payment qr own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);

-- Public: doctor card and hours for the booking page (no video link, no ids).
create or replace function public.public_provider(p_code text)
returns jsonb language sql security definer set search_path = public stable as $$
  select jsonb_build_object(
    'name', p.full_name, 'specialty', p.specialty, 'clinic', p.clinic,
    'settings', coalesce(s.settings, '{}'::jsonb) - 'link' - 'pay')
  from public.profiles p
  left join public.provider_schedule s on s.provider_id = p.id
  where p.user_code = upper(trim(p_code)) and p.role = 'provider'
  limit 1
$$;

-- Public: only the busy time ranges, nothing about who booked.
drop function if exists public.public_busy(text, timestamptz, timestamptz);
create function public.public_busy(p_code text, p_from timestamptz, p_to timestamptz)
returns table (start_at timestamptz, end_at timestamptz, is_tele boolean, all_places boolean)
language sql security definer set search_path = public stable as $$
  select b.start_at, b.end_at, b.is_tele, false
  from public.booking_requests b
  join public.profiles p on p.id = b.provider_id
  where p.user_code = upper(trim(p_code))
    and b.status in ('pending','accepted')
    and b.start_at < p_to and b.end_at > p_from
  union all
  select x.start_at, x.end_at, false, true
  from public.provider_busy x
  join public.profiles p on p.id = x.provider_id
  where p.user_code = upper(trim(p_code))
    and x.start_at < p_to and x.end_at > p_from
$$;

-- Clinics cannot overlap each other. Telemedicine can overlap a clinic visit, but not another telemedicine visit.
-- Public: a patient asks for a time. Returns ok, ok_accepted, taken, closed, too_soon, too_far, limit, invalid, not_found.
drop function if exists public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean);
create or replace function public.request_booking(
  p_code text, p_name text, p_email text, p_phone text, p_start timestamptz, p_type text,
  p_chief text, p_symptoms text, p_duration text, p_chronic text, p_purpose text, p_meds text, p_consent boolean,
  p_loc text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_set jsonb; v_len int; v_notice int; v_win int; v_end timestamptz;
  v_loc timestamp; v_dow int; v_min int; v_day jsonb; v_auto boolean; v_status text;
  v_l jsonb; v_days jsonb; v_is_tele boolean := false; v_lname text;
begin
  if p_consent is not true then return 'invalid'; end if;
  if length(trim(coalesce(p_name,''))) < 2 or length(p_name) > 120 then return 'invalid'; end if;
  if length(trim(coalesce(p_chief,''))) < 2 then return 'invalid'; end if;
  if coalesce(p_email,'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 160 then return 'invalid'; end if;

  select p.id, s.settings into v_id, v_set
  from public.profiles p join public.provider_schedule s on s.provider_id = p.id
  where p.user_code = upper(trim(p_code)) and p.role = 'provider';
  if v_id is null then return 'not_found'; end if;

  v_len := coalesce((v_set->>'len')::int, 30);
  v_notice := coalesce((v_set->>'notice')::int, 12);
  v_win := coalesce((v_set->>'win')::int, 30);
  v_end := p_start + make_interval(mins => v_len);
  if p_start < now() + make_interval(hours => v_notice) then return 'too_soon'; end if;
  if p_start > now() + make_interval(days => v_win) then return 'too_far'; end if;

  v_loc := p_start at time zone 'Asia/Manila';
  v_dow := extract(isodow from v_loc)::int - 1;
  v_min := extract(hour from v_loc)::int * 60 + extract(minute from v_loc)::int;
  if p_loc is not null and v_set ? 'locs' then
    select l into v_l from jsonb_array_elements(v_set->'locs') l where l->>'id' = p_loc limit 1;
    if v_l is null then return 'closed'; end if;
    v_days := v_l->'days';
    v_is_tele := coalesce((v_l->>'tele')::boolean, false);
    v_lname := left(v_l->>'name', 80);
  else
    v_days := v_set->'days';
  end if;
  v_day := v_days->v_dow;
  if v_day is null or coalesce((v_day->>'on')::boolean, false) = false then return 'closed'; end if;
  if not exists (select 1 from jsonb_array_elements(v_day->'r') r
                 where (r->>0)::int <= v_min and v_min + v_len <= (r->>1)::int) then return 'closed'; end if;
  begin
    if exists (select 1 from jsonb_array_elements(coalesce(v_set->'off','[]'::jsonb)) o
               where to_date(o->>'d', 'Mon DD, YYYY') = v_loc::date) then return 'closed'; end if;
  exception when others then null;
  end;

  if exists (select 1 from public.provider_busy x where x.provider_id = v_id and x.start_at < v_end and x.end_at > p_start) then
    return 'taken';
  end if;
  if exists (select 1 from public.booking_requests b where b.provider_id = v_id
             and b.status in ('pending','accepted') and b.is_tele = v_is_tele
             and not (v_is_tele and coalesce((v_set->>'teleOverlap')::boolean, false))
             and b.start_at < v_end and b.end_at > p_start) then
    return 'taken';
  end if;
  if (select count(*) from public.booking_requests b where b.provider_id = v_id
        and lower(b.patient_email) = lower(trim(p_email)) and b.status = 'pending') >= 3 then
    return 'limit';
  end if;

  v_auto := coalesce((v_set->>'auto')::boolean, false);
  v_status := case when v_auto then 'accepted' else 'pending' end;
  insert into public.booking_requests (provider_id, start_at, end_at, visit_type, patient_name, patient_email, patient_phone,
    chief_complaint, symptoms, duration, chronic_conditions, purpose, medications, status, location_id, location_name, is_tele)
  values (v_id, p_start, v_end, case when p_loc is null then left(p_type,60) when v_is_tele then 'Video call' else 'In clinic' end, left(trim(p_name),120), lower(trim(p_email)), left(p_phone,30),
    left(trim(p_chief),500), left(p_symptoms,1500), left(p_duration,80), left(p_chronic,300), left(p_purpose,80), left(p_meds,1500), v_status, left(p_loc,40), v_lname, v_is_tele);
  return case when v_auto then 'ok_accepted' else 'ok' end;
end $$;

revoke all on function public.public_provider(text) from public;
revoke all on function public.public_busy(text, timestamptz, timestamptz) from public;
revoke all on function public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text) from public;
grant execute on function public.public_provider(text) to anon, authenticated;
grant execute on function public.public_busy(text, timestamptz, timestamptz) to anon, authenticated;
grant execute on function public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text) to anon, authenticated;
