// @vitest-environment node
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { isatty } from 'node:tty';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readIssuerFile, readIssuerRevision } from './feat-003-staging-issuer-files.mjs';
import { generateStagingBrowserConfiguration } from './feat-003-staging-browser-package.mjs';
import { fixture, hash, tool } from './staging-package-test-data.mjs';
import { firstRunStatement, openFirstRunDatabase } from './first-run-database.mjs';
import { schoolSql, inventorySql } from './p4-first-run-plan.mjs';

vi.mock('node:child_process', () => ({ spawnSync: vi.fn() }));
vi.mock('node:fs/promises', async (original) => ({ ...(await original()), realpath: vi.fn() }));
vi.mock('node:tty', async (original) => ({ ...(await original()), isatty: vi.fn() }));
vi.mock('node:fs', async (original) => ({
  ...(await original()),
  openSync: vi.fn(() => 100),
  closeSync: vi.fn(),
}));
vi.mock('node:process', async (original) => {
  const p = (await original()).default;
  return {
    default: { stdin: { isTTY: true }, stdout: { isTTY: true }, platform: p.platform, env: p.env },
  };
});
vi.mock('./feat-003-staging-issuer-files.mjs', async (original) => ({
  ...(await original()),
  readIssuerFile: vi.fn(),
  readIssuerRevision: vi.fn(),
}));

const error = 'First-run database outcome unverified. Preserve the private journal.';
const marker = 'FLYEYE_FIRST_RUN_SCHOOL_COMMITTED';
const clean = { school: 'absent', auth: 'absent', clean: true };
const executable = path.resolve('synthetic-tool', 'psql');
const ok = (stdout) => ({ status: 0, stdout, stderr: '' });
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isatty).mockReturnValue(true);
  vi.mocked(realpath).mockResolvedValue(executable);
  vi.mocked(readIssuerFile).mockResolvedValue(tool);
});
afterEach(() => vi.unstubAllEnvs());

function setup() {
  const { input, configuration, run, rebind } = fixture();
  const selection = {
    callbackPaths: [],
    publishableKey: ['sb', 'publishable', 'synthetic'].join('_'),
  };
  const p = {
    schoolName: 'FlyEye Synthetic Staging School',
    runId: randomUUID(),
    schoolOperationId: randomUUID(),
    schoolAttemptId: randomUUID(),
    adminOperationId: randomUUID(),
    schoolSqlSha256: hash(schoolSql),
    inventorySqlSha256: hash(inventorySql),
  };
  configuration.firstRun = p;
  configuration.browser = JSON.parse(generateStagingBrowserConfiguration(selection));
  rebind();
  const systemId = '97';
  const binding = {
    projectRef: run.target.projectRef,
    systemId,
    runId: p.runId,
    packageSha256: JSON.parse(input.reviewText).packageSha256,
    schoolId: configuration.stagingGrant.organizationId,
    schoolName: p.schoolName,
    schoolOperationId: p.schoolOperationId,
    schoolAttemptId: p.schoolAttemptId,
    authId: configuration.stagingGrant.eligibleUserId,
    authOperationId: p.adminOperationId,
  };
  const query = () => openFirstRunDatabase(input, executable, selection, systemId);
  vi.mocked(readIssuerRevision).mockResolvedValue(input.checkoutRevision);
  const child = (cmd, args, opts) => {
    if (cmd === 'git') return ok(args.includes('HEAD') ? input.checkoutRevision : '');
    if (args[0] === '--version') return ok('psql (PostgreSQL) 17.7\n');
    return ok(opts.input.includes(marker) ? marker : JSON.stringify(clean));
  };
  vi.mocked(spawnSync).mockImplementation(child);
  return {
    binding,
    query,
    input,
    selection,
    child,
    read: firstRunStatement('inventory', binding),
    write: firstRunStatement('school', binding),
  };
}

it('uses only the pinned direct TLS target and the native password prompt; every query rechecks its operator gates', async () => {
  vi.stubEnv('PGPASSWORD', 'synthetic-process-state');
  vi.stubEnv('PGHOST', 'unexpected.invalid');
  vi.stubEnv('HOME', 'synthetic-home');
  const d = setup(),
    query = d.query();
  expect(JSON.parse(await query(d.read))).toEqual(clean);
  expect(await query(d.write)).toBe(marker);
  const statements = vi.mocked(spawnSync).mock.calls.filter((c) => c[2].input);
  expect(statements).toHaveLength(2);
  for (const [binary, args, opts] of statements) {
    expect(binary).toBe(executable);
    expect(args).toEqual([
      '-X',
      '-W',
      '-A',
      '-t',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-v',
      'VERBOSITY=sqlstate',
      '-d',
      'host=db.' +
        d.binding.projectRef +
        '.supabase.co port=5432 dbname=postgres user=postgres sslmode=verify-full sslrootcert=system connect_timeout=10',
    ]);
    expect(Object.keys(opts.env).every((k) => ['PATH', 'SystemRoot', 'WINDIR'].includes(k))).toBe(
      true,
    );
    expect(opts.shell).toBe(false);
    expect(opts.maxBuffer).toBe(4096);
    expect(opts.timeout).toBe(120000);
  }
  expect(statements[0][2].input).toBe(d.read);
  expect(statements[1][2].input).toBe(d.write + "\nselect '" + marker + "';\n");
  expect(readIssuerFile).toHaveBeenCalledTimes(2);
});

it.each([
  'arbitrary',
  'trailing-command',
  'other-school',
  'other-system',
  'other-operation',
  'other-name',
  'other-target',
  'extra-key',
])('rejects %s outside sealed statement before touching tools', async (kind) => {
  const d = setup();
  const variations = {
    arbitrary: 'select 1;',
    'trailing-command': d.read + '\nselect 1;',
    'other-school': firstRunStatement('school', { ...d.binding, schoolId: randomUUID() }),
    'other-system': firstRunStatement('inventory', { ...d.binding, systemId: '98' }),
    'other-operation': firstRunStatement('school', { ...d.binding, authOperationId: randomUUID() }),
    'other-name': firstRunStatement('school', { ...d.binding, schoolName: 'Other school' }),
    'other-target': firstRunStatement('inventory', { ...d.binding, projectRef: 'other' }),
    'extra-key': firstRunStatement('inventory', { ...d.binding, extra: 'private fixture' }),
  };
  await expect(d.query()(variations[kind])).rejects.toThrow(error);
  expect(spawnSync).not.toHaveBeenCalled();
  expect(readIssuerFile).not.toHaveBeenCalled();
});

it.each(['tampered-package', 'relative-tool', 'network-tool', 'invalid-witness'])(
  'rejects %s before opening a child',
  (kind) => {
    const d = setup();
    if (kind === 'tampered-package') d.input.reviewText = '{}';
    expect(() =>
      openFirstRunDatabase(
        d.input,
        kind === 'relative-tool'
          ? 'psql'
          : kind === 'network-tool'
            ? '//synthetic.invalid/share/psql'
            : executable,
        d.selection,
        kind === 'invalid-witness' ? '0' : d.binding.systemId,
      ),
    ).toThrow(error);
    expect(spawnSync).not.toHaveBeenCalled();
  },
);

it.each([
  'wrong-hash',
  'no-terminal',
  'redirected-tool',
  'different-revision',
  'dirty-tree',
  'git-head-race',
  'wrong-version',
  'changed-checkout-on-second-use',
])('refuses %s before a database command', async (kind) => {
  const d = setup(),
    query = d.query();
  if (kind === 'changed-checkout-on-second-use') {
    await query(d.read);
    vi.mocked(spawnSync).mockClear();
  }
  if (kind === 'no-terminal') vi.mocked(isatty).mockReturnValue(false);
  if (kind === 'wrong-hash')
    vi.mocked(readIssuerFile).mockResolvedValue(Buffer.from('other executable'));
  if (kind === 'redirected-tool') vi.mocked(realpath).mockResolvedValue(executable + '-other');
  if (kind === 'different-revision' || kind === 'changed-checkout-on-second-use')
    vi.mocked(readIssuerRevision).mockResolvedValue('0'.repeat(40));
  vi.mocked(spawnSync).mockImplementation((cmd, args, opts) => {
    if (kind === 'dirty-tree' && args.includes('status')) return ok('?? unrelated');
    if (kind === 'git-head-race' && args.includes('HEAD')) return ok('0'.repeat(40));
    if (kind === 'wrong-version' && args[0] === '--version') return ok('psql (PostgreSQL) 16.1');
    return d.child(cmd, args, opts);
  });
  await expect(query(d.write)).rejects.toThrow(error);
  expect(vi.mocked(spawnSync).mock.calls.filter((c) => c[2].input)).toHaveLength(0);
});

it.each([
  'unknown-commit',
  'malformed-read',
  'extra-field',
  'wrong-status',
  'over-limit',
  'error',
  'signal',
  'nonzero',
])('suppresses %s output, never replaying', async (kind) => {
  const d = setup();
  vi.mocked(spawnSync).mockImplementation((cmd, args, opts) => {
    if (!opts.input) return d.child(cmd, args, opts);
    const results = {
      'unknown-commit': ok('could be committed'),
      'malformed-read': ok('private text'),
      'extra-field': ok(JSON.stringify({ ...clean, details: 'private' })),
      'wrong-status': ok(JSON.stringify({ ...clean, auth: 'private' })),
      'over-limit': ok('x'.repeat(513)),
      error: { ...ok(''), error: Error('private') },
      signal: { ...ok(''), signal: 'SIGTERM' },
      nonzero: { status: 1, stderr: 'private' },
    };
    return results[kind];
  });
  await expect(d.query()(kind === 'unknown-commit' ? d.write : d.read)).rejects.toMatchObject({
    message: error,
  });
  expect(vi.mocked(spawnSync).mock.calls.filter((c) => c[2].input)).toHaveLength(1);
});
