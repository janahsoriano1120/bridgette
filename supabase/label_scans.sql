-- Label Reader scan counter. Run once in the Supabase SQL editor.
create table if not exists public.label_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_name text,
  created_at timestamptz not null default now()
);

alter table public.label_scans enable row level security;

drop policy if exists "Users read their own scans" on public.label_scans;
create policy "Users read their own scans" on public.label_scans for select using (user_id = auth.uid());

drop policy if exists "Users add their own scans" on public.label_scans;
create policy "Users add their own scans" on public.label_scans for insert with check (user_id = auth.uid());

create index if not exists label_scans_user_idx on public.label_scans (user_id, created_at desc);
