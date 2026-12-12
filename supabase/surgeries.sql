-- Past surgery history. Run once in the Supabase SQL editor.
create table if not exists public.surgeries (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users(id) on delete cascade,
  procedure text not null,
  surgery_year int not null,
  surgery_month int,
  hospital text,
  surgeon text,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.surgeries enable row level security;

drop policy if exists "Patients manage their own surgeries" on public.surgeries;
create policy "Patients manage their own surgeries"
  on public.surgeries for all
  using (patient_id = auth.uid())
  with check (patient_id = auth.uid());

create index if not exists surgeries_patient_idx on public.surgeries (patient_id, surgery_year desc);
