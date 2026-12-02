// Disposable proof only. The caller supplies a fresh in-memory PostgreSQL instance.
// All Auth HTTP is intercepted in this process; no provider or email transport is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { mock } from 'node:test';
import { fixture as packageFixture, hash } from './staging-package-test-data.mjs';
import { fixture as accountFixture } from './staging-account-test-data.mjs';
import { generateStagingBrowserConfiguration } from './feat-003-staging-browser-package.mjs';
import { runP4FirstRun } from './p4-first-run.mjs';
import { inventorySql, schoolSql } from './p4-first-run-plan.mjs';

const selection = { publishableKey: 'sb_publishable_disposable', callbackPaths: [] };
const counts = `select (select count(*) from public.organizations)::int schools,
  (select count(*) from staging_private.first_run_school_receipts)::int receipts,
  (select count(*) from auth.users)::int users,
  (select count(*) from public.organization_memberships)::int memberships,
  (select count(*) from public.organization_admin_bootstrap_grants)::int grants,
  (select count(*) from auth.mfa_factors)::int factors`;
function setup(systemId) {
  const { input, configuration, rebind, run } = packageFixture();
  const { ledger } = accountFixture();
  const admin = ledger.slots.find((slot) => slot.role === 'admin');
  Object.assign(configuration.stagingGrant, {
    organizationId: ledger.schoolId,
    grantId: admin.grantId,
  });
  configuration.browser = JSON.parse(generateStagingBrowserConfiguration(selection));
  const { eligibleUserId: authId } = configuration.stagingGrant;
  const runId = randomUUID(),
    schoolOperationId = randomUUID(),
    schoolAttemptId = randomUUID();
  configuration.firstRun = {
    schoolName: 'FlyEye Synthetic Staging School',
    runId,
    schoolOperationId,
    schoolAttemptId,
    adminOperationId: admin.operationId,
    inventorySqlSha256: hash(inventorySql),
    schoolSqlSha256: hash(schoolSql),
  };
  rebind();
  const packageSha256 = JSON.parse(input.reviewText).packageSha256;
  const record = {
    runId,
    systemId,
    packageSha256,
    ledger,
    firstRun: { schoolOperationId, schoolAttemptId, schoolState: 'new' },
  };
  const witness = () => ({
    projectRef: ledger.projectRef,
    runId,
    systemId,
    packageSha256,
    exclusiveRun: true,
    noSendVerified: true,
  });
  return { input, record, authId, operationId: admin.operationId, witness, target: run.target };
}

async function withProofJournal(record, body) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flyeye-p4-first-run-'));
  const directory = path.join(home, '.flyeye-staging-retained-accounts');
  fs.mkdirSync(directory, { mode: 0o700 });
  const file = path.join(directory, 'journal.json');
  fs.writeFileSync(file, JSON.stringify(record), { flag: 'wx', mode: 0o600 });
  const account = os.userInfo();
  const lookup = mock.method(os, 'userInfo', () => ({ ...account, homedir: home }));
  try {
    await body(() => JSON.parse(fs.readFileSync(file, 'utf8')));
  } finally {
    lookup.mock.restore();
    // Only an empty lock in this newly allocated test home can be cleaned up.
    const lock = path.join(directory, 'inventory.lock');
    if (fs.existsSync(lock)) fs.rmdirSync(lock);
    fs.unlinkSync(file);
    fs.rmdirSync(directory);
    fs.rmdirSync(home);
    assert(!fs.existsSync(home));
  }
}

function interceptAuth(db, state, data) {
  return mock.method(https, 'request', (url, options, respond) => {
    const users = data.target.apiOrigin + '/auth/v1/admin/users';
    if (
      !(url === users && options.method === 'POST') &&
      !(url === users + '/' + data.authId && options.method === 'GET')
    )
      state.otherRequests++;
    const req = new EventEmitter();
    req.end = async (body) => {
      try {
        const base = data.target.apiOrigin + '/auth/v1/admin/users';
        if (options.method === 'POST') {
          assert.equal(url, base);
          const payload = JSON.parse(body);
          assert.equal(payload.id, data.authId);
          assert.equal(payload.email, 'admin@school.invalid');
          assert.equal(payload.email_confirm, true);
          assert.deepEqual(payload.app_metadata, {
            flyeye_fixture_create_operation: data.operationId,
          });
          state.posts++;
          await db.query(
            "insert into auth.users(id,email,email_confirmed_at,is_anonymous,raw_app_meta_data,role,aud) values ($1,$2,clock_timestamp(),false,$3::jsonb,'authenticated','authenticated')",
            [payload.id, payload.email, JSON.stringify(payload.app_metadata)],
          );
          if (state.drift) {
            await db.query("update auth.users set role='service_role' where id=$1", [payload.id]);
          }
          throw new Error('Synthetic acknowledgement loss');
        }
        assert.equal(options.method, 'GET');
        assert.equal(url, base + '/' + data.authId);
        state.gets++;
        const result = await db.query(
          'select id,email,email_confirmed_at,is_anonymous,role,aud,is_super_admin,raw_app_meta_data app_metadata from auth.users where id=$1',
          [data.authId],
        );
        assert.equal(result.rows.length, 1);
        if (result.rows[0].is_super_admin === null) delete result.rows[0].is_super_admin;
        const reply = Readable.from([
          Buffer.from(JSON.stringify({ ...result.rows[0], factors: [] })),
        ]);
        reply.statusCode = state.notFound ? 404 : 200;
        reply.complete = true;
        respond(reply);
      } catch (err) {
        req.emit('error', err);
      }
    };
    return req;
  });
}

// Run each kind in a separate new memory database with the receipt migration applied.
export async function checkDisposableFirstRun(db, kind) {
  assert.equal(process.platform, 'linux');
  assert.equal(db.dataDir, 'memory://');
  const scalar = async (q) => (await db.query(q)).rows[0];
  const zero = { schools: 0, receipts: 0, users: 0, memberships: 0, grants: 0, factors: 0 };
  assert.deepEqual(await scalar(counts), zero);
  const { id } = await scalar('select system_identifier::text id from pg_control_system()');
  const data = setup(id);
  const state = {
    posts: 0,
    gets: 0,
    otherRequests: 0,
    schoolWrites: 0,
    notFound: kind === 'lost-auth-read',
    drift: kind === 'role-drift',
  };
  if (kind === 'unowned-school') {
    await db.query('insert into public.organizations(id,name) values ($1,$2)', [
      data.record.ledger.schoolId,
      'FlyEye Synthetic Staging School',
    ]);
  }
  if (kind === 'foreign-auth') {
    await db.query("insert into auth.users(id,email) values ($1,'unowned@school.invalid')", [
      randomUUID(),
    ]);
  }
  if (kind === 'receipt-failure') {
    await db.exec(
      'create function pg_temp.suppress_receipt() returns trigger language plpgsql as $$begin return null; end$$; create trigger inject_failure before insert on staging_private.first_run_school_receipts for each row execute function pg_temp.suppress_receipt()',
    );
  }
  const transport = interceptAuth(db, state, data);
  try {
    await withProofJournal(data.record, async (read) => {
      const options = {
        input: data.input,
        selection,
        witness: data.witness,
        verifyApproval: (digest, ref) =>
          digest === data.witness().packageSha256 && ref === 'synthetic-deployment',
        // The settings and provider fallback evidence are synthetic. SQL grants and
        // rejection are read from this disposable instance's actual migrated hook.
        readNoSendEvidence: async () => ({
          projectRef: data.target.projectRef,
          settings: JSON.parse(
            fs.readFileSync(
              new URL('../../config/feat-003-staging-auth.json', import.meta.url),
              'utf8',
            ),
          ),
          hookPrivilegesVerified: (
            await scalar(
              "select has_function_privilege('supabase_auth_admin', 'staging_private.reject_email(jsonb)', 'execute') and not has_function_privilege('authenticated', 'staging_private.reject_email(jsonb)', 'execute') and (staging_private.reject_email('{}'::jsonb)->'error'->>'http_code') = '403' as ok",
            )
          ).ok,
          failClosedFallbackVerified: state.otherRequests === 0,
        }),
        // The intercepted Auth transport accepts only preconfirmed create and readback.
        verifyNoSendOutcome: (bound) =>
          bound.authOperationId === data.operationId &&
          state.posts === 1 &&
          state.otherRequests === 0,
        loadCredentials: () => ({
          projectRef: data.target.projectRef,
          apiOrigin: data.target.apiOrigin,
          serviceRoleKey: ['sb', 'secret', 'synthetic'].join('_'),
        }),
        loadPassword: () => randomUUID(),
        query: async (sql) => {
          const writing = sql.includes(schoolSql);
          if (writing) state.schoolWrites++;
          let results;
          try {
            results = await db.exec(sql);
          } catch (error) {
            await db.exec('rollback');
            throw error;
          }
          if (writing) throw new Error('Synthetic acknowledgement loss');
          const row = results.flatMap((r) => r.rows)[0];
          return JSON.stringify(Object.values(row)[0]);
        },
      };
      const run = () => runP4FirstRun(options);
      if (kind === 'unowned-school' || kind === 'foreign-auth') {
        assert.equal((await run()).decision, 'stop');
        assert.equal(read().firstRun.schoolState, 'new');
        assert.equal(state.schoolWrites, 0);
        assert.equal(state.posts, 0);
        assert.deepEqual(await scalar(counts), {
          ...zero,
          schools: Number(kind === 'unowned-school'),
          users: Number(kind === 'foreign-auth'),
        });
        return;
      }
      if (kind === 'receipt-failure') {
        assert.equal((await run()).decision, 'stop');
        assert.deepEqual(await scalar(counts), zero);
        assert.equal(read().firstRun.schoolState, 'intent');
        assert.equal((await run()).decision, 'stop');
        assert.equal(state.schoolWrites, 1);
        assert.equal(state.posts, 0);
        return;
      }
      assert.deepEqual(await run(), { status: 'school-reconciled' });
      assert.equal(read().firstRun.schoolState, 'confirmed');
      assert.deepEqual(await scalar(counts), { ...zero, schools: 1, receipts: 1 });
      const next = await run();
      if (kind === 'lost-auth-read' || kind === 'role-drift') {
        assert.equal(next.decision, 'stop');
        assert.equal(read().ledger.slots.find((s) => s.role === 'admin').authId, null);
        assert.equal((await run()).decision, 'stop');
        if (kind === 'role-drift') {
          assert.equal(state.gets, 0); // The independent SQL inventory denied the elevated Auth identity.
        }
      } else {
        assert.deepEqual(next, { status: 'auth-reconciled' });
        assert.equal(read().ledger.slots.find((s) => s.role === 'admin').authId, data.authId);
        assert.deepEqual(await run(), { status: 'confirmed' });
        assert.equal(state.gets, 2);
        await checkReceiptSecurity(db);
      }
      assert.deepEqual(await scalar(counts), { ...zero, schools: 1, receipts: 1, users: 1 });
      assert.equal(state.posts, 1);
      assert.equal(state.schoolWrites, 1);
      assert.equal(state.otherRequests, 0);
    });
  } finally {
    transport.mock.restore();
  }
}

async function checkReceiptSecurity(db) {
  const receipt = 'staging_private.first_run_school_receipts';
  for (const role of ['anon', 'authenticated', 'service_role', 'supabase_auth_admin']) {
    const result = await db.query(
      "select has_table_privilege($1,$2,'select,insert,update,delete,truncate') or has_function_privilege($1,'staging_private.first_run_inventory(jsonb)','execute') as accessible",
      [role, receipt],
    );
    assert.equal(result.rows[0].accessible, false);
  }
  // Check actual mutations as the owner, which bypasses ordinary table privileges.
  for (const command of [
    'update ' + receipt + ' set school_name=school_name',
    'delete from ' + receipt,
    'truncate ' + receipt,
  ]) {
    await assert.rejects(db.exec(command), (error) => error.code === 'P0001');
  }
  assert.equal((await db.query('select count(*)::int n from ' + receipt)).rows[0].n, 1);
}
