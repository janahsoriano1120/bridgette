-- Bridgette for Kids: child profiles and their immunization records. Run once in the Supabase SQL editor.
create table if not exists public.kids (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  birth_date date not null,
  created_at timestamptz not null default now()
);

create table if not exists public.kid_vaccinations (
  id uuid primary key default gen_random_uuid(),
  kid_id uuid not null references public.kids(id) on delete cascade,
  parent_id uuid not null references auth.users(id) on delete cascade,
  vaccine_name text not null,
  dose_label text,
  given_on date not null,
  created_at timestamptz not null default now()
);

alter table public.kids enable row level security;
alter table public.kid_vaccinations enable row level security;

drop policy if exists "Parents manage their kids" on public.kids;
create policy "Parents manage their kids" on public.kids for all
  using (parent_id = auth.uid()) with check (parent_id = auth.uid());

drop policy if exists "Parents manage their kids vaccinations" on public.kid_vaccinations;
create policy "Parents manage their kids vaccinations" on public.kid_vaccinations for all
  using (parent_id = auth.uid()) with check (parent_id = auth.uid());

create index if not exists kids_parent_idx on public.kids (parent_id, created_at);
create index if not exists kid_vax_kid_idx on public.kid_vaccinations (kid_id, given_on);

notify pgrst, 'reload schema';

-- Photos of the printed vaccine card (stored in the existing medical-records bucket under <user id>/kids/).
create table if not exists public.kid_proofs (
  id uuid primary key default gen_random_uuid(),
  kid_id uuid not null references public.kids(id) on delete cascade,
  parent_id uuid not null references auth.users(id) on delete cascade,
  path text not null,
  created_at timestamptz not null default now()
);
alter table public.kid_proofs enable row level security;
drop policy if exists "Parents manage their kids proofs" on public.kid_proofs;
create policy "Parents manage their kids proofs" on public.kid_proofs for all
  using (parent_id = auth.uid()) with check (parent_id = auth.uid());
notify pgrst, 'reload schema';

-- Older doses can have an approximate date (month and year, year only, or unknown).
alter table public.kid_vaccinations alter column given_on drop not null;
alter table public.kid_vaccinations add column if not exists date_precision text not null default 'day';
notify pgrst, 'reload schema';

-- Supplements and medicines for each child.
create table if not exists public.kid_meds (
  id uuid primary key default gen_random_uuid(),
  kid_id uuid not null references public.kids(id) on delete cascade,
  parent_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'medicine',
  dosage text,
  frequency text,
  reason text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.kid_meds enable row level security;
drop policy if exists "Parents manage their kids meds" on public.kid_meds;
create policy "Parents manage their kids meds" on public.kid_meds for all
  using (parent_id = auth.uid()) with check (parent_id = auth.uid());
notify pgrst, 'reload schema';

-- Vault: documents for each child (lab results, prescriptions, doctor's notes, birth records). Files live in the medical-records bucket.
create table if not exists public.kid_docs (
  id uuid primary key default gen_random_uuid(),
  kid_id uuid not null references public.kids(id) on delete cascade,
  parent_id uuid not null references auth.users(id) on delete cascade,
  path text not null,
  title text not null,
  category text not null default 'Other',
  mime text,
  created_at timestamptz not null default now()
);
alter table public.kid_docs enable row level security;
drop policy if exists "Parents manage their kids docs" on public.kid_docs;
create policy "Parents manage their kids docs" on public.kid_docs for all
  using (parent_id = auth.uid()) with check (parent_id = auth.uid());
notify pgrst, 'reload schema';

-- Track when a medicine or supplement was last taken, so the app can show what is due.
alter table public.kid_meds add column if not exists taken_on date;
alter table public.kid_meds add column if not exists taken_count int not null default 0;
notify pgrst, 'reload schema';

-- Reminder times for each medicine or supplement, and a log of every dose that was ticked off.
alter table public.kid_meds add column if not exists remind_times text[] not null default '{}';
create table if not exists public.kid_med_logs (
  id uuid primary key default gen_random_uuid(),
  kid_id uuid not null references public.kids(id) on delete cascade,
  med_id uuid references public.kid_meds(id) on delete set null,
  parent_id uuid not null references auth.users(id) on delete cascade,
  med_name text not null,
  kind text not null default 'medicine',
  taken_at timestamptz not null default now()
);
alter table public.kid_med_logs enable row level security;
drop policy if exists "Parents manage their kids med logs" on public.kid_med_logs;
create policy "Parents manage their kids med logs" on public.kid_med_logs for all
  using (parent_id = auth.uid()) with check (parent_id = auth.uid());
create index if not exists kid_med_logs_idx on public.kid_med_logs (kid_id, taken_at desc);
notify pgrst, 'reload schema';

-- Dose slots: each ticked dose is logged for a day and a time slot.
alter table public.kid_med_logs add column if not exists slot text;
alter table public.kid_med_logs add column if not exists log_date date;
notify pgrst, 'reload schema';

-- Activity log: a permanent, add-only record (users can read and add, never edit or delete)
create table if not exists activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kid_id uuid,
  kid_name text,
  category text not null,
  action text not null,
  title text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists activity_events_user_time on activity_events (user_id, created_at desc);
alter table activity_events enable row level security;
drop policy if exists "activity read own" on activity_events;
drop policy if exists "activity add own" on activity_events;
create policy "activity read own" on activity_events for select using (auth.uid() = user_id);
create policy "activity add own" on activity_events for insert with check (auth.uid() = user_id);

-- Doctor's notes (same fields as the adult Medical History)
create table if not exists kid_notes (
  id uuid primary key default gen_random_uuid(),
  kid_id uuid not null references kids(id) on delete cascade,
  parent_id uuid not null references auth.users(id) on delete cascade,
  visit_date date not null default current_date,
  doctor text,
  note text,
  created_at timestamptz not null default now()
);
alter table kid_notes alter column note drop not null;
alter table kid_notes add column if not exists complaint text;
alter table kid_notes add column if not exists diagnosis text;
alter table kid_notes add column if not exists specialty text;
alter table kid_notes add column if not exists facility text;
alter table kid_notes add column if not exists medications text;
alter table kid_notes add column if not exists next_steps text;
alter table kid_notes enable row level security;
drop policy if exists "kid_notes own" on kid_notes;
create policy "kid_notes own" on kid_notes for all using (auth.uid() = parent_id) with check (auth.uid() = parent_id);

-- Child photo
alter table kids add column if not exists photo_path text;

-- Messages about a child (pediatrician chat)
alter table messages add column if not exists kid_id uuid;
alter table messages add column if not exists kid_name text;

-- Proof (photos and files) on care team visits
create table if not exists kid_note_files (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references kid_notes(id) on delete cascade,
  kid_id uuid not null references kids(id) on delete cascade,
  parent_id uuid not null references auth.users(id) on delete cascade,
  path text not null,
  name text,
  mime text,
  created_at timestamptz not null default now()
);
alter table kid_note_files enable row level security;
drop policy if exists "kid_note_files own" on kid_note_files;
create policy "kid_note_files own" on kid_note_files for all using (auth.uid() = parent_id) with check (auth.uid() = parent_id);

-- Where a visit note came from: self (parent typed it), share_link (doctor wrote it via a share link, not on Bridgette), verified (doctor on Bridgette)
alter table kid_notes add column if not exists source text default 'self';
update kid_notes set source = 'share_link' where doctor ilike '%Angelica Santos%' and (source is null or source = 'self');
