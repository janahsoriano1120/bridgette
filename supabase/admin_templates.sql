-- Saved invitation email templates for the admin dashboard. Run once in the Supabase SQL Editor.
create table if not exists public.email_templates (
  id          bigserial primary key,
  name        text not null,
  kind        text not null default 'patient' check (kind in ('founding_tester','patient','provider')),
  subject     text not null,
  body        text not null,
  button_text text,
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.email_templates enable row level security;
drop policy if exists "admin email_templates" on public.email_templates;
create policy "admin email_templates" on public.email_templates for all to authenticated using (is_admin()) with check (is_admin());
