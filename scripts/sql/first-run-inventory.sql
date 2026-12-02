-- One fixed, non-identifying projection from an operator-only database snapshot.
select staging_private.first_run_inventory(
  convert_from(decode(current_setting('fixture.binding'),'hex'),'UTF8')::jsonb
);
