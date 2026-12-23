begin;
set constraints organizations_single_school_deployment_key deferred;
set constraints organization_memberships_single_school_user_key deferred;
select no_plan();

create function pg_temp.id(n int) returns uuid language sql immutable as $$
select ('90090000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
insert into public.organizations(id,name) values(pg_temp.id(1),'Synthetic North'),(pg_temp.id(2),'Synthetic South');
insert into auth.users(id) select pg_temp.id(10+i) from generate_series(1,7) i;
insert into public.organization_memberships(id,organization_id,user_id)
select pg_temp.id(20+i),pg_temp.id(case when i=7 then 2 else 1 end),pg_temp.id(10+i) from generate_series(1,7) i;
insert into public.membership_roles(organization_id,membership_id,role_id)
select m.organization_id,m.id,r.id from (values(1,'student_pilot'),(2,'instructor_pilot'),(3,'admin'),
 (4,'head_of_training'),(5,'chief_flight_instructor'),(6,'student_pilot'),(7,'admin')) x(i,code)
join public.roles r on r.code=x.code join public.organization_memberships m on m.id=pg_temp.id(20+i);
insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,secret,created_at,updated_at)
select pg_temp.id(30+i),pg_temp.id(10+i),'Synthetic','totp','verified','fixture',now(),now()
from generate_series(2,7) i where i<>6;
insert into auth.sessions(id,user_id,aal,factor_id,created_at,updated_at)
select pg_temp.id(40+i),pg_temp.id(10+i),case when i in (1,6) then 'aal1'::auth.aal_level else 'aal2'::auth.aal_level end,
case when i not in (1,6) then pg_temp.id(30+i) end,now(),now() from generate_series(1,7) i;
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at)
select gen_random_uuid(),pg_temp.id(40+i),method,now(),now() from generate_series(1,7)i cross join (values('password'),('totp')) x(method)
where method='password' or i not in(1,6);

create function pg_temp.call(i int, action text, target int default null, school int default 1, value text default null,
 revision int default null, totp boolean default true) returns jsonb language sql as $$
 select public.credential_workspace(pg_temp.id(10+i),pg_temp.id(40+i),totp,pg_temp.id(school),action,
 pg_temp.id(20+target),null,value,revision,gen_random_uuid()) $$;

select ok(not has_function_privilege('authenticated','public.credential_workspace(uuid,uuid,boolean,uuid,text,uuid,uuid,text,bigint,uuid)','execute')
 and not has_function_privilege('anon','public.credential_workspace(uuid,uuid,boolean,uuid,text,uuid,uuid,text,bigint,uuid)','execute'),
 'Ordinary clients cannot supply service identity arguments');
select is(pg_temp.call(1,'my_credentials',1,1,null,null,false)->>'decision','credential_workspace','Student password metadata');
savepoint credential_window;
update credential_private.session_windows set active_at=clock_timestamp()-interval '45 minutes' where session_id=pg_temp.id(41);
select is(pg_temp.call(1,'my_credentials',1,1,null,null,false)->>'decision','not_found','Idle deadline blocks outer owner metadata');
update credential_private.session_windows set started_at=clock_timestamp()-interval '12 hours',active_at=clock_timestamp() where session_id=pg_temp.id(43);
select is(pg_temp.call(3,'personnel_credentials')->>'decision','not_found','Absolute deadline blocks school credential metadata');
select is(pg_temp.call(3,'set_credential_applicability',1,1,'both',1)->>'decision','not_found','Same deadline blocks applicability write');
delete from credential_private.session_windows where session_id=pg_temp.id(41);
select is(pg_temp.call(1,'my_credentials',1,1,null,null,false)->>'decision','not_found','Missing window cannot be created by a workspace read');
rollback to credential_window;
select is(pg_temp.call(1,'my_credentials',6)->>'decision','not_found','Deny unrelated owner');
select is(pg_temp.call(2,'my_credentials',1)->>'decision','not_found','Instructor cannot open a student owner view');
select is(pg_temp.call(2,'my_credentials',2,1,null,null,false)->>'decision','not_found','Privileged owner requires MFA');
select is(pg_temp.call(2,'my_credentials',2)->>'decision','credential_workspace','Instructor MFA metadata');
select is(pg_temp.call(1,'personnel_credentials')->>'decision','not_found','Student cannot list personnel');
select is(pg_temp.call(2,'personnel_credentials')->>'decision','not_found','Instructor cannot list personnel');
select is(pg_temp.call(3,'personnel_credentials',null,1,null,null,false)->>'decision','not_found','Staff requires verified token MFA');
select is(pg_temp.call(7,'personnel_credentials')->>'decision','not_found','Other school Admin denied');
select is(pg_temp.call(1,'my_credentials',7,2)->>'decision','not_found','Forged school and owner denied');
select is(pg_temp.call(3,'my_credentials',1)->>'decision','not_found','Admin owner path cannot impersonate another member');
select is(pg_temp.call(3,'set_credential_applicability',7,1,'both',1)->>'decision','not_found','Cross-school target denied');
select ok((select bool_and(jsonb_array_length(pg_temp.call(i,'personnel_credentials')->'members')=6)
 from (values(3),(4),(5)) x(i)), 'Admin, HoT and CFI see only six active same-school profiles');
select ok((select bool_and(pg_temp.call(i,'set_credential_applicability',1,1,'both',1)->>'decision'='not_found')
 from (values(1),(2),(4),(5),(7)) x(i)), 'Only same-school Admin can write applicability');
select is(pg_temp.call(3,'set_credential_applicability',1,1,'trainee',1)#>>'{members,0,applicability}','trainee','Admin sets trainee');
select is(pg_temp.call(3,'set_credential_applicability',1,1,'instructor',2)#>>'{members,0,applicability}','instructor','Admin sets instructor');
select is(pg_temp.call(3,'set_credential_applicability',1,1,'both',3)#>>'{members,0,applicability}','both','Admin sets dual applicability');
select is(pg_temp.call(1,'my_credentials',1)#>>'{members,0,applicability}','both','One shared owner profile');
select is(pg_temp.call(1,'personnel_credentials')->>'decision','not_found','Dual applicability grants no staff permission');
select is(pg_temp.call(3,'set_credential_applicability',1,1,'trainee',3)->>'decision','state_conflict','Stale edit rejected');
select is((select count(*)::int from public.member_administration_events where reason_code='credential_applicability_changed'),3,'Exactly three audited changes');
select is((select count(*)::int from public.organization_member_profiles where membership_id=pg_temp.id(21)),1,'One profile across changes');
select ok(not exists (select 1 from public.role_permissions rp join public.roles r on r.id=rp.role_id where r.code='instructor_pilot'
 and exists (select 1 from public.roles staff where staff.code in ('head_of_training','chief_flight_instructor')
 and not exists (select 1 from public.role_permissions p where p.role_id=staff.id and p.permission_id=rp.permission_id))),
 'Both staff bundles retain every Instructor permission');
-- Reviewer comparison. Use isolated rows for the owner, reviewer and foreign school.
savepoint comparison;
create function pg_temp.review(i int, action text default 'compare', target int default 1,
 school int default 1, version int default 61, pending int default 61, slot int default 0,
 mfa boolean default true) returns jsonb language sql as $$
 select public.credential_review(pg_temp.id(10+i),pg_temp.id(40+i),mfa,pg_temp.id(school),
   extract(epoch from now())::bigint+600,pg_temp.id(20+target),action,pg_temp.id(version),pg_temp.id(pending),slot)
$$;
select ok(not has_function_privilege('authenticated','public.credential_review(uuid,uuid,boolean,uuid,bigint,uuid,text,uuid,uuid,integer)','execute')
 and not has_function_privilege('anon','public.credential_review(uuid,uuid,boolean,uuid,bigint,uuid,text,uuid,uuid,integer)','execute')
 and has_function_privilege('service_role','public.credential_review(uuid,uuid,boolean,uuid,bigint,uuid,text,uuid,uuid,integer)','execute'),
 'Review RPC requires service identity');
select ok(public.credential_request_guard(pg_temp.id(14),'compare',false)
 and public.credential_request_guard(pg_temp.id(14),'review_evidence',false),'Guard recognizes both review actions');

insert into credential_private.versions(id,organization_id,membership_id,category,state,license_type,license_number,
 issued_on,expires_on,no_expiry,object_key,submitted_by,operation_id,evidence_sha256)
select pg_temp.id(n),pg_temp.id(school),pg_temp.id(20+owner_id),'mother_license',state,kind,'SYN-'||n,
 '2025-01-01',null,true,pg_temp.id(school)||'/'||pg_temp.id(20+owner_id)||'/'||pg_temp.id(n)||'.png',
 pg_temp.id(10+owner_id),gen_random_uuid(),'b75368e414a64c223ffb18fef090a45ff203704613e11bdb922757ac5b00ee06'
from (values (60,1,1,'approved','SPL'),(61,1,1,'pending','PPL'),(62,1,4,'pending','SPL'),
 (63,2,7,'pending','SPL'),(64,1,6,'approved','SPL')) v(n,school,owner_id,state,kind);
insert into credential_private.versions(id,organization_id,membership_id,category,state,issued_on,expires_on,
 no_expiry,object_key,submitted_by,operation_id,evidence_sha256,evidence_manifest)
values(pg_temp.id(65),pg_temp.id(1),pg_temp.id(21),'medical','pending','2025-01-01','2026-01-01',false,
 pg_temp.id(1)||'/'||pg_temp.id(21)||'/'||pg_temp.id(65)||'.jpg',pg_temp.id(11),gen_random_uuid(),
 'e07c45fd369a2991a8b97428c12cef6966a92f3c101f1ed5d7efe58cb75559cb',
 '[{"mime":"image/jpeg","size":659,"digest":"e07c45fd369a2991a8b97428c12cef6966a92f3c101f1ed5d7efe58cb75559cb"},
   {"mime":"image/png","size":69,"digest":"b75368e414a64c223ffb18fef090a45ff203704613e11bdb922757ac5b00ee06"}]');
select ok((select bool_and(coalesce(jsonb_array_length(view_data->'versions')=3
  and view_data#>>'{versions,0,id}'=pg_temp.id(65)::text and view_data#>>'{versions,0,state}'='pending'
  and view_data#>>'{versions,1,licenseType}'='SPL' and view_data#>>'{versions,2,licenseType}'='PPL'
  and view_data->>'applicability'='both' and view_data::text !~ 'digest|key|sha256|SYN-63',false))
 from (select pg_temp.review(i) view_data from (values(4),(5)) reviewers(i)) q),
 'HoT and CFI see first submission and current/pending pair without storage locators');
select is(pg_temp.review(4,'compare',6)->'versions','[]'::jsonb,'Approved-only owner has no comparison');
select is((select count(*)::int from public.member_administration_events where reason_code='credential_comparison_viewed'),3,
 'Comparison reads are audited');
select ok((select bool_and(pg_temp.review(i,cmd,target,school,n,n) is null)
 from (values(1,1,1,61),(2,1,1,61),(3,1,1,61),(4,4,1,62),(7,1,1,61),(4,7,2,63),(4,7,1,63)) denied(i,target,school,n)
 cross join (values('compare'),('locate'),('serve')) actions(cmd)),
 'Student, instructor, Admin, self, foreign school and forged school get neither metadata nor evidence');
select ok(pg_temp.review(4,'compare',mfa=>false) is null and pg_temp.review(4,'serve',mfa=>false) is null
 and pg_temp.review(4,'serve',version=>63) is null and pg_temp.review(4,'serve',version=>65) is null
 and pg_temp.review(4,'serve',slot=>1) is null and pg_temp.review(4,'approve') is null,
 'MFA, exact pair, school, slot and read-only boundary');
select is((select count(*)::int from credential_private.events),0,'Denials did not serve private evidence');
select ok(pg_temp.review(4,'locate',version=>60)->>'key' like '%/'||pg_temp.id(60)||'.png'
 and pg_temp.review(4,'serve')->>'key' like '%/'||pg_temp.id(61)||'.png'
 and pg_temp.review(5,'serve',version=>65,pending=>65,slot=>1)->>'key' like '%/'||pg_temp.id(65)||'-back.png',
 'Exact approved, pending and second image bound to the pending comparison');
select is((select count(*)::int from credential_private.events where event='evidence_served'
 and (actor_id,version_id) in ((pg_temp.id(14),pg_temp.id(61)),(pg_temp.id(15),pg_temp.id(65)))),2,
 'Only release calls write attributable evidence access');

-- Queue security and filtering use the same two schools and authenticated sessions.
create function pg_temp.queue(i int, mode text default 'pending', search_name text default '',
  kind text default 'all', applies text default 'all', cursor_id uuid default null,
  school int default 1, mfa boolean default true) returns jsonb language sql as $$
  select public.credential_review_queue(pg_temp.id(10+i),pg_temp.id(40+i),mfa,pg_temp.id(school),
    extract(epoch from now())::bigint+600,pg_temp.id(20+i),mode,search_name,kind,applies,cursor_id)
$$;
savepoint queue_checks;
select ok(not has_function_privilege('authenticated','public.credential_review_queue(uuid,uuid,boolean,uuid,bigint,uuid,text,text,text,text,uuid)','execute')
  and not has_function_privilege('anon','public.credential_review_queue(uuid,uuid,boolean,uuid,bigint,uuid,text,text,text,text,uuid)','execute')
  and has_function_privilege('service_role','public.credential_review_queue(uuid,uuid,boolean,uuid,bigint,uuid,text,text,text,text,uuid)','execute'),
  'Only service identity may execute the queue');
select ok(public.credential_request_guard(pg_temp.id(14),'review_queue',false),'Queue has a bounded guard');
update public.organization_member_profiles set display_name='Synthetic North' where membership_id=pg_temp.id(21);
update public.organization_member_profiles set display_name='Synthetic South' where membership_id=pg_temp.id(27);
select ok((select bool_and(pg_temp.queue(i) is null) from (values(1),(2),(3),(7)) denied(i))
  and pg_temp.queue(4,school=>2) is null and pg_temp.queue(4,mfa=>false) is null
  and pg_temp.queue(4,mode=>'approved') is null and pg_temp.queue(4,kind=>'other') is null
  and pg_temp.queue(4,search_name=>repeat('x',81)) is null
  and public.credential_review_queue(pg_temp.id(14),pg_temp.id(44),true,pg_temp.id(1),
    extract(epoch from now())::bigint+600,pg_temp.id(25),'pending','','all','all',null) is null,
  'Owner, instructor, Admin, foreign school, missing MFA, invalid filters and forged workspace denied');
select is(pg_temp.queue(4)->'members',jsonb_build_array(jsonb_build_object('membershipId',pg_temp.id(21),
  'displayName','Synthetic North','applicability','both','categories',jsonb_build_array('medical','mother_license'))),
  'HoT sees grouped pending categories only, excluding self, foreign school, approvals and private evidence');
select is(jsonb_array_length(pg_temp.queue(5)->'members'),2,'CFI can see both other owners');
select is((select count(*)::int from public.member_administration_events where reason_code='credential_queue_listed'),2,
  'Both successful queue reads audited');
select ok(pg_temp.queue(5,search_name=>'NORTH',kind=>'medical',applies=>'both')#>'{members,0,categories}'='["medical"]'::jsonb
  and pg_temp.queue(5,search_name=>pg_temp.id(21)::text)#>>'{members,0,membershipId}'=pg_temp.id(21)::text
  and pg_temp.queue(5,applies=>'trainee')->'members'='[]'::jsonb
  and pg_temp.queue(5,search_name=>'%')->'members'='[]'::jsonb
  and pg_temp.queue(5,search_name=>'South')->'members'='[]'::jsonb
  and pg_temp.queue(5,search_name=>pg_temp.id(27)::text)->'members'='[]'::jsonb,
  'Literal search and combined filters cannot find foreign names or IDs');
update public.organization_member_profiles set credential_applicability='trainee' where membership_id=pg_temp.id(26);
select ok(pg_temp.queue(4,'missing')#>'{members,0,categories}'='["elp","ntc"]'::jsonb
  and pg_temp.queue(4,'missing')#>'{members,1,categories}'='["medical"]'::jsonb
  and jsonb_array_length(pg_temp.queue(4,'missing')->'members')=2,
  'Missing requirements exclude pending, approved, optional, unset and trainee declarations');
update public.organization_memberships set status='suspended' where id=pg_temp.id(21);
select is(pg_temp.queue(4)->'members','[]'::jsonb,'Suspended owner disappears from queue');
insert into auth.users(id) select pg_temp.id(100+i) from generate_series(1,26) i;
insert into public.organization_memberships(id,organization_id,user_id)
select pg_temp.id(200+i),pg_temp.id(1),pg_temp.id(100+i) from generate_series(1,26) i;
update public.organization_member_profiles set credential_applicability='instructor'
 where membership_id between pg_temp.id(201) and pg_temp.id(226);
select ok(jsonb_array_length(pg_temp.queue(4,'missing',applies=>'instructor')->'members')=25
  and pg_temp.queue(4,'missing',applies=>'instructor')->>'hasMore'='true'
  and pg_temp.queue(4,'missing',applies=>'instructor')#>>'{members,24,membershipId}'=pg_temp.id(225)::text
  and pg_temp.queue(4,'missing',applies=>'instructor',cursor_id=>pg_temp.id(225))#>>'{members,0,membershipId}'=pg_temp.id(226)::text
  and pg_temp.queue(4,'missing',applies=>'instructor',cursor_id=>pg_temp.id(225))->>'hasMore'='false'
  and pg_temp.queue(4,'missing',pg_temp.id(226)::text)#>>'{members,0,membershipId}'=pg_temp.id(226)::text,
  'Filters precede bounded deterministic paging and search beyond page one');
delete from public.role_permissions where role_id=(select id from public.roles where code='head_of_training')
 and permission_id=(select id from public.permissions where code='credential.school.read');
select ok(pg_temp.queue(4,'missing') is null,'Current permission required on every page');
rollback to queue_checks;

savepoint queue_revocation;
delete from public.role_permissions where role_id=(select id from public.roles where code='head_of_training')
 and permission_id=(select id from public.permissions where code='portal.instructor.access');
select ok(pg_temp.queue(4) is null,'Revoked portal permission denies the queue');
rollback to queue_revocation;
update credential_private.versions set state='withdrawn',withdrawal_operation_id=gen_random_uuid() where id=pg_temp.id(61);
select is(pg_temp.queue(4,kind=>'mother_license')->'members','[]'::jsonb,
 'Withdrawn replacements leave the queue even when the approval remains');
rollback to queue_revocation;

create function pg_temp.expire_queue() returns trigger language plpgsql as $$
begin
 update credential_private.session_windows set active_at=now()-interval '45 minutes' where session_id=pg_temp.id(44);
 return new;
end $$;
create trigger expire_queue after insert on public.member_administration_events
 for each row execute function pg_temp.expire_queue();
select ok(pg_temp.queue(4) is null,'Session loss during audit withholds queue metadata');
select is((select count(*)::int from public.member_administration_events where reason_code='credential_queue_listed'),0,
 'Session loss rolls back the success audit');
rollback to queue_revocation;

savepoint review_change;
update credential_private.versions set state='withdrawn',withdrawal_operation_id=gen_random_uuid() where id=pg_temp.id(61);
select ok(pg_temp.review(4,'serve',version=>60) is null and pg_temp.review(4,'serve') is null,
 'Withdrawal invalidates both sides after lookup');
rollback to review_change;
delete from public.role_permissions where role_id=(select id from public.roles where code='head_of_training')
 and permission_id=(select id from public.permissions where code='credential.school.read');
select ok(pg_temp.review(4) is null and pg_temp.review(4,'serve') is null,'Revocation before release denies a new read');
rollback to review_change;
update public.organization_memberships set status='suspended' where id=pg_temp.id(24);
select ok(pg_temp.review(4) is null and pg_temp.review(4,'serve') is null,'Suspended reviewer denied');
rollback to review_change;
create function pg_temp.expire_review() returns trigger language plpgsql as $$
begin
 update credential_private.session_windows set active_at=now()-interval '45 minutes' where session_id=pg_temp.id(44);
 return new;
end $$;
create trigger expire_review after insert on credential_private.events for each row execute function pg_temp.expire_review();
select ok(pg_temp.review(4,'serve') is null,'Session loss during access audit blocks release');
select is((select count(*)::int from credential_private.events),2,'Session loss rolls back the event');
rollback to comparison;

delete from public.role_permissions where role_id=(select id from public.roles where code='student_pilot')
 and permission_id=(select id from public.permissions where code='portal.student.access');
select is(pg_temp.call(1,'my_credentials',1)->>'decision','not_found','Revoked workspace permission blocks direct owner access');
update public.organization_memberships set status='suspended' where id=pg_temp.id(24);
select is(pg_temp.call(4,'personnel_credentials')->>'decision','not_found','Suspended staff denied');
delete from auth.mfa_factors where id=pg_temp.id(35);
select is(pg_temp.call(5,'personnel_credentials')->>'decision','not_found','Removed factor blocks existing staff session');

-- A session invalidated during the audit must roll back both the update and its success event.
create function pg_temp.expire_actor() returns trigger language plpgsql as $$
begin
 if new.reason_code='credential_applicability_changed' then update auth.sessions set not_after=now()-interval '1 minute' where id=pg_temp.id(43); end if;
 return new;
end $$;
create trigger expire_during_audit after insert on public.member_administration_events for each row execute function pg_temp.expire_actor();
select is(pg_temp.call(3,'set_credential_applicability',1,1,'instructor',4)->>'decision','not_found','Authority rechecked after audit');
select is((select credential_applicability from public.organization_member_profiles where membership_id=pg_temp.id(21)),'both','Failed recheck rolls back applicability');
select is((select count(*)::int from public.member_administration_events where reason_code='credential_applicability_changed'),3,'Failed recheck rolls back success audit');
drop trigger expire_during_audit on public.member_administration_events;
create function pg_temp.expire_window() returns trigger language plpgsql as $$
begin
  update credential_private.session_windows set active_at=clock_timestamp()-interval '45 minutes'
    where session_id=pg_temp.id(43);
  return new;
end $$;
create trigger expire_window_during_audit after insert on public.member_administration_events for each row execute function pg_temp.expire_window();
select is(pg_temp.call(3,'set_credential_applicability',1,1,'instructor',4)->>'decision','not_found','Credential window rechecked after audit');
select is((select credential_applicability from public.organization_member_profiles where membership_id=pg_temp.id(21)),'both','Expired window rolls back proposed change');
select is((select count(*)::int from public.member_administration_events where reason_code='credential_applicability_changed'),3,'Expired window rolls back proposed audit');
drop trigger expire_window_during_audit on public.member_administration_events;
create function pg_temp.reject_change_audit() returns trigger language plpgsql as $$
begin
 if new.reason_code='credential_applicability_changed' then raise exception 'synthetic audit outage'; end if;
 return new;
end $$;
create trigger fail_change_audit before insert on public.member_administration_events for each row execute function pg_temp.reject_change_audit();
select throws_ok($$select pg_temp.call(3,'set_credential_applicability',1,1,'trainee',4)$$,'P5005',null,
 'Audit failure blocks an Admin change');
select is((select version::int from public.organization_member_profiles where membership_id=pg_temp.id(21)),4,'Audit failure leaves the profile revision intact');
select * from finish();
rollback;
