import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { readStagingBrowserConfiguration } from './feat-003-staging-browser-package.mjs';
import { readStagingGrantConfiguration } from './feat-003-staging-issuer.mjs';
import { feat003StagingTarget } from '../../config/feat-003-staging-target.mjs';
import { ledgerSchema, roles } from './staging-account-evidence.mjs';

const sql = (name) => readFileSync(new URL('../sql/' + name + '.sql', import.meta.url), 'utf8');
const hash = (text) => createHash('sha256').update(text).digest('hex');
export const inventorySql = sql('first-run-inventory');
export const schoolSql = sql('first-run-school');
const grantSql = sql('feat-003-staging-grant');
const id = z.uuidv4();
const name = z.literal('FlyEye Synthetic Staging School');
const planSchema = z.strictObject({
  schoolName: name,
  runId: id,
  schoolOperationId: id,
  schoolAttemptId: id,
  adminOperationId: id,
  schoolSqlSha256: z.literal(hash(schoolSql)),
  inventorySqlSha256: z.literal(hash(inventorySql)),
});

export function requireFirstRun(condition) {
  if (!condition) throw new Error('First-run ownership unproved. Preserve the private journal.');
}

export function readFirstRunPlan(input, selection) {
  const config = readStagingGrantConfiguration(input, grantSql);
  const browser = readStagingBrowserConfiguration(JSON.stringify(config.browser), selection);
  requireFirstRun(browser.redirectUrls.length === 0);
  return {
    ...planSchema.parse(config.firstRun),
    grant: config.stagingGrant,
    projectRef: feat003StagingTarget.projectRef,
    packageSha256: JSON.parse(input.reviewText).packageSha256,
  };
}

export const witnessSchema = z.strictObject({
  projectRef: z.literal(feat003StagingTarget.projectRef),
  packageSha256: z.hash('sha256'),
  systemId: z.string().regex(/^[1-9][0-9]{0,19}$/),
  runId: id,
  exclusiveRun: z.literal(true),
  noSendVerified: z.literal(true),
});

export function verifyFirstRunJournal(record, plan, boundary) {
  const ledger = ledgerSchema.parse(record.ledger);
  const state = z
    .strictObject({
      schoolState: z.enum(['new', 'intent', 'confirmed']),
      schoolOperationId: id,
      schoolAttemptId: id,
    })
    .parse(record.firstRun);
  requireFirstRun(
    boundary.projectRef === ledger.projectRef &&
      boundary.packageSha256 === plan.packageSha256 &&
      record.systemId === boundary.systemId &&
      record.packageSha256 === boundary.packageSha256 &&
      record.runId === boundary.runId &&
      record.runId === plan.runId &&
      ledger.schoolId === plan.grant.organizationId &&
      record.pendingMembership == null &&
      state.schoolOperationId === plan.schoolOperationId &&
      state.schoolAttemptId === plan.schoolAttemptId,
  );
  const admin = ledger.slots.find((s) => s.role === 'admin');
  requireFirstRun(
    admin && admin.grantId === plan.grant.grantId && admin.operationId === plan.adminOperationId,
  );
  requireFirstRun(roles.every((role) => ledger.slots.some((slot) => slot.role === role)));
  for (const slot of ledger.slots) {
    requireFirstRun(
      slot.email === slot.role + '@school.invalid' &&
        slot.databaseAttempt === 'none' &&
        slot.databaseAttemptId === null &&
        slot.membershipId === null &&
        slot.profileId === null &&
        slot.factorId === null &&
        !slot.complete &&
        slot.assignmentKeyHash === undefined,
    );
    if (slot.role !== 'admin')
      requireFirstRun(
        !slot.grantId && !slot.authIntentRecorded && !slot.plannedAuthId && !slot.authId,
      );
  }
  const identifiers = [
    plan.runId,
    plan.schoolOperationId,
    plan.schoolAttemptId,
    ...ledger.slots.map((slot) => slot.operationId),
    plan.grant.organizationId,
    plan.grant.eligibleUserId,
    plan.grant.grantId,
    plan.grant.sourceInstanceId,
    plan.grant.issuanceCorrelationId,
  ];
  requireFirstRun(new Set(identifiers).size === identifiers.length);
  requireFirstRun(
    admin.plannedAuthId === (admin.authIntentRecorded ? plan.grant.eligibleUserId : null) &&
      (admin.authId === null ||
        (admin.authIntentRecorded && admin.authId === admin.plannedAuthId)) &&
      (!admin.authIntentRecorded || state.schoolState === 'confirmed'),
  );
}
