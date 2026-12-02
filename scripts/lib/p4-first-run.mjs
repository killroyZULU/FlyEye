import { isDeepStrictEqual } from 'node:util';
import { validateStagingNoSend } from './feat-003-staging-no-send.mjs';
import { withRetainedAccountJournal } from './staging-account-journal.mjs';
import { createFirstRunAuthPort } from './first-run-auth.mjs';
import { firstRunStatement, openFirstRunDatabase } from './first-run-database.mjs';
import {
  readFirstRunPlan,
  requireFirstRun as check,
  verifyFirstRunJournal,
  witnessSchema,
} from './p4-first-run-plan.mjs';

// Only this private operator workflow writes first-run state. No application endpoint.
// The operator independently verifies the direct database target, effective no-send,
// current owner approval and exclusive lease; none can be inferred from the journal.
export async function runP4FirstRun(ports) {
  try {
    const plan = readFirstRunPlan(ports.input, ports.selection);
    // The private operator must authenticate the independent approval record and
    // independently read effective no-send state. Package strings cannot do either.
    const callbacks = [
      ports.verifyApproval,
      ports.readNoSendEvidence,
      ports.verifyNoSendOutcome,
      ports.witness,
    ];
    callbacks.push(
      ...(ports.auth
        ? [ports.auth.create, ports.auth.verify]
        : [ports.loadCredentials, ports.loadPassword]),
    );
    if (ports.query !== undefined) callbacks.push(ports.query);
    check(callbacks.every((cb) => typeof cb === 'function'));
    check(
      (await ports.verifyApproval(
        plan.packageSha256,
        JSON.parse(ports.input.reviewText).approvals.deployment,
      )) === true,
    );
    const locked = ports.withLockedJournal ?? withRetainedAccountJournal;
    return await locked(async (journal) => {
      try {
        return await underLock(ports, journal, plan);
      } catch {
        journal.preserve();
        check(false);
      }
    });
  } catch {
    check(false);
  }
}

async function underLock(ports, journal, plan) {
  journal.check();
  const bound = witnessSchema.parse(await ports.witness());
  let record = structuredClone(journal.read());
  verifyFirstRunJournal(record, plan, bound);
  const query =
    ports.query ??
    (await openFirstRunDatabase(ports.input, ports.psqlPath, ports.selection, bound.systemId));
  const admin = () => record.ledger.slots.find((slot) => slot.role === 'admin');
  const identity = Object.freeze({
    authId: plan.grant.eligibleUserId,
    authOperationId: plan.adminOperationId,
  });
  const binding = {
    projectRef: plan.projectRef,
    systemId: bound.systemId,
    runId: plan.runId,
    packageSha256: plan.packageSha256,
    schoolId: plan.grant.organizationId,
    schoolName: plan.schoolName,
    schoolOperationId: plan.schoolOperationId,
    schoolAttemptId: plan.schoolAttemptId,
    ...identity,
  };
  async function guard() {
    journal.check();
    check(isDeepStrictEqual(witnessSchema.parse(await ports.witness()), bound));
    journal.check();
    check(isDeepStrictEqual(journal.read(), record));
  }
  async function checkEffectiveNoSend() {
    await guard();
    const observed = await ports.readNoSendEvidence();
    check(
      observed?.projectRef === bound.projectRef &&
        observed.hookPrivilegesVerified === true &&
        observed.failClosedFallbackVerified === true,
    );
    validateStagingNoSend(ports.input.manifestText, JSON.stringify(observed.settings));
    await guard();
  }
  async function save(update) {
    await guard();
    const next = structuredClone(record);
    update(
      next,
      next.ledger.slots.find((slot) => slot.role === 'admin'),
    );
    verifyFirstRunJournal(next, plan, bound);
    journal.save(next);
    record = next;
    await guard();
  }
  async function inspect() {
    await guard();
    const text = await query(firstRunStatement('inventory', binding));
    check(typeof text === 'string' && Buffer.byteLength(text) <= 512);
    const view = JSON.parse(text);
    check(
      view?.clean === true &&
        ['absent', 'owned'].includes(view.school) &&
        ['absent', 'owned'].includes(view.auth),
    );
    await guard();
    return view;
  }
  async function expect(school, auth) {
    const view = await inspect();
    check(view.school === school && view.auth === auth);
  }
  await checkEffectiveNoSend();
  let view = await inspect();
  if (record.firstRun.schoolState !== 'confirmed') {
    let lost = false;
    if (record.firstRun.schoolState === 'new') {
      check(view.school === 'absent' && view.auth === 'absent');
      await save((next) => {
        next.firstRun.schoolState = 'intent';
      });
      await expect('absent', 'absent');
      await checkEffectiveNoSend();
      try {
        await query(firstRunStatement('school', binding));
      } catch {
        lost = true;
      }
    }
    // A pending intent only reads. Absence after an ambiguous write is never proof of rollback.
    await expect('owned', 'absent');
    await save((next) => {
      next.firstRun.schoolState = 'confirmed';
    });
    if (lost) return { status: 'school-reconciled' };
    view = await inspect();
  }
  check(view.school === 'owned');
  const checkBoundary = async (requested, mode) => {
    check(isDeepStrictEqual(requested, identity) && ['create', 'verify'].includes(mode));
    check(admin().authIntentRecorded && record.firstRun.schoolState === 'confirmed');
    if (mode === 'create') await checkEffectiveNoSend();
    await expect('owned', mode === 'create' ? 'absent' : 'owned');
    return true;
  };
  const auth =
    ports.auth ??
    createFirstRunAuthPort({
      input: ports.input,
      selection: ports.selection,
      loadCredentials: ports.loadCredentials,
      loadPassword: ports.loadPassword,
      checkBoundary,
    });
  let lost = false;
  if (!admin().authIntentRecorded) {
    check(view.auth === 'absent');
    await save((_next, slot) => {
      slot.plannedAuthId = identity.authId;
      slot.authIntentRecorded = true;
    });
    await checkBoundary(identity, 'create');
    try {
      await auth.create(identity);
    } catch {
      lost = true;
    }
  }
  await checkBoundary(identity, 'verify');
  check((await auth.verify(identity)) === true);
  check(
    (await ports.verifyNoSendOutcome({ ...bound, authOperationId: identity.authOperationId })) ===
      true,
  );
  await expect('owned', 'owned');
  if (!admin().authId)
    await save((_next, slot) => {
      slot.authId = identity.authId;
    });
  return { status: lost ? 'auth-reconciled' : 'confirmed' };
}
