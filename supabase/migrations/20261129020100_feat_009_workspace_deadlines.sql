begin;

-- The workspace calls this credential-only helper on entry and again after reads or audit writes.
create or replace function public.credential_session_is_current(p_actor uuid,p_session uuid,p_factor uuid,p_privileged boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_privileged is not false and (p_factor is null or public.validate_admin_session_factor(p_actor,p_session,p_factor,true) is not true)
    then return false; end if;
  return exists (
    select from auth.sessions s
    join credential_private.session_windows w on (w.session_id,w.user_id)=(s.id,s.user_id)
    where s.id=p_session and s.user_id=p_actor
      and (s.not_after is null or s.not_after>clock_timestamp())
      and w.started_at+interval '12 hours'>clock_timestamp()
      and w.active_at+interval '45 minutes'>clock_timestamp()
      and exists (select from auth.mfa_amr_claims a where a.session_id=s.id and a.authentication_method='password')
  );
end; $$;

commit;
