-- Lets a chat message carry what a patient chose to share (labs, food logs, supplements,
-- medications, records) or a photo or file. Each attachment is a snapshot taken when the
-- patient sends it, so the doctor sees exactly what was ticked and nothing more.
alter table public.messages
  add column if not exists attachments jsonb;

-- Optional: lets a patient remove their own messages from the chat.
-- Skip this if you already have a delete policy on messages.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'messages' and cmd = 'DELETE'
  ) then
    create policy "Senders can delete their own messages"
      on public.messages for delete
      using (sender_id = auth.uid());
  end if;
end $$;
