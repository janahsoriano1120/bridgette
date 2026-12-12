-- Share link viewer for doctors (adult records). Safe to run more than once.
alter table share_links add column if not exists includes_labs boolean default true;
alter table share_links add column if not exists includes_meds boolean default true;
alter table share_links add column if not exists includes_records boolean default true;
alter table share_links add column if not exists includes_lifestyle boolean default false;
alter table share_links add column if not exists snapshot jsonb;

-- Who opened a link, and when (privacy notice: we record which provider opened it)
create table if not exists share_link_views (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null,
  patient_id uuid not null,
  viewer_name text not null,
  viewer_profession text not null,
  viewer_prc text,
  opened_at timestamptz not null default now()
);
alter table share_link_views enable row level security;
drop policy if exists "patient reads own link views" on share_link_views;
create policy "patient reads own link views" on share_link_views for select using (auth.uid() = patient_id);

-- Notes a doctor writes back. They join the history only if the patient accepts them.
create table if not exists share_notes (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null,
  patient_id uuid not null,
  provider_name text not null,
  provider_profession text not null,
  provider_prc text,
  title text,
  note text not null,
  diagnosis text,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table share_notes enable row level security;
drop policy if exists "patient reads own share notes" on share_notes;
create policy "patient reads own share notes" on share_notes for select using (auth.uid() = patient_id);
drop policy if exists "patient decides own share notes" on share_notes;
create policy "patient decides own share notes" on share_notes for update using (auth.uid() = patient_id) with check (auth.uid() = patient_id);

-- The doctor page calls this. It checks the link, logs the opening, and returns only what the patient allowed.
create or replace function open_share(p_token text, p_name text, p_profession text, p_prc text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l record; prof jsonb; out jsonb;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_profession),'') = '' then
    return jsonb_build_object('error','identity');
  end if;
  select * into l from share_links where token::text = p_token limit 1;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if l.is_active is distinct from true then return jsonb_build_object('error','revoked'); end if;
  if l.expires_at is not null and l.expires_at < now() then return jsonb_build_object('error','expired'); end if;

  insert into share_link_views(link_id, patient_id, viewer_name, viewer_profession, viewer_prc)
  values (l.id, l.patient_id, trim(p_name), trim(p_profession), nullif(trim(coalesce(p_prc,'')),''));

  select to_jsonb(p) into prof from profiles p where p.id = l.patient_id;
  out := jsonb_build_object(
    'patient', jsonb_build_object(
      'name', coalesce(prof->>'full_name', trim(coalesce(prof->>'first_name','') || ' ' || coalesce(prof->>'last_name','')), 'Patient'),
      'dob', coalesce(prof->>'date_of_birth', prof->>'birthdate', prof->>'dob'),
      'sex', coalesce(prof->>'biological_sex', prof->>'sex')
    ),
    'expires_at', l.expires_at,
    'snapshot', l.snapshot,
    'includes', jsonb_build_object('labs', coalesce(l.includes_labs,true), 'meds', coalesce(l.includes_meds,true), 'records', coalesce(l.includes_records,true), 'lifestyle', coalesce(l.includes_lifestyle,false))
  );

  if coalesce(l.includes_labs,true) then
    out := out || jsonb_build_object('labs', coalesce((
      select jsonb_agg(jsonb_build_object('test', test_name, 'value', value, 'unit', unit, 'low', reference_low, 'high', reference_high, 'date', record_date) order by record_date)
      from lab_values where patient_id = l.patient_id), '[]'::jsonb));
  end if;

  if coalesce(l.includes_meds,true) then
    out := out || jsonb_build_object('meds', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'dosage', dosage, 'frequency', frequency, 'reason', reason))
      from supplements where patient_id = l.patient_id and active = true), '[]'::jsonb));
  end if;

  if coalesce(l.includes_records,true) then
    out := out || jsonb_build_object('records', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'facility', lab_facility, 'date', record_date, 'type', record_type, 'summary', summary,
        'by_doctor', coalesce((details->>'shared_by_doctor')::boolean,false), 'provider', details->>'provider_name', 'medications', coalesce(details->'medications','[]'::jsonb)) order by record_date desc)
      from medical_records where patient_id = l.patient_id), '[]'::jsonb));
  end if;

  if coalesce(l.includes_lifestyle,false) then
    out := out || jsonb_build_object(
      'food', coalesce((select jsonb_agg(jsonb_build_object('date', log_date, 'meal', meal_type, 'what', description) order by log_date desc)
        from food_logs where patient_id = l.patient_id and log_date >= (current_date - 30)), '[]'::jsonb),
      'sleep', coalesce((select jsonb_agg(jsonb_build_object('date', log_date, 'hours', hours_slept) order by log_date desc)
        from sleep_logs where patient_id = l.patient_id and log_date >= (current_date - 30)), '[]'::jsonb));
  end if;

  out := out || jsonb_build_object('notes', coalesce((
    select jsonb_agg(jsonb_build_object('title', title, 'note', note, 'status', status, 'created_at', created_at) order by created_at desc)
    from share_notes where link_id = l.id and lower(provider_name) = lower(trim(p_name))), '[]'::jsonb));
  return out;
end $$;

-- A doctor writes a note back. It waits for the patient to accept it.
create or replace function submit_share_note(p_token text, p_name text, p_profession text, p_prc text, p_title text, p_note text, p_diagnosis text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l record;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_profession),'') = '' or coalesce(trim(p_note),'') = '' then
    return jsonb_build_object('error','missing');
  end if;
  select * into l from share_links where token::text = p_token limit 1;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if l.is_active is distinct from true then return jsonb_build_object('error','revoked'); end if;
  if l.expires_at is not null and l.expires_at < now() then return jsonb_build_object('error','expired'); end if;
  -- the diagnosis field is only kept for licensed providers (PRC number given)
  insert into share_notes(link_id, patient_id, provider_name, provider_profession, provider_prc, title, note, diagnosis)
  values (l.id, l.patient_id, trim(p_name), trim(p_profession), nullif(trim(coalesce(p_prc,'')),''), nullif(trim(coalesce(p_title,'')),''), trim(p_note),
          case when nullif(trim(coalesce(p_prc,'')),'') is not null then nullif(trim(coalesce(p_diagnosis,'')),'') else null end);
  return jsonb_build_object('ok', true);
end $$;

grant execute on function open_share(text, text, text, text) to anon, authenticated;
grant execute on function submit_share_note(text, text, text, text, text, text, text) to anon, authenticated;
