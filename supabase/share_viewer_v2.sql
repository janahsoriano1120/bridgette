-- Share link viewer, round 2. Run after share_viewer.sql. Safe to run more than once.
-- PRC number is required for licensed professions. Physicians with a PRC number get "MD" after their name.

alter table share_notes add column if not exists provider_specialty text;
alter table share_link_views add column if not exists viewer_specialty text;

drop function if exists open_share(text, text, text, text);
drop function if exists open_share(text, text, text, text, text);
drop function if exists submit_share_note(text, text, text, text, text, text, text);
drop function if exists submit_share_note(text, text, text, text, text, text, text, text);

create or replace function share_clean_name(p_name text, p_profession text, p_prc text)
returns text language sql immutable as $$
  select case
    when lower(trim(p_profession)) = 'physician' and nullif(trim(coalesce(p_prc,'')),'') is not null and trim(p_name) !~* '(,|\s)md\.?$'
      then trim(p_name) || ', MD'
    else trim(p_name) end
$$;

create or replace function open_share(p_token text, p_name text, p_profession text, p_prc text default null, p_specialty text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l record; prof jsonb; out jsonb; v_name text; v_prc text;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_profession),'') = '' then
    return jsonb_build_object('error','identity');
  end if;
  v_prc := nullif(trim(coalesce(p_prc,'')),'');
  if v_prc is null and trim(p_profession) in ('Physician','Nurse','Pharmacist','Nutritionist-Dietitian','Physical therapist','Psychologist') then
    return jsonb_build_object('error','prc');
  end if;
  v_name := share_clean_name(p_name, p_profession, v_prc);

  select * into l from share_links where token::text = p_token limit 1;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if l.is_active is distinct from true then return jsonb_build_object('error','revoked'); end if;
  if l.expires_at is not null and l.expires_at < now() then return jsonb_build_object('error','expired'); end if;

  insert into share_link_views(link_id, patient_id, viewer_name, viewer_profession, viewer_prc, viewer_specialty)
  values (l.id, l.patient_id, v_name, trim(p_profession), v_prc, nullif(trim(coalesce(p_specialty,'')),''));

  select to_jsonb(p) into prof from profiles p where p.id = l.patient_id;
  out := jsonb_build_object(
    'viewer', jsonb_build_object('name', v_name),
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

create or replace function submit_share_note(p_token text, p_name text, p_profession text, p_prc text, p_title text, p_note text, p_diagnosis text default null, p_specialty text default null)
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
  v_name := share_clean_name(p_name, p_profession, v_prc);
  select * into l from share_links where token::text = p_token limit 1;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if l.is_active is distinct from true then return jsonb_build_object('error','revoked'); end if;
  if l.expires_at is not null and l.expires_at < now() then return jsonb_build_object('error','expired'); end if;
  insert into share_notes(link_id, patient_id, provider_name, provider_profession, provider_prc, provider_specialty, title, note, diagnosis)
  values (l.id, l.patient_id, v_name, trim(p_profession), v_prc, nullif(trim(coalesce(p_specialty,'')),''), nullif(trim(coalesce(p_title,'')),''), trim(p_note),
          case when v_prc is not null then nullif(trim(coalesce(p_diagnosis,'')),'') else null end);
  return jsonb_build_object('ok', true);
end $$;

grant execute on function open_share(text, text, text, text, text) to anon, authenticated;
grant execute on function submit_share_note(text, text, text, text, text, text, text, text) to anon, authenticated;
