begin;

-- Only the protected handler supplies the verified actor, session and token lifetime.
-- p_member binds this request to the reviewer's active workspace, never a target.
create function public.credential_review_queue(
  p_actor uuid, p_session uuid, p_mfa boolean, p_school uuid, p_token_exp bigint,
  p_member uuid, p_mode text, p_search text, p_category text, p_applicability text, p_after uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  deadline timestamptz;
  factor uuid;
  result jsonb;
begin
  if p_mfa is not true or p_token_exp is null or p_token_exp not between 1 and 253402300799
    or p_mode is null or p_mode not in ('pending','missing')
    or p_search is null or length(p_search)>80 or p_search ~ '[[:cntrl:]]'
    or p_category is null or p_category not in ('all','mother_license','medical','ntc','elp','fi','gi')
    or p_applicability is null or p_applicability not in ('all','trainee','instructor','both')
    then return null; end if;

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
      and m.id=p_member and r.is_active and r.code in ('head_of_training','chief_flight_instructor')
      and perm.code='credential.school.read'
    for share of o,m,mr,r,rp,perm,portal,portal_grant;
  if not found or public.credential_session_is_current(p_actor,p_session,factor,true) is not true
    then return null; end if;

  perform public.write_member_administration_event(p_school,p_actor,null,'member_directory.listed',
    'success','credential_queue_listed',gen_random_uuid());

  -- Apply scope and filters before keyset pagination. Literal search treats % and _ as text.
  -- Pending survives applicability changes. Missing excludes optional, undeclared and unset items.
  with page as (
    select m.id, f.display_name, f.credential_applicability, matches.categories
    from public.organization_memberships m
    join public.organization_member_profiles f
      on (f.organization_id,f.membership_id)=(m.organization_id,m.id)
    cross join lateral (
      select array_agg(c.kind order by c.kind) categories
      from (values ('mother_license'),('medical'),('ntc'),('elp'),('fi'),('gi')) c(kind)
      where (p_category='all' or c.kind=p_category)
        and case when p_mode='pending' then exists (
          select from credential_private.versions v
          where (v.organization_id,v.membership_id,v.category)=(m.organization_id,m.id,c.kind)
            and v.state='pending')
        else f.credential_applicability is not null and (
          c.kind in ('mother_license','medical') or
          (c.kind in ('ntc','elp') and f.credential_applicability in ('instructor','both')))
          and not exists (select from credential_private.versions v
            where (v.organization_id,v.membership_id,v.category)=(m.organization_id,m.id,c.kind)
              and v.state in ('pending','approved'))
        end
    ) matches
    where m.organization_id=p_school and m.status='active' and m.user_id<>p_actor
      and (p_after is null or m.id>p_after)
      and (p_applicability='all' or f.credential_applicability=p_applicability)
      and (strpos(lower(coalesce(f.display_name,'')),lower(btrim(p_search)))>0
        or m.id::text=lower(btrim(p_search)))
      and matches.categories is not null
    order by m.id limit 26
  ), shown as (select * from page order by id limit 25)
  select jsonb_build_object('organizationId',p_school,'membershipId',p_member,'mode',p_mode,
    'validUntil',deadline,'hasMore',(select count(*)>25 from page),
    'members',coalesce(jsonb_agg(jsonb_build_object('membershipId',id,'displayName',display_name,
      'applicability',credential_applicability,'categories',categories) order by id),'[]'::jsonb))
    into result from shown;
  if public.credential_session_is_current(p_actor,p_session,factor,true) is not true
    or clock_timestamp()>=deadline then raise exception using errcode='P9009'; end if;
  return result;
exception when sqlstate 'P9009' then return null;
end; $$;

revoke all on function public.credential_review_queue(uuid,uuid,boolean,uuid,bigint,uuid,text,text,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.credential_review_queue(uuid,uuid,boolean,uuid,bigint,uuid,text,text,text,text,uuid)
  to service_role;

create or replace function public.credential_request_guard(p_actor uuid,p_action text,p_denial boolean) returns boolean
language plpgsql security definer set search_path='' as $limiter$
declare used integer; cap integer;
begin
  cap := case p_action when 'review_queue' then 60 when 'compare' then 60 when 'review_evidence' then 30 when 'declare_elp' then 12 when 'declare_ntc' then 12 when 'withdraw' then 12 when 'withdraw_outcome' then 30 when 'replace' then 12 when 'submit' then 12 when 'evidence' then 30 when 'status' then 60 when 'reconcile' then 30 end;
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
