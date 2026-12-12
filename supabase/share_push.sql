-- Push notification when a provider leaves a note through a share link.
-- Run once in the Supabase SQL editor. Safe to run more than once.

create extension if not exists pg_net with schema extensions;

create table if not exists push_tokens (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text,
  updated_at timestamptz default now()
);
alter table push_tokens enable row level security;
drop policy if exists "own tokens" on push_tokens;
create policy "own tokens" on push_tokens for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function notify_share_note() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare msgs jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'to', t.token,
    'sound', 'default',
    'title', new.provider_name || ' sent you a note',
    'body', 'Review it and decide if it goes in your Care Team.',
    'data', jsonb_build_object('type', 'share_note', 'note_id', new.id)
  )), '[]'::jsonb) into msgs
  from push_tokens t where t.user_id = new.patient_id;

  if jsonb_array_length(msgs) > 0 then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
      body := msgs
    );
  end if;
  return new;
exception when others then
  return new; -- never block the doctor's note because a push failed
end $$;

drop trigger if exists share_note_push on share_notes;
create trigger share_note_push after insert on share_notes
for each row execute function notify_share_note();
