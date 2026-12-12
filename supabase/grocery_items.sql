-- Grocery list for Label Reader. Run once in the Supabase SQL editor.
create table if not exists public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_name text not null,
  label jsonb,
  checked boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.grocery_items enable row level security;

drop policy if exists "Users manage their own grocery items" on public.grocery_items;
create policy "Users manage their own grocery items"
  on public.grocery_items for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create index if not exists grocery_items_user_idx on public.grocery_items (user_id, created_at desc);
