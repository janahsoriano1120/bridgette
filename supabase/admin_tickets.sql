-- Support tickets for the admin member profile. Run once in the Supabase SQL Editor.
create table if not exists public.support_tickets (
  id          bigserial primary key,
  email       text not null,
  subject     text not null,
  body        text,
  priority    text not null default 'normal' check (priority in ('low','normal','high')),
  status      text not null default 'open' check (status in ('open','pending','resolved')),
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists support_tickets_email_idx on public.support_tickets (lower(email), created_at desc);
alter table public.support_tickets enable row level security;
drop policy if exists "admin support_tickets" on public.support_tickets;
create policy "admin support_tickets" on public.support_tickets for all to authenticated using (is_admin()) with check (is_admin());
