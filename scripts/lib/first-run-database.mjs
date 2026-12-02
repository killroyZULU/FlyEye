import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { isatty } from 'node:tty';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  isLocalIssuerPath,
  readIssuerFile,
  readIssuerRevision,
} from './feat-003-staging-issuer-files.mjs';
import { prepareStagingGrant, stagingGrantCommand } from './feat-003-staging-issuer.mjs';
import { inventorySql, readFirstRunPlan, schoolSql } from './p4-first-run-plan.mjs';

const checkout = fileURLToPath(new URL('../../', import.meta.url));
const grantSql = readFileSync(
  new URL('../sql/feat-003-staging-grant.sql', import.meta.url),
  'utf8',
);
const readPrefix =
  "begin isolation level repeatable read read only;\nset local statement_timeout='10s';\n";
const writePrefix = "begin;\nset local statement_timeout='15s';\nset local lock_timeout='5s';\n";
const commitMarker = 'FLYEYE_FIRST_RUN_SCHOOL_COMMITTED';
const status = z.enum(['absent', 'owned', 'conflict']);
const view = z.strictObject({ school: status, auth: status, clean: z.boolean() });
const stop = () => {
  throw new Error('First-run database outcome unverified. Preserve the private journal.');
};

export function firstRunStatement(mode, binding) {
  if (mode !== 'inventory' && mode !== 'school') stop();
  const hex = Buffer.from(JSON.stringify(binding), 'utf8').toString('hex');
  const set = "set local fixture.binding = '" + hex + "';\n";
  return (
    (mode === 'inventory' ? readPrefix + set + inventorySql : writePrefix + set + schoolSql) +
    '\n;\ncommit;'
  );
}

function trustedTerminal() {
  if (!(process.stdin.isTTY && process.stdout.isTTY)) return false;
  // psql -W must have its own controlling terminal. SQL is supplied on stdin.
  const fd = openSync(process.platform === 'win32' ? 'CONIN$' : '/dev/tty', 'r');
  try {
    return isatty(fd);
  } finally {
    closeSync(fd);
  }
}

function run(tool, args, sql) {
  const env = Object.fromEntries(
    ['PATH', 'SystemRoot', 'WINDIR'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]),
  );
  const result = spawnSync(tool, args, {
    cwd: checkout,
    env,
    input: sql,
    encoding: 'utf8',
    timeout: sql ? 120000 : 10000,
    maxBuffer: 4096,
    windowsHide: true,
    shell: false,
  });
  if (result.status !== 0 || result.error || result.signal || typeof result.stdout !== 'string')
    stop();
  return result.stdout;
}

async function verifyOperator(input, tool, toolSha256) {
  if (
    !trustedTerminal() ||
    !isLocalIssuerPath(tool) ||
    path.resolve(tool) !== (await realpath(tool)) ||
    (await readIssuerRevision(checkout)) !== input.checkoutRevision
  )
    stop();
  const bytes = await readIssuerFile(tool, 64 * 1024 * 1024);
  if (createHash('sha256').update(bytes).digest('hex') !== toolSha256) stop();
  if (
    run('git', [
      '--no-optional-locks',
      '-c',
      'core.fsmonitor=false',
      'status',
      '--porcelain=v1',
      '--untracked-files=all',
    ]) !== '' ||
    run('git', ['rev-parse', 'HEAD']).trim() !== input.checkoutRevision
  )
    stop();
  if (!/^psql \(PostgreSQL\) 17\.\d+[^\r\n]*\r?\n?$/.test(run(tool, ['--version']))) stop();
}

// Keep credentials off the command line/environment. The caller verifies the live owner
// approval, no-send evidence and lock; these records only bind reviewed bytes and targets.
export function openFirstRunDatabase(input, psqlPath, selection, systemId) {
  try {
    const plan = readFirstRunPlan(input, selection);
    if (
      !isLocalIssuerPath(psqlPath) ||
      !/^[1-9][0-9]{0,19}$/.test(systemId) ||
      typeof systemId !== 'string'
    )
      stop();
    const issuer = prepareStagingGrant(input, grantSql);
    const args = stagingGrantCommand(issuer).args;
    const binding = {
      projectRef: plan.projectRef,
      systemId,
      runId: plan.runId,
      packageSha256: plan.packageSha256,
      schoolId: plan.grant.organizationId,
      schoolName: plan.schoolName,
      schoolOperationId: plan.schoolOperationId,
      schoolAttemptId: plan.schoolAttemptId,
      authId: plan.grant.eligibleUserId,
      authOperationId: plan.adminOperationId,
    };
    const read = firstRunStatement('inventory', binding);
    const write = firstRunStatement('school', binding);
    const revision = { checkoutRevision: input.checkoutRevision };
    return async (text) => {
      try {
        if (text !== read && text !== write) stop();
        await verifyOperator(revision, psqlPath, issuer.toolSha256);
        if (text === write) {
          if (
            run(psqlPath, args, write + "\nselect '" + commitMarker + "';\n").trim() !==
            commitMarker
          )
            stop();
          return commitMarker;
        }
        const raw = run(psqlPath, args, read).trim();
        if (Buffer.byteLength(raw) > 512) stop();
        return JSON.stringify(view.parse(JSON.parse(raw)));
      } catch {
        stop();
      }
    };
  } catch {
    stop();
  }
}
