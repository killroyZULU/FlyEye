// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fixture as packageFixture, hash } from './staging-package-test-data.mjs';
import { fixture as ledgerFixture } from './staging-account-test-data.mjs';
import { generateStagingBrowserConfiguration } from './feat-003-staging-browser-package.mjs';
import { inventorySql, schoolSql } from './p4-first-run-plan.mjs';
import { runP4FirstRun } from './p4-first-run.mjs';

function fixture() {
  const p = packageFixture();
  const { ledger } = ledgerFixture();
  const admin = ledger.slots.find((s) => s.role === 'admin');
  const selection = { publishableKey: 'sb_publishable_synthetic-test', callbackPaths: [] };
  p.configuration.browser = JSON.parse(generateStagingBrowserConfiguration(selection));
  const firstRun = {
    runId: randomUUID(),
    schoolName: 'FlyEye Synthetic Staging School',
    schoolOperationId: randomUUID(),
    schoolAttemptId: randomUUID(),
    adminOperationId: admin.operationId,
    inventorySqlSha256: hash(inventorySql),
    schoolSqlSha256: hash(schoolSql),
  };
  p.configuration.firstRun = firstRun;
  Object.assign(p.configuration.stagingGrant, {
    organizationId: ledger.schoolId,
    grantId: admin.grantId,
  });
  p.rebind();
  const bound = {
    projectRef: ledger.projectRef,
    systemId: '1234',
    runId: firstRun.runId,
    packageSha256: JSON.parse(p.input.reviewText).packageSha256,
    exclusiveRun: true,
    noSendVerified: true,
  };
  let record = {
    ledger,
    systemId: bound.systemId,
    runId: bound.runId,
    packageSha256: bound.packageSha256,
    firstRun: {
      schoolOperationId: firstRun.schoolOperationId,
      schoolAttemptId: firstRun.schoolAttemptId,
      schoolState: 'new',
    },
  };
  const view = { school: 'absent', auth: 'absent', clean: true };
  const journal = {
    check: vi.fn(),
    read: () => structuredClone(record),
    save: vi.fn((v) => {
      record = structuredClone(v);
    }),
    preserve: vi.fn(),
  };
  const schoolWrite = vi.fn(() => {
    view.school = 'owned';
  });
  const auth = {
    create: vi.fn(() => {
      view.auth = 'owned';
    }),
    verify: vi.fn(() => true),
  };
  const ports = {
    input: p.input,
    selection,
    verifyApproval: vi.fn(() => true),
    readNoSendEvidence: vi.fn(() => ({
      projectRef: bound.projectRef,
      hookPrivilegesVerified: true,
      failClosedFallbackVerified: true,
      settings: JSON.parse(
        readFileSync(new URL('../../config/feat-003-staging-auth.json', import.meta.url), 'utf8'),
      ),
    })),
    verifyNoSendOutcome: vi.fn(() => true),
    witness: vi.fn(() => ({ ...bound })),
    withLockedJournal: vi.fn((fn) => fn(journal)),
    auth,
    query: vi.fn((text) => (text.includes(schoolSql) ? schoolWrite() : JSON.stringify(view))),
  };
  return {
    p,
    bound,
    firstRun,
    record,
    view,
    journal,
    schoolWrite,
    auth,
    ports,
    run: () => runP4FirstRun(ports),
  };
}

describe('P4 first-run operator gates', () => {
  it.each(['verify', 'create', 'loadPassword', 'loadCredentials'])(
    'rejects a missing %s port before journal or database access',
    async (name) => {
      const f = fixture();
      if (name.startsWith('load')) {
        delete f.ports.auth;
        f.ports.loadCredentials = vi.fn();
        f.ports.loadPassword = vi.fn();
        delete f.ports[name];
      } else delete f.ports.auth[name];
      await expect(f.run()).rejects.toThrow();
      expect(f.ports.withLockedJournal).not.toHaveBeenCalled();
      expect(f.ports.query).not.toHaveBeenCalled();
    },
  );
  it.each(['wrong-target', 'signup', 'fallback', 'hook-grants'])(
    'denies inconsistent no-send readback: %s',
    async (mismatch) => {
      const f = fixture();
      const state = f.ports.readNoSendEvidence();
      if (mismatch === 'wrong-target') state.projectRef = 'local';
      if (mismatch === 'signup') state.settings.signupEnabled = true;
      if (mismatch === 'fallback') state.failClosedFallbackVerified = false;
      if (mismatch === 'hook-grants') state.hookPrivilegesVerified = false;
      f.ports.readNoSendEvidence.mockReturnValue(state);
      await expect(f.run()).rejects.toThrow();
      expect(f.ports.query).not.toHaveBeenCalled();
      expect(f.journal.save).not.toHaveBeenCalled();
      expect(f.auth.create).not.toHaveBeenCalled();
    },
  );
  it.each(['schoolSqlSha256', 'inventorySqlSha256'])(
    'rejects unreviewed %s before operator callbacks',
    async (field) => {
      const f = fixture();
      f.firstRun[field] = '0'.repeat(64);
      f.p.rebind();
      await expect(f.run()).rejects.toThrow('ownership unproved');
      expect(f.ports.verifyApproval).not.toHaveBeenCalled();
      expect(f.ports.withLockedJournal).not.toHaveBeenCalled();
    },
  );
  it('requires the exact approval and a no-send outcome reader before taking the lock', async () => {
    const f = fixture();
    f.ports.verifyApproval.mockReturnValue(false);
    await expect(f.run()).rejects.toThrow();
    expect(f.ports.verifyApproval).toHaveBeenCalledWith(
      f.bound.packageSha256,
      'synthetic-deployment',
    );
    expect(f.ports.withLockedJournal).not.toHaveBeenCalled();
    delete f.ports.verifyNoSendOutcome;
    await expect(f.run()).rejects.toThrow();
    expect(f.ports.withLockedJournal).not.toHaveBeenCalled();
  });
  it.each([
    ['target', (f) => (f.bound.projectRef = 'another-target')],
    ['cluster', (f) => (f.bound.systemId = '5678')],
    ['package', (f) => (f.bound.packageSha256 = '1'.repeat(64))],
    ['no-send', (f) => (f.bound.noSendVerified = false)],
    ['lock', (f) => (f.bound.exclusiveRun = false)],
    ['attempt', (f) => (f.record.firstRun.schoolAttemptId = randomUUID())],
    ['foreign slot intent', (f) => (f.record.ledger.slots[0].authIntentRecorded = true)],
    ['completed membership', (f) => (f.record.ledger.slots[2].complete = true)],
    [
      'duplicate ledger operation',
      (f) => (f.record.ledger.slots[0].operationId = f.firstRun.adminOperationId),
    ],
  ])('rejects %s mismatch before writes', async (_name, breakIt) => {
    const f = fixture();
    breakIt(f);
    await expect(f.run()).rejects.toThrow();
    expect(f.journal.preserve).toHaveBeenCalledOnce();
    expect(f.ports.query).not.toHaveBeenCalled();
    expect(f.auth.create).not.toHaveBeenCalled();
  });
  it.each([
    ['orphan school', { school: 'owned' }],
    ['foreign Auth record', { auth: 'conflict' }],
    ['foreign receipt', { clean: false }],
    ['partial inventory', { clean: null }],
  ])('preserves unexpected initial inventory: %s', async (_name, change) => {
    const f = fixture();
    Object.assign(f.view, change);
    await expect(f.run()).rejects.toThrow();
    expect(f.journal.save).not.toHaveBeenCalled();
    expect(f.schoolWrite).not.toHaveBeenCalled();
    expect(f.auth.create).not.toHaveBeenCalled();
  });
  it('stops on a missing school after recorded intent without a second write', async () => {
    const f = fixture();
    f.record.firstRun.schoolState = 'intent';
    await expect(f.run()).rejects.toThrow();
    expect(f.schoolWrite).not.toHaveBeenCalled();
    expect(f.journal.preserve).toHaveBeenCalledOnce();
  });
  it('stops before Auth on a changed boundary after durable intent', async () => {
    const f = fixture();
    f.ports.witness.mockImplementation(() => ({
      ...f.bound,
      noSendVerified: !f.journal.read().ledger.slots[2].authIntentRecorded,
    }));
    await expect(f.run()).rejects.toThrow();
    expect(f.auth.create).not.toHaveBeenCalled();
    expect(f.journal.read().firstRun.schoolState).toBe('confirmed');
    expect(f.journal.preserve).toHaveBeenCalledOnce();
  });
  it.each(['auth-readback', 'email-side-effect'])(
    'holds ambiguous Auth intent on %s',
    async (stage) => {
      const f = fixture();
      if (stage === 'auth-readback') f.auth.verify.mockReturnValue(false);
      else f.ports.verifyNoSendOutcome.mockReturnValue(false);
      await expect(f.run()).rejects.toThrow();
      expect(f.auth.create).toHaveBeenCalledOnce();
      expect(f.journal.read().ledger.slots[2]).toMatchObject({
        authId: null,
        authIntentRecorded: true,
      });
      expect(f.journal.preserve).toHaveBeenCalledOnce();
    },
  );
});
