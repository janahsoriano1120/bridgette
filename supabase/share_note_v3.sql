-- Share note round 3. Run after 1, 2 and 4. Safe to run more than once.
-- Adds: credentials, subspecialty, medications, attachments (private storage), provider signups, "Dr." prefix.

alter table share_notes add column if not exists provider_credentials text;
alter table share_notes add column if not exists provider_subspecialty text;
alter table share_notes add column if not exists meds jsonb default '[]'::jsonb;
alter table share_notes add column if not exists attachments jsonb default '[]'::jsonb;
alter table share_link_views add column if not exists viewer_credentials text;
alter table share_link_views add column if not exists viewer_subspecialty text;

-- Private bucket for files a doctor attaches. Only the patient who owns the link can read them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('share-notes', 'share-notes', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update set file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

create or replace function share_link_ok(p_link text) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from share_links where id::text = p_link and is_active = true and (expires_at is null or expires_at > now()))
$$;
grant execute on function share_link_ok(text) to anon, authenticated;

drop policy if exists "share notes doctor upload" on storage.objects;
create policy "share notes doctor upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'share-notes' and share_link_ok((storage.foldername(name))[1]));

drop policy if exists "share notes patient read" on storage.objects;
create policy "share notes patient read" on storage.objects for select to authenticated
  using (bucket_id = 'share-notes' and exists (select 1 from share_links l where l.id::text = (storage.foldername(name))[1] and l.patient_id = auth.uid()));

-- Name helpers. Physicians with a PRC number get "Dr." in front. "MD" is added when shown.
create or replace function share_base_name(p_name text, p_prof text, p_prc text) returns text
language sql immutable as $$
  select case
    when lower(trim(p_prof)) = 'physician' and nullif(trim(coalesce(p_prc,'')),'') is not null
      then 'Dr. ' || regexp_replace(regexp_replace(trim(p_name), '^(dr|dra|doc)\.?\s+', '', 'i'), '\s*,?\s*md\.?$', '', 'i')
    else trim(p_name) end
$$;
create or replace function share_clean_creds(p_c text) returns text
language sql immutable as $$
  select nullif(regexp_replace(regexp_replace(trim(coalesce(p_c,'')), '\mMD\M,?\s*', '', 'gi'), '^[,\s]+|[,\s]+$', '', 'g'), '')
$$;

drop function if exists open_share(text, text, text, text, text);
drop function if exists submit_share_note(text, text, text, text, text, text, text, text);

create or replace function open_share(p_token text, p_name text, p_profession text, p_prc text default null, p_specialty text default null, p_credentials text default null, p_subspecialty text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l record; prof jsonb; out jsonb; v_name text; v_prc text; v_md boolean; v_cred text;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_profession),'') = '' then
    return jsonb_build_object('error','identity');
  end if;
  v_prc := nullif(trim(coalesce(p_prc,'')),'');
  if v_prc is null and trim(p_profession) in ('Physician','Nurse','Pharmacist','Nutritionist-Dietitian','Physical therapist','Psychologist') then
    return jsonb_build_object('error','prc');
  end if;
  v_name := share_base_name(p_name, p_profession, v_prc);
  v_md := lower(trim(p_profession)) = 'physician' and v_prc is not null;
  v_cred := share_clean_creds(p_credentials);

  select * into l from share_links where token::text = p_token limit 1;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if l.is_active is distinct from true then return jsonb_build_object('error','revoked'); end if;
  if l.expires_at is not null and l.expires_at < now() then return jsonb_build_object('error','expired'); end if;

  insert into share_link_views(link_id, patient_id, viewer_name, viewer_profession, viewer_prc, viewer_specialty, viewer_credentials, viewer_subspecialty)
  values (l.id, l.patient_id, v_name, trim(p_profession), v_prc, nullif(trim(coalesce(p_specialty,'')),''), v_cred, nullif(trim(coalesce(p_subspecialty,'')),''));

  select to_jsonb(p) into prof from profiles p where p.id = l.patient_id;
  out := jsonb_build_object(
    'link_id', l.id,
    'viewer', jsonb_build_object('name', v_name, 'md', v_md, 'credentials', v_cred),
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
    from share_notes where link_id = l.id and (lower(provider_name) = lower(v_name) or (v_prc is not null and provider_prc = v_prc))), '[]'::jsonb));
  return out;
end $$;

create or replace function submit_share_note(p_token text, p_name text, p_profession text, p_prc text, p_title text, p_note text, p_diagnosis text default null, p_specialty text default null, p_credentials text default null, p_subspecialty text default null, p_meds jsonb default '[]'::jsonb, p_attachments jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l record; v_prc text; v_name text;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_profession),'') = '' or coalesce(trim(p_note),'') = '' then
    return jsonb_build_object('error','missing');
  end if;
  v_prc := nullif(trim(coalesce(p_prc,'')),'');
  if v_prc is null and trim(p_profession) in ('Physician','Nurse','Pharmacist','Nutritionist-Dietitian','Physical therapist','Psychologist') then
    return jsonb_build_object('error','prc');
  end if;
  v_name := share_base_name(p_name, p_profession, v_prc);
  select * into l from share_links where token::text = p_token limit 1;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if l.is_active is distinct from true then return jsonb_build_object('error','revoked'); end if;
  if l.expires_at is not null and l.expires_at < now() then return jsonb_build_object('error','expired'); end if;

  if jsonb_typeof(coalesce(p_meds,'[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_meds,'[]'::jsonb)) > 20 or length(coalesce(p_meds,'[]'::jsonb)::text) > 12000 then
    return jsonb_build_object('error','meds');
  end if;
  if jsonb_typeof(coalesce(p_attachments,'[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_attachments,'[]'::jsonb)) > 6
     or exists (select 1 from jsonb_array_elements(coalesce(p_attachments,'[]'::jsonb)) a where coalesce(a->>'path','') not like l.id::text || '/%' or coalesce(trim(a->>'name'),'') = '') then
    return jsonb_build_object('error','attachment');
  end if;

  insert into share_notes(link_id, patient_id, provider_name, provider_profession, provider_prc, provider_specialty, provider_subspecialty, provider_credentials, title, note, diagnosis, meds, attachments)
  values (l.id, l.patient_id, v_name, trim(p_profession), v_prc, nullif(trim(coalesce(p_specialty,'')),''), nullif(trim(coalesce(p_subspecialty,'')),''), share_clean_creds(p_credentials),
          nullif(trim(coalesce(p_title,'')),''), trim(p_note),
          case when v_prc is not null then nullif(trim(coalesce(p_diagnosis,'')),'') else null end,
          coalesce(p_meds,'[]'::jsonb), coalesce(p_attachments,'[]'::jsonb));
  return jsonb_build_object('ok', true);
end $$;

-- Doctors who want to hear about Bridgette for Providers. Readable only from the Supabase dashboard.
create table if not exists provider_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null, email text not null, prc text, specialty text,
  consent boolean not null default false,
  source text default 'share_link',
  created_at timestamptz default now()
);
alter table provider_leads enable row level security;

create or replace function submit_provider_lead(p_token text, p_name text, p_email text, p_prc text default null, p_specialty text default null, p_consent boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_consent is not true then return jsonb_build_object('error','consent'); end if;
  if coalesce(trim(p_name),'') = '' or trim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('error','invalid'); end if;
  if not exists (select 1 from share_links where token::text = p_token) then return jsonb_build_object('error','not_found'); end if;
  insert into provider_leads(name, email, prc, specialty, consent)
  values (left(trim(p_name),120), left(lower(trim(p_email)),200), left(nullif(trim(coalesce(p_prc,'')),''),40), left(nullif(trim(coalesce(p_specialty,'')),''),80), true);
  return jsonb_build_object('ok', true);
end $$;

grant execute on function open_share(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function submit_share_note(text, text, text, text, text, text, text, text, text, text, jsonb, jsonb) to anon, authenticated;
grant execute on function submit_provider_lead(text, text, text, text, text, boolean) to anon, authenticated;
