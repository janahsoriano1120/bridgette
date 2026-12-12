-- Lets a doctor on the web app send a visit note to a connected patient.
-- The note arrives as "pending": the patient reads it and decides whether it goes into their care team.
-- Run once in the Supabase SQL editor. Safe to run more than once.

alter table share_notes add column if not exists provider_id uuid;
alter table share_notes add column if not exists provider_specialty text;
alter table share_notes add column if not exists provider_credentials text;
alter table share_notes add column if not exists provider_subspecialty text;
alter table share_notes add column if not exists meds jsonb default '[]'::jsonb;
alter table share_notes add column if not exists attachments jsonb default '[]'::jsonb;

-- A provider can add a PENDING note only for a patient who is actively connected to them.
drop policy if exists "provider adds note for connected patient" on share_notes;
create policy "provider adds note for connected patient" on share_notes
  for insert to authenticated
  with check (
    provider_id = auth.uid()
    and status = 'pending'
    and exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'provider')
    and exists (select 1 from provider_patients pp
                where pp.provider_id = auth.uid() and pp.patient_id = share_notes.patient_id and pp.is_active = true)
  );

-- A provider can read back the notes they sent (to see Accepted, Declined or Waiting). Not the patient's other notes.
drop policy if exists "provider reads own sent notes" on share_notes;
create policy "provider reads own sent notes" on share_notes
  for select to authenticated
  using (provider_id = auth.uid());
