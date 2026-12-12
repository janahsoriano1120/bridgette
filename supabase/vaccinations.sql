-- Vaccines tracker. Run once in the Supabase SQL editor.
create table if not exists public.vaccinations (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users(id) on delete cascade,
  vaccine_name text not null,
  dose_label text,
  given_on date,
  next_due_on date,
  facility text,
  administered_by text,
  lot_number text,
  notes text,
  source text not null default 'patient',
  created_at timestamptz not null default now()
);

alter table public.vaccinations enable row level security;

drop policy if exists "Patients manage their own vaccinations" on public.vaccinations;
create policy "Patients manage their own vaccinations"
  on public.vaccinations for all
  using (patient_id = auth.uid())
  with check (patient_id = auth.uid());

create index if not exists vaccinations_patient_idx on public.vaccinations (patient_id, given_on desc);
