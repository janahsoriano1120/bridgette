-- Saves each doctor's weekly hours and visit settings from the provider web app.
-- Run once in the Supabase SQL editor. Safe to run more than once.

create table if not exists provider_schedule (
  provider_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table provider_schedule enable row level security;

drop policy if exists "provider reads own schedule" on provider_schedule;
create policy "provider reads own schedule" on provider_schedule
  for select to authenticated using (provider_id = auth.uid());

drop policy if exists "provider saves own schedule" on provider_schedule;
create policy "provider saves own schedule" on provider_schedule
  for insert to authenticated with check (provider_id = auth.uid());

drop policy if exists "provider updates own schedule" on provider_schedule;
create policy "provider updates own schedule" on provider_schedule
  for update to authenticated using (provider_id = auth.uid()) with check (provider_id = auth.uid());
