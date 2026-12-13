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
alter table public.booking_requests
  add column if not exists files jsonb not null default '[]'::jsonb,
  add column if not exists past_doctors jsonb not null default '[]'::jsonb,
  add column if not exists saw_others boolean;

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

-- Records a patient attaches to a booking request (labs, ultrasound, prescriptions). Private: only the doctor who got the request can open them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booking-files', 'booking-files', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','application/pdf'];
drop policy if exists "booking files patient upload" on storage.objects;
create policy "booking files patient upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'booking-files' and (storage.foldername(name))[1] = 'bk' and array_length(storage.foldername(name), 1) = 2);
drop policy if exists "booking files doctor read" on storage.objects;
create policy "booking files doctor read" on storage.objects for select to authenticated
  using (bucket_id = 'booking-files' and exists (
    select 1 from public.booking_requests b
    where b.provider_id = auth.uid() and b.files @> jsonb_build_array(jsonb_build_object('path', name))));

-- Provider profile: photo, title, credentials, languages, about.
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists title text;
alter table public.profiles add column if not exists credentials text;
alter table public.profiles add column if not exists languages text;
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists sub_specialty text;
alter table public.profiles add column if not exists additional_clinics text;

insert into storage.buckets (id, name, public) values ('provider-avatars', 'provider-avatars', true) on conflict (id) do nothing;
drop policy if exists "provider avatars public read" on storage.objects;
create policy "provider avatars public read" on storage.objects for select using (bucket_id = 'provider-avatars');
drop policy if exists "provider avatars own insert" on storage.objects;
create policy "provider avatars own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'provider-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "provider avatars own update" on storage.objects;
create policy "provider avatars own update" on storage.objects for update to authenticated
  using (bucket_id = 'provider-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "provider avatars own delete" on storage.objects;
create policy "provider avatars own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'provider-avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Public: doctor card and hours for the booking page (no video link, no ids).
create or replace function public.public_provider(p_code text)
returns jsonb language sql security definer set search_path = public stable as $$
  select jsonb_build_object(
    'name', p.full_name, 'specialty', p.specialty, 'clinic', p.clinic,
    'title', p.title, 'credentials', p.credentials, 'languages', p.languages, 'bio', p.bio, 'avatar', p.avatar_url,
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
alter table public.booking_requests add column if not exists patient_age int;
alter table public.booking_requests add column if not exists patient_dob date;
alter table public.booking_requests add column if not exists past_surgeries text;
alter table public.booking_requests add column if not exists family_history text;
alter table public.booking_requests add column if not exists patient_sex text;
alter table public.booking_requests add column if not exists patient_city text;
alter table public.booking_requests add column if not exists allergies text;
drop function if exists public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text,jsonb,jsonb,boolean);
drop function if exists public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text,jsonb,jsonb,boolean,int,text,text,text);
drop function if exists public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text,jsonb,jsonb,boolean,int,text,text,text,date);
drop function if exists public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean);
drop function if exists public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text,jsonb,jsonb,boolean,int,text,text,text,date,text,text);
alter table public.booking_requests add column if not exists clinic_consent boolean not null default false;
drop function if exists public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text);
create or replace function public.request_booking(
  p_code text, p_name text, p_email text, p_phone text, p_start timestamptz, p_type text,
  p_chief text, p_symptoms text, p_duration text, p_chronic text, p_purpose text, p_meds text, p_consent boolean,
  p_loc text default null, p_files jsonb default '[]'::jsonb, p_doctors jsonb default '[]'::jsonb, p_saw_others boolean default null,
  p_age int default null, p_sex text default null, p_city text default null, p_allergies text default null, p_dob date default null, p_surgeries text default null, p_family text default null, p_clinic boolean default false)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_set jsonb; v_len int; v_notice int; v_win int; v_end timestamptz;
  v_loc timestamp; v_dow int; v_min int; v_day jsonb; v_auto boolean; v_status text;
  v_l jsonb; v_days jsonb; v_is_tele boolean := false; v_lname text;
  v_files jsonb := '[]'::jsonb; v_docs jsonb := '[]'::jsonb; x jsonb;
begin
  if p_consent is not true then return 'invalid'; end if;
  if length(trim(coalesce(p_name,''))) < 2 or length(p_name) > 120 then return 'invalid'; end if;
  if length(trim(coalesce(p_chief,''))) < 2 then return 'invalid'; end if;
  if coalesce(p_email,'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 160 then return 'invalid'; end if;

  -- attached files: only paths in our own bucket folder, at most 6
  if jsonb_typeof(coalesce(p_files,'[]'::jsonb)) = 'array' then
    for x in select * from jsonb_array_elements(p_files) limit 6 loop
      if (x->>'path') ~ '^bk/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$' then
        v_files := v_files || jsonb_build_array(jsonb_build_object('path', x->>'path', 'name', left(coalesce(x->>'name',''),120), 'type', left(coalesce(x->>'type',''),60), 'size', case when (x->>'size') ~ '^[0-9]{1,9}$' then (x->>'size')::bigint else 0 end));
      end if;
    end loop;
  end if;
  -- other doctors seen in the past 12 months, at most 6
  if jsonb_typeof(coalesce(p_doctors,'[]'::jsonb)) = 'array' then
    for x in select * from jsonb_array_elements(p_doctors) limit 6 loop
      if length(trim(coalesce(x->>'specialty','') || coalesce(x->>'name','') || coalesce(x->>'diagnosis',''))) > 0 then
        v_docs := v_docs || jsonb_build_array(jsonb_build_object('specialty', left(coalesce(x->>'specialty',''),60), 'name', left(coalesce(x->>'name',''),120), 'diagnosis', left(coalesce(x->>'diagnosis',''),300)));
      end if;
    end loop;
  end if;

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
    chief_complaint, symptoms, duration, chronic_conditions, purpose, medications, status, location_id, location_name, is_tele, files, past_doctors, saw_others,
    patient_age, patient_sex, patient_city, allergies, patient_dob, past_surgeries, family_history, clinic_consent)
  values (v_id, p_start, v_end, case when p_loc is null then left(p_type,60) when v_is_tele then 'Video call' else 'In clinic' end, left(trim(p_name),120), lower(trim(p_email)), left(p_phone,30),
    left(trim(p_chief),500), left(p_symptoms,1500), left(p_duration,80), left(p_chronic,300), left(p_purpose,80), left(p_meds,1500), v_status, left(p_loc,40), v_lname, v_is_tele, v_files, v_docs, p_saw_others,
    case when p_dob between date '1900-01-01' and current_date then extract(year from age(current_date, p_dob))::int when p_age between 0 and 120 then p_age end, case when p_sex in ('Female','Male') then p_sex end, left(trim(p_city),80), left(trim(p_allergies),300), case when p_dob between date '1900-01-01' and current_date then p_dob end, left(trim(p_surgeries),600), left(trim(p_family),600), coalesce(p_clinic, false));
  return case when v_auto then 'ok_accepted' else 'ok' end;
end $$;

revoke all on function public.public_provider(text) from public;
revoke all on function public.public_busy(text, timestamptz, timestamptz) from public;
revoke all on function public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text,jsonb,jsonb,boolean,int,text,text,text,date,text,text,boolean) from public;
grant execute on function public.public_provider(text) to anon, authenticated;
grant execute on function public.public_busy(text, timestamptz, timestamptz) to anon, authenticated;
grant execute on function public.request_booking(text,text,text,text,timestamptz,text,text,text,text,text,text,text,boolean,text,jsonb,jsonb,boolean,int,text,text,text,date,text,text,boolean) to anon, authenticated;

-- ===== Patient pipeline (stages) =====
alter table public.booking_requests add column if not exists stage text;
grant update (status, stage) on public.booking_requests to authenticated;

create table if not exists public.provider_pipeline (
  provider_id uuid primary key references auth.users(id) on delete cascade,
  stages jsonb not null default '[]'::jsonb,
  patient_stage jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.provider_pipeline enable row level security;
revoke all on public.provider_pipeline from anon, authenticated;
grant select, insert, update on public.provider_pipeline to authenticated;
drop policy if exists provider_pipeline_own on public.provider_pipeline;
create policy provider_pipeline_own on public.provider_pipeline
  for all to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- ===== Private notes per patient (visible to the doctor only) =====
create table if not exists public.provider_patient_notes (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references auth.users(id) on delete cascade,
  patient_key text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists provider_patient_notes_idx on public.provider_patient_notes (provider_id, patient_key, created_at desc);
alter table public.provider_patient_notes enable row level security;
revoke all on public.provider_patient_notes from anon, authenticated;
grant select, insert, delete on public.provider_patient_notes to authenticated;
drop policy if exists provider_patient_notes_own on public.provider_patient_notes;
create policy provider_patient_notes_own on public.provider_patient_notes
  for all to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- ===== Printed documents (prescriptions, certificates, referrals): doctor's own copies =====
create table if not exists public.provider_documents (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references auth.users(id) on delete cascade,
  patient_key text not null,
  patient_name text,
  kind text not null check (kind in ('rx','mc','fit','ref')),
  doc_no text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists provider_documents_idx on public.provider_documents (provider_id, patient_key, created_at desc);
alter table public.provider_documents enable row level security;
revoke all on public.provider_documents from anon, authenticated;
grant select, insert, update, delete on public.provider_documents to authenticated;
drop policy if exists provider_documents_own on public.provider_documents;
create policy provider_documents_own on public.provider_documents
  for all to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- ===== Visit notes to a patient's email (booking-link patients who are not on the app yet) =====
create table if not exists public.held_patient_notes (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null,
  patient_email text not null,
  provider_name text, provider_profession text, provider_prc text, provider_specialty text,
  title text, note text not null, meds jsonb default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists held_patient_notes_email_idx on public.held_patient_notes (lower(patient_email));
alter table public.held_patient_notes enable row level security;
revoke all on public.held_patient_notes from anon, authenticated;

-- Doctor sends a note to an email. If that email already has an account, the note goes to that
-- patient as a pending note (they decide). If not, it is kept until they sign up with that email.
create or replace function public.send_note_to_email(
  p_email text, p_title text, p_note text, p_meds jsonb, p_name text, p_prof text, p_prc text, p_spec text
) returns text language plpgsql security definer set search_path = public, auth as $$
declare v_uid uuid; v_email text := lower(trim(coalesce(p_email,'')));
begin
  if auth.uid() is null or not exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'provider') then return 'not_allowed'; end if;
  if v_email !~ '^\S+@\S+\.\S+$' or length(trim(coalesce(p_note,''))) < 1 then return 'invalid'; end if;
  select id into v_uid from auth.users where lower(email) = v_email limit 1;
  if v_uid is not null then
    insert into share_notes(link_id, patient_id, provider_id, provider_name, provider_profession, provider_prc, provider_specialty, title, note, meds, status)
    values ('00000000-0000-0000-0000-000000000000', v_uid, auth.uid(), coalesce(p_name,'Doctor'), coalesce(p_prof,'Doctor'), p_prc, p_spec, left(p_title,140), left(p_note,6000), coalesce(p_meds,'[]'::jsonb), 'pending');
    return 'delivered';
  end if;
  insert into held_patient_notes(provider_id, patient_email, provider_name, provider_profession, provider_prc, provider_specialty, title, note, meds)
  values (auth.uid(), v_email, coalesce(p_name,'Doctor'), coalesce(p_prof,'Doctor'), p_prc, p_spec, left(p_title,140), left(p_note,6000), coalesce(p_meds,'[]'::jsonb));
  return 'held';
end $$;
revoke all on function public.send_note_to_email(text,text,text,jsonb,text,text,text,text) from public, anon;
grant execute on function public.send_note_to_email(text,text,text,jsonb,text,text,text,text) to authenticated;

-- When someone signs up with an email that has kept notes, the notes arrive in their account as pending notes.
create or replace function public.claim_held_notes() returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  insert into share_notes(link_id, patient_id, provider_id, provider_name, provider_profession, provider_prc, provider_specialty, title, note, meds, status)
  select '00000000-0000-0000-0000-000000000000', new.id, h.provider_id, h.provider_name, h.provider_profession, h.provider_prc, h.provider_specialty, h.title, h.note, h.meds, 'pending'
  from held_patient_notes h where lower(h.patient_email) = lower(new.email);
  delete from held_patient_notes where lower(patient_email) = lower(new.email);
  return new;
exception when others then
  return new; -- never block a sign up because of a note
end $$;
drop trigger if exists claim_held_notes_on_signup on auth.users;
create trigger claim_held_notes_on_signup after insert on auth.users
for each row execute function public.claim_held_notes();

-- ===== Note shortcuts: each doctor's own keyword templates for visit notes =====
create table if not exists public.provider_note_templates (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null,
  keyword text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists provider_note_templates_kw on public.provider_note_templates (provider_id, lower(keyword));
alter table public.provider_note_templates enable row level security;
revoke all on public.provider_note_templates from anon, authenticated;
grant select, insert, update, delete on public.provider_note_templates to authenticated;
drop policy if exists provider_note_templates_own on public.provider_note_templates;
create policy provider_note_templates_own on public.provider_note_templates
  for all to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- ===== Medicine shortcuts: each doctor's own keyword templates for prescription lines =====
create table if not exists public.provider_med_templates (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null,
  keyword text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists provider_med_templates_kw on public.provider_med_templates (provider_id, lower(keyword));
alter table public.provider_med_templates enable row level security;
revoke all on public.provider_med_templates from anon, authenticated;
grant select, insert, update, delete on public.provider_med_templates to authenticated;
drop policy if exists provider_med_templates_own on public.provider_med_templates;
create policy provider_med_templates_own on public.provider_med_templates
  for all to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- ===== Log of visit-note notice emails (the send-visit-note function writes here; no one else can read or write it) =====
create table if not exists public.visit_note_emails (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null,
  patient_email text not null,
  status text not null,
  error text,
  sent_at timestamptz not null default now()
);
create index if not exists visit_note_emails_idx on public.visit_note_emails (provider_id, sent_at desc);
alter table public.visit_note_emails enable row level security;
revoke all on public.visit_note_emails from anon, authenticated;

-- ===== Referral shortcuts: each doctor's own keyword templates for who they refer to and why =====
create table if not exists public.provider_ref_templates (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null,
  keyword text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists provider_ref_templates_kw on public.provider_ref_templates (provider_id, lower(keyword));
alter table public.provider_ref_templates enable row level security;
revoke all on public.provider_ref_templates from anon, authenticated;
grant select, insert, update, delete on public.provider_ref_templates to authenticated;
drop policy if exists provider_ref_templates_own on public.provider_ref_templates;
create policy provider_ref_templates_own on public.provider_ref_templates
  for all to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- ===== Practice panel: a doctor chooses which booking-link patients their practice colleagues can see =====
-- The doctor controls this, not the patient. It covers only the profile the doctor holds from the booking page
-- (intake answers and visit history), plus optionally the doctor's own visit notes and the documents they issued.
-- It never covers a patient's own Bridgette share link or a record an app patient controls.
create table if not exists public.provider_patient_shares (
  provider_id uuid not null,
  patient_key text not null,
  share_notes boolean not null default false,
  share_docs boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (provider_id, patient_key)
);
alter table public.provider_patient_shares enable row level security;
revoke all on public.provider_patient_shares from anon, authenticated;
grant select, insert, update, delete on public.provider_patient_shares to authenticated;
drop policy if exists provider_patient_shares_own on public.provider_patient_shares;
create policy provider_patient_shares_own on public.provider_patient_shares
  for all to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());

-- What colleagues in my practice have shared with the practice. Attached files, payment details and
-- anything the doctor did not tick are not included.
create or replace function public.practice_shared(p_practice uuid)
returns table(owner_id uuid, owner_name text, patient_key text, patient_name text, bookings jsonb, notes jsonb, docs jsonb)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_active_member(p_practice, auth.uid()) then return; end if;
  return query
  select s.provider_id, dr.full_name, s.patient_key,
    (select b.patient_name from booking_requests b where b.provider_id = s.provider_id and lower(b.patient_email) = s.patient_key order by b.created_at desc limit 1),
    coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'start_at', b.start_at, 'end_at', b.end_at, 'status', b.status, 'stage', b.stage, 'where', b.location_name, 'is_tele', b.is_tele,
        'patient_name', b.patient_name, 'email', b.patient_email, 'phone', b.patient_phone, 'dob', b.patient_dob, 'age', b.patient_age, 'sex', b.patient_sex, 'city', b.patient_city,
        'complaint', b.chief_complaint, 'symptoms', b.symptoms, 'duration', b.duration, 'chronic', b.chronic_conditions, 'meds', b.medications,
        'allergies', b.allergies, 'family', b.family_history, 'surgeries', b.past_surgeries) order by b.start_at desc)
      from booking_requests b where b.provider_id = s.provider_id and lower(b.patient_email) = s.patient_key and b.status <> 'declined'), '[]'::jsonb),
    case when s.share_notes then coalesce((select jsonb_agg(jsonb_build_object('body', n.body, 'created_at', n.created_at) order by n.created_at desc)
      from provider_patient_notes n where n.provider_id = s.provider_id and n.patient_key = s.patient_key), '[]'::jsonb) else '[]'::jsonb end,
    case when s.share_docs then coalesce((select jsonb_agg(jsonb_build_object('kind', d.kind, 'doc_no', d.doc_no, 'created_at', d.created_at) order by d.created_at desc)
      from provider_documents d where d.provider_id = s.provider_id and d.patient_key = s.patient_key), '[]'::jsonb) else '[]'::jsonb end
  from provider_patient_shares s
  join practice_members m on m.provider_id = s.provider_id and m.practice_id = p_practice and m.status = 'active'
  join profiles dr on dr.id = s.provider_id
  where s.provider_id <> auth.uid();
end $$;
revoke all on function public.practice_shared(uuid) from public, anon;
grant execute on function public.practice_shared(uuid) to authenticated;

-- Practice panel: shortcuts a doctor chooses to share with the practice. Each is a copy; colleagues add it to their own list and edit it there.
create table if not exists public.practice_shortcuts (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null,
  owner_id uuid not null default auth.uid(),
  owner_name text,
  kind text not null check (kind in ('note','med','ref')),
  keyword text not null,
  body text,
  data jsonb,
  created_at timestamptz not null default now(),
  unique (owner_id, kind, keyword)
);
alter table public.practice_shortcuts enable row level security;
drop policy if exists practice_shortcuts_read on public.practice_shortcuts;
create policy practice_shortcuts_read on public.practice_shortcuts for select to authenticated
  using (is_active_member(practice_id, auth.uid()));
drop policy if exists practice_shortcuts_write on public.practice_shortcuts;
create policy practice_shortcuts_write on public.practice_shortcuts for insert to authenticated
  with check (owner_id = auth.uid() and is_active_member(practice_id, auth.uid()));
drop policy if exists practice_shortcuts_update on public.practice_shortcuts;
create policy practice_shortcuts_update on public.practice_shortcuts for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and is_active_member(practice_id, auth.uid()));
drop policy if exists practice_shortcuts_delete on public.practice_shortcuts;
create policy practice_shortcuts_delete on public.practice_shortcuts for delete to authenticated
  using (owner_id = auth.uid());

-- Practice panel: one shared clinic folder. Any active doctor in the practice can add files and open them. The uploader or the practice owner can remove a file.
create table if not exists public.practice_vault (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null,
  uploaded_by uuid not null default auth.uid(),
  uploader_name text,
  name text not null,
  path text not null,
  size integer,
  created_at timestamptz not null default now()
);
alter table public.practice_vault enable row level security;
drop policy if exists practice_vault_read on public.practice_vault;
create policy practice_vault_read on public.practice_vault for select to authenticated
  using (is_active_member(practice_id, auth.uid()));
drop policy if exists practice_vault_add on public.practice_vault;
create policy practice_vault_add on public.practice_vault for insert to authenticated
  with check (uploaded_by = auth.uid() and is_active_member(practice_id, auth.uid()));
drop policy if exists practice_vault_remove on public.practice_vault;
create policy practice_vault_remove on public.practice_vault for delete to authenticated
  using (uploaded_by = auth.uid() or exists (
    select 1 from public.practice_members m
    where m.practice_id = practice_vault.practice_id and m.provider_id = auth.uid() and m.status = 'active' and m.role = 'owner'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('practice-vault', 'practice-vault', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
drop policy if exists "practice vault add" on storage.objects;
create policy "practice vault add" on storage.objects for insert to authenticated
  with check (bucket_id = 'practice-vault' and is_active_member(((storage.foldername(name))[1])::uuid, auth.uid()));
drop policy if exists "practice vault read" on storage.objects;
create policy "practice vault read" on storage.objects for select to authenticated
  using (bucket_id = 'practice-vault' and is_active_member(((storage.foldername(name))[1])::uuid, auth.uid()));
drop policy if exists "practice vault remove" on storage.objects;
create policy "practice vault remove" on storage.objects for delete to authenticated
  using (bucket_id = 'practice-vault' and is_active_member(((storage.foldername(name))[1])::uuid, auth.uid()));

-- Practice Vault: patient records kept within the clinic. Only bookings where the patient ticked
-- "my records are kept within the clinic's Bridgette accounts" appear. Doctors in the same active practice can see them.
create or replace function public.practice_records(p_practice uuid)
returns table(owner_id uuid, owner_name text, patient_key text, patient_name text, booking_id uuid, booked_at timestamptz, files jsonb, docs jsonb)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_active_member(p_practice, auth.uid()) then return; end if;
  return query
  select b.provider_id, dr.full_name, lower(b.patient_email), b.patient_name, b.id, b.start_at, coalesce(b.files, '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('kind', d.kind, 'doc_no', d.doc_no, 'created_at', d.created_at) order by d.created_at desc)
      from provider_documents d where d.provider_id = b.provider_id and d.patient_key = lower(b.patient_email)), '[]'::jsonb)
  from booking_requests b
  join practice_members m on m.provider_id = b.provider_id and m.practice_id = p_practice and m.status = 'active'
  join profiles dr on dr.id = b.provider_id
  where b.clinic_consent is true and b.status <> 'declined'
  order by b.start_at desc;
end $$;
revoke all on function public.practice_records(uuid) from public, anon;
grant execute on function public.practice_records(uuid) to authenticated;

drop policy if exists "booking files practice read" on storage.objects;
create policy "booking files practice read" on storage.objects for select to authenticated
  using (bucket_id = 'booking-files' and exists (
    select 1 from public.booking_requests b
    join public.practice_members pm on pm.provider_id = b.provider_id and pm.status = 'active'
    where b.clinic_consent is true and b.files @> jsonb_build_array(jsonb_build_object('path', name))
      and is_active_member(pm.practice_id, auth.uid())));

-- ===== Patient web portal: appointments and a limited health profile =====
-- Only a confirmed email can see the bookings made with that email.
create table if not exists public.patient_intake (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text, dob date, sex text, city text, phone text,
  chronic text, meds text, allergies text, family text, surgeries text,
  updated_at timestamptz not null default now()
);
alter table public.patient_intake enable row level security;
drop policy if exists patient_intake_own on public.patient_intake;
create policy patient_intake_own on public.patient_intake for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.my_appointments()
returns table(id uuid, start_at timestamptz, end_at timestamptz, status text, visit_type text, location_name text, is_tele boolean,
              chief text, created_at timestamptz, doctor_name text, doctor_specialty text, doctor_code text)
language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then return; end if;
  return query
  select b.id, b.start_at, b.end_at, b.status, b.visit_type, b.location_name, b.is_tele, b.chief_complaint, b.created_at,
         dr.full_name, dr.specialty, dr.user_code
  from booking_requests b join profiles dr on dr.id = b.provider_id
  where lower(b.patient_email) = v_email
  order by b.start_at desc limit 100;
end $$;
revoke all on function public.my_appointments() from public, anon;
grant execute on function public.my_appointments() to authenticated;

-- What the patient told us. Their saved profile wins, otherwise the answers from their latest booking.
create or replace function public.my_intake()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_email text; r patient_intake; b booking_requests;
begin
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then return null; end if;
  select * into r from patient_intake where user_id = auth.uid();
  if found then
    return jsonb_build_object('source','saved','email',v_email,'full_name',r.full_name,'dob',r.dob,'sex',r.sex,'city',r.city,'phone',r.phone,
      'chronic',r.chronic,'meds',r.meds,'allergies',r.allergies,'family',r.family,'surgeries',r.surgeries);
  end if;
  select * into b from booking_requests where lower(patient_email) = v_email order by created_at desc limit 1;
  if found then
    return jsonb_build_object('source','booking','email',v_email,'full_name',b.patient_name,'dob',b.patient_dob,'sex',b.patient_sex,'city',b.patient_city,'phone',b.patient_phone,
      'chronic',b.chronic_conditions,'meds',b.medications,'allergies',b.allergies,'family',b.family_history,'surgeries',b.past_surgeries);
  end if;
  return jsonb_build_object('source','none','email',v_email);
end $$;
revoke all on function public.my_intake() from public, anon;
grant execute on function public.my_intake() to authenticated;

create or replace function public.save_my_intake(p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare v_ok boolean; v_dob date;
begin
  select true into v_ok from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_ok is not true then return 'forbidden'; end if;
  begin v_dob := nullif(p->>'dob','')::date; exception when others then v_dob := null; end;
  if v_dob is not null and (v_dob < date '1900-01-01' or v_dob > current_date) then v_dob := null; end if;
  insert into patient_intake (user_id, full_name, dob, sex, city, phone, chronic, meds, allergies, family, surgeries, updated_at)
  values (auth.uid(), left(trim(p->>'full_name'),120), v_dob, case when p->>'sex' in ('Female','Male') then p->>'sex' end, left(trim(p->>'city'),80), left(trim(p->>'phone'),30),
          left(trim(p->>'chronic'),1500), left(trim(p->>'meds'),1500), left(trim(p->>'allergies'),1500), left(trim(p->>'family'),1500), left(trim(p->>'surgeries'),1500), now())
  on conflict (user_id) do update set full_name = excluded.full_name, dob = excluded.dob, sex = excluded.sex, city = excluded.city, phone = excluded.phone,
    chronic = excluded.chronic, meds = excluded.meds, allergies = excluded.allergies, family = excluded.family, surgeries = excluded.surgeries, updated_at = now();
  return 'ok';
end $$;
revoke all on function public.save_my_intake(jsonb) from public, anon;
grant execute on function public.save_my_intake(jsonb) to authenticated;
