begin;

-- Service identity comes from verified Auth. Reacquire the same locks and authority
-- for the file lookup and again after the private Storage round trip.
create function public.credential_review(
  p_actor uuid, p_session uuid, p_mfa boolean, p_school uuid, p_token_exp bigint,
  p_member uuid, p_action text, p_version uuid, p_pending uuid, p_slot integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  deadline timestamptz;
  factor uuid;
  applicability text;
  result jsonb;
  entry credential_private.versions%rowtype;
  base text;
begin
  if p_mfa is not true or p_action is null or p_action not in ('compare','locate','serve')
    or p_token_exp is null or p_token_exp not between 1 and 253402300799 then return null; end if;
  select least(w.started_at + interval '12 hours', w.active_at + interval '45 minutes',
               to_timestamp(p_token_exp), s.not_after), s.factor_id
    into deadline, factor
    from credential_private.session_windows w join auth.sessions s
      on (s.id,s.user_id)=(w.session_id,w.user_id)
    where w.session_id=p_session and w.user_id=p_actor for share of w;
  if not found or clock_timestamp()>=deadline then return null; end if;

  perform 1 from public.organizations o
    join public.organization_memberships m on m.organization_id=o.id
    join public.membership_roles mr on (mr.organization_id,mr.membership_id)=(o.id,m.id)
    join public.roles r on r.id=mr.role_id
    join public.role_permissions rp on rp.role_id=r.id
    join public.permissions perm on perm.id=rp.permission_id
    join public.permissions portal on portal.code=r.workspace_permission_code
    join public.role_permissions portal_grant on (portal_grant.role_id,portal_grant.permission_id)=(r.id,portal.id)
    where o.id=p_school and o.status='active' and m.status='active' and m.user_id=p_actor
      and m.id<>p_member and r.is_active and r.code in ('head_of_training','chief_flight_instructor')
      and perm.code='credential.school.read'
    for share of o,m,mr,r,rp,perm,portal,portal_grant;
  if not found then return null; end if;

  -- Owner transitions take the profile lock before touching versions.
  select f.credential_applicability into applicability
    from public.organization_memberships m join public.organization_member_profiles f
      on (f.organization_id,f.membership_id)=(m.organization_id,m.id)
    where m.organization_id=p_school and m.id=p_member and m.status='active' and m.user_id<>p_actor
    for share of m,f;
  if not found or clock_timestamp()>=deadline
    or public.credential_session_is_current(p_actor,p_session,factor,true) is not true then return null; end if;

  if p_action='compare' then
    perform public.write_member_administration_event(p_school,p_actor,p_member,'member_profile.viewed',
      'success','credential_comparison_viewed',gen_random_uuid());
    select jsonb_build_object('organizationId',p_school,'membershipId',p_member,'applicability',applicability,
      'versions',coalesce(jsonb_agg(jsonb_build_object(
        'id',v.id,'category',v.category,'state',v.state,'issueDate',v.issued_on,'expiryDate',v.expires_on,
        'noExpiry',v.no_expiry,'licenseType',v.license_type,'licenseNumber',v.license_number,'elpLevel',v.elp_level,
        'evidenceTypes',coalesce((select jsonb_agg(part->>'mime' order by ord)
          from jsonb_array_elements(v.evidence_manifest) with ordinality parts(part,ord)), '["image/png"]'::jsonb)
      ) order by v.category,v.state),'[]'::jsonb))
      into result from credential_private.versions v
      where v.organization_id=p_school and v.membership_id=p_member and v.state in ('pending','approved')
        and exists (select from credential_private.versions pending
          where (pending.organization_id,pending.membership_id,pending.category)=(p_school,p_member,v.category)
            and pending.state='pending');
  else
    select v.* into entry from credential_private.versions v
      join credential_private.versions pending
        on (pending.organization_id,pending.membership_id,pending.category)=(v.organization_id,v.membership_id,v.category)
      where v.organization_id=p_school and v.membership_id=p_member and v.id=p_version
        and v.state in ('pending','approved') and pending.id=p_pending and pending.state='pending'
      for share of v,pending;
    if not found or p_slot is null or p_slot<0
      or p_slot>=coalesce(jsonb_array_length(entry.evidence_manifest),1) then return null; end if;
    base := p_school::text||'/'||p_member::text||'/'||entry.id::text;
    if entry.evidence_manifest is null then
      if entry.object_key<>base||'.png' then return null; end if;
      result := jsonb_build_object('key',entry.object_key,'digest',entry.evidence_sha256,'mime','image/png','size',69);
    else
      result := (entry.evidence_manifest->p_slot) || jsonb_build_object(
        'key',credential_private.evidence_key(base,entry.evidence_manifest,p_slot));
    end if;
    if p_action='serve' then
      insert into credential_private.events(organization_id,version_id,actor_id,event)
        values(p_school,p_version,p_actor,'evidence_served');
    end if;
  end if;
  if public.credential_session_is_current(p_actor,p_session,factor,true) is not true
    or clock_timestamp()>=deadline then raise exception using errcode='P9009'; end if;
  return result || jsonb_build_object('validUntil',deadline);
exception when sqlstate 'P9009' then return null;
end; $$;
revoke all on function public.credential_review(uuid,uuid,boolean,uuid,bigint,uuid,text,uuid,uuid,integer)
  from public,anon,authenticated;
grant execute on function public.credential_review(uuid,uuid,boolean,uuid,bigint,uuid,text,uuid,uuid,integer)
  to service_role;

create or replace function public.credential_request_guard(p_actor uuid,p_action text,p_denial boolean) returns boolean
language plpgsql security definer set search_path='' as $limiter$
declare used integer; cap integer;
begin
  cap := case p_action when 'compare' then 60 when 'review_evidence' then 30 when 'declare_elp' then 12 when 'declare_ntc' then 12 when 'withdraw' then 12 when 'withdraw_outcome' then 30 when 'replace' then 12 when 'submit' then 12 when 'evidence' then 30 when 'status' then 60 when 'reconcile' then 30 end;
  if cap is null or p_actor is null or p_denial is null then return false; end if;
  if p_denial then
    insert into credential_private.security_events(actor_id,action,outcome) values(p_actor,p_action,'denied');
    return true;
  end if;
  insert into credential_private.request_limits as l(actor_id,action,since,hits) values(p_actor,p_action,clock_timestamp(),1)
  on conflict(actor_id,action) do update set
    hits=case when clock_timestamp()>=l.since+interval '1 minute' then 1 else least(cap+2,l.hits+1) end,
    since=case when clock_timestamp()>=l.since+interval '1 minute' then clock_timestamp() else l.since end
  returning hits into used;
  if used=cap+1 then insert into credential_private.security_events(actor_id,action,outcome) values(p_actor,p_action,'rate_limited'); end if;
  return used<=cap;
end; $limiter$;

commit;
