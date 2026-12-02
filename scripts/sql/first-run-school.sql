-- The caller journals intent first. This block is a single atomic DB action even in autocommit.
do $school$
declare
  b constant jsonb := convert_from(decode(current_setting('fixture.binding'),'hex'),'UTF8')::jsonb;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Unsupported first-run transaction.';
  end if;
  -- A row lock cannot protect an empty table. Refuse contention, including concurrent Auth changes.
  lock table public.organizations, staging_private.first_run_school_receipts in share row exclusive mode nowait;
  lock table auth.users, auth.mfa_factors, public.organization_memberships, public.organization_member_profiles,
    public.membership_roles, public.organization_admin_bootstrap_grants, public.admin_session_factor_bindings,
    public.member_mfa_enrollment_operations, public.member_mfa_readiness, staging_private.student_fixture_receipts,
    staging_private.retained_membership_receipts, staging_private.instructor_assignment_authorizations,
    staging_private.instructor_assignment_uses in share mode nowait;
  if staging_private.first_run_inventory(b) is distinct from '{"school":"absent","auth":"absent","clean":true}'::jsonb then
    raise exception 'First-run school inventory conflict.';
  end if;

  insert into public.organizations(id,name,status)
    values ((b->>'schoolId')::uuid, b->>'schoolName', 'active');
  insert into staging_private.first_run_school_receipts (
    operation_id, attempt_id, run_id, project_ref, database_system_id, package_sha256,
    organization_id, school_name, planned_auth_id, auth_operation_id, event_name
  ) values (
    (b->>'schoolOperationId')::uuid, (b->>'schoolAttemptId')::uuid, (b->>'runId')::uuid,
    b->>'projectRef', b->>'systemId', b->>'packageSha256', (b->>'schoolId')::uuid,
    b->>'schoolName', (b->>'authId')::uuid, (b->>'authOperationId')::uuid, 'fixture.synthetic_school_established'
  );
  if staging_private.first_run_inventory(b) is distinct from '{"school":"owned","auth":"absent","clean":true}'::jsonb then
    raise exception 'First-run school receipt conflict.';
  end if;
end;
$school$;
