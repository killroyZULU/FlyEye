begin;

-- Operator-private machine provenance for the single synthetic school in this deployment.
create table staging_private.first_run_school_receipts (
  operation_id uuid primary key,
  attempt_id uuid not null unique,
  run_id uuid not null unique,
  project_ref text not null check (project_ref = 'ubzihnhmskkdinydlzlb'),
  database_system_id text not null check (database_system_id ~ '^[1-9][0-9]{0,19}$'),
  package_sha256 text not null check (package_sha256 ~ '^[0-9a-f]{64}$'),
  organization_id uuid not null unique references public.organizations(id),
  school_name text not null check (school_name = 'FlyEye Synthetic Staging School'),
  planned_auth_id uuid not null,
  auth_operation_id uuid not null,
  event_name text not null check (event_name = 'fixture.synthetic_school_established'),
  occurred_at timestamptz not null default transaction_timestamp()
);

alter table staging_private.first_run_school_receipts enable row level security;
revoke all on table staging_private.first_run_school_receipts
  from public, anon, authenticated, service_role, supabase_auth_admin;
create trigger immutable_first_run_school_receipt before update or delete or truncate
  on staging_private.first_run_school_receipts for each statement
  execute function staging_private.reject_student_receipt_change();

-- Shared by independent readback and the locked pre-insert check. Never return foreign row data.
create function staging_private.first_run_inventory(b jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = pg_catalog set row_security = off
as $inventory$
declare
  school_state text;
  auth_state text;
  ids constant text[] := array[b->>'schoolId', b->>'runId', b->>'schoolOperationId',
    b->>'schoolAttemptId', b->>'authId', b->>'authOperationId'];
  uuid_v4 constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
begin
  if b->>'projectRef' is distinct from 'ubzihnhmskkdinydlzlb'
    or b->>'systemId' is distinct from (select system_identifier::text from pg_control_system())
    or b->>'schoolName' is distinct from 'FlyEye Synthetic Staging School'
    or (b->>'packageSha256' ~ '^[0-9a-f]{64}$') is not true
    or (select count(distinct v) from unnest(ids) v where v ~ uuid_v4) <> 6
    or (select count(*) from pg_constraint where convalidated and (
      (conrelid = 'public.organizations'::regclass and contype = 'c'
        and conname = 'organizations_single_school_deployment_slot_check')
      or (conrelid = 'public.organizations'::regclass and contype = 'u'
        and conname = 'organizations_single_school_deployment_key')
      or (conrelid = 'public.organization_memberships'::regclass and contype = 'u'
        and conname = 'organization_memberships_single_school_user_key'))) <> 3
    then return jsonb_build_object('school','conflict','auth','conflict','clean',false); end if;

  select case
    when not exists (select from public.organizations)
      and not exists (select from staging_private.first_run_school_receipts) then 'absent'
    when (select count(*) from public.organizations) = 1
      and (select count(*) from staging_private.first_run_school_receipts) = 1
      and exists (select from public.organizations s
        join staging_private.first_run_school_receipts r on r.organization_id = s.id
        where s.id = (b->>'schoolId')::uuid and s.name = b->>'schoolName'
          and s.status = 'active' and s.deployment_slot = 1
          and r.school_name = s.name and r.project_ref = b->>'projectRef'
          and r.run_id = (b->>'runId')::uuid and r.package_sha256 = b->>'packageSha256'
          and r.database_system_id = b->>'systemId' and r.operation_id = (b->>'schoolOperationId')::uuid
          and r.attempt_id = (b->>'schoolAttemptId')::uuid and r.planned_auth_id = (b->>'authId')::uuid
          and r.auth_operation_id = (b->>'authOperationId')::uuid) then 'owned'
    else 'conflict' end into school_state;

  select case
    when not exists (select from auth.users) then 'absent'
    when (select count(*) from auth.users) = 1 and exists (select from auth.users u
      where u.id = (b->>'authId')::uuid and u.email = 'admin@school.invalid'
        and u.role = 'authenticated' and u.aud = 'authenticated' and u.is_super_admin is not true
        and u.raw_app_meta_data->>'flyeye_fixture_create_operation' = b->>'authOperationId'
        and u.email_confirmed_at <= statement_timestamp() and u.deleted_at is null and u.is_anonymous is false
        and (u.banned_until is null or u.banned_until <= statement_timestamp())) then 'owned'
    else 'conflict' end into auth_state;

  return jsonb_build_object('school',school_state,'auth',auth_state,'clean',
    school_state <> 'conflict' and auth_state <> 'conflict'
    and (auth_state = 'absent' or school_state = 'owned')
    and not exists (select from auth.mfa_factors)
    and not exists (select from public.organization_memberships)
    and not exists (select from public.organization_member_profiles)
    and not exists (select from public.membership_roles)
    and not exists (select from public.organization_admin_bootstrap_grants)
    and not exists (select from public.admin_session_factor_bindings)
    and not exists (select from public.member_mfa_enrollment_operations)
    and not exists (select from public.member_mfa_readiness)
    and not exists (select from staging_private.student_fixture_receipts)
    and not exists (select from staging_private.retained_membership_receipts)
    and not exists (select from staging_private.instructor_assignment_authorizations)
    and not exists (select from staging_private.instructor_assignment_uses));
end;
$inventory$;
revoke all on function staging_private.first_run_inventory(jsonb)
  from public, anon, authenticated, service_role, supabase_auth_admin;

commit;
