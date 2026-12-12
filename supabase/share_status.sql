-- Lets the doctor page check, every few seconds, whether the link is still open.
-- When the patient revokes (or it expires), the doctor page clears itself right away.
-- Returns only active true/false. No patient data. Safe to run more than once.

create or replace function check_share(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l record;
begin
  select * into l from share_links where token::text = p_token limit 1;
  if not found then return jsonb_build_object('active', false, 'reason', 'not_found'); end if;
  if l.is_active is distinct from true then return jsonb_build_object('active', false, 'reason', 'revoked'); end if;
  if l.expires_at is not null and l.expires_at < now() then return jsonb_build_object('active', false, 'reason', 'expired'); end if;
  return jsonb_build_object('active', true);
end $$;

grant execute on function check_share(text) to anon, authenticated;
