// @vitest-environment node
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { feat003StagingTarget as target } from '../../config/feat-003-staging-target.mjs';
import { generateStagingBrowserConfiguration } from './feat-003-staging-browser-package.mjs';
import { createFirstRunAuthPort } from './first-run-auth.mjs';
import { fixture, hash } from './staging-package-test-data.mjs';
import { inventorySql, schoolSql } from './p4-first-run-plan.mjs';

const failure = 'First-run Auth outcome unverified. Preserve the private journal.';
const email = 'admin@school.invalid';
const url = target.apiOrigin + '/auth/v1/admin/users';
const key = ['sb', 'secret', 'synthetic'].join('_');
const secret = 'synthetic-test-password-for-one-user';
afterEach(() => vi.restoreAllMocks());

function setup() {
  const { input, configuration, rebind } = fixture();
  const selection = {
    publishableKey: ['sb', 'publishable', 'fixture'].join('_'),
    callbackPaths: [],
  };
  const owner = {
    authId: configuration.stagingGrant.eligibleUserId,
    authOperationId: randomUUID(),
  };
  configuration.firstRun = {
    schoolName: 'FlyEye Synthetic Staging School',
    runId: randomUUID(),
    schoolOperationId: randomUUID(),
    schoolAttemptId: randomUUID(),
    adminOperationId: owner.authOperationId,
    schoolSqlSha256: hash(schoolSql),
    inventorySqlSha256: hash(inventorySql),
  };
  configuration.browser = JSON.parse(generateStagingBrowserConfiguration(selection));
  rebind();
  const loadPassword = vi.fn(() => secret);
  const creds = { apiOrigin: target.apiOrigin, projectRef: target.projectRef, serviceRoleKey: key };
  const loadCredentials = vi.fn(() => creds);
  const checkBoundary = vi.fn(() => true);
  const callbacks = { input, selection, checkBoundary, loadCredentials, loadPassword };
  const port = createFirstRunAuthPort(callbacks);
  const user = {
    id: owner.authId,
    email,
    role: 'authenticated',
    aud: 'authenticated',
    email_confirmed_at: '2020-01-01T00:00:00Z',
    is_anonymous: false,
    app_metadata: { flyeye_fixture_create_operation: owner.authOperationId },
    factors: [],
  };
  const sends = [];
  const transport = vi.spyOn(https, 'request').mockImplementation((endpoint, opts, receive) => {
    const req = new EventEmitter();
    req.end = (body) => {
      sends.push({ endpoint, opts, body });
      const data = endpoint.endsWith('/factors') ? [] : user;
      const response = Readable.from([Buffer.from(JSON.stringify(data))]);
      receive(Object.assign(response, { statusCode: 200, complete: true }));
    };
    return req;
  });
  return {
    owner,
    port,
    user,
    loadPassword,
    loadCredentials,
    checkBoundary,
    creds,
    callbacks,
    transport,
    sends,
  };
}

it('uses only the sealed id, fixed address, server operation marker and preconfirmation, once even under concurrency', async () => {
  const d = setup();
  const calls = await Promise.allSettled([d.port.create(d.owner), d.port.create(d.owner)]);
  expect(calls.map((c) => c.status)).toEqual(['fulfilled', 'rejected']);
  expect(d.sends).toHaveLength(1);
  const { endpoint, opts, body } = d.sends[0];
  expect(endpoint).toBe(url);
  expect(opts).toEqual({
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    agent: false,
    rejectUnauthorized: true,
    signal: expect.any(AbortSignal),
  });
  expect(JSON.parse(body)).toEqual({
    id: d.owner.authId,
    email,
    password: secret,
    email_confirm: true,
    app_metadata: { flyeye_fixture_create_operation: d.owner.authOperationId },
  });
  expect(d.checkBoundary.mock.calls).toEqual([
    [d.owner, 'create'],
    [d.owner, 'create'],
  ]);
  expect(await d.port.verify(d.owner)).toBe(true);
  expect(d.sends[1].endpoint).toBe(url + '/' + d.owner.authId);
  expect(d.sends[1].body).toBeUndefined();
  expect(d.sends[1].opts.method).toBe('GET');
  expect(d.loadPassword).toHaveBeenCalledTimes(1);
});

it.each(['wrong-id', 'wrong-operation', 'unverified-lock', 'corrupt-package'])(
  'rejects %s before credentials or dispatch',
  async (kind) => {
    const d = setup();
    if (kind === 'corrupt-package') {
      d.callbacks.input.packageText = '{}';
      expect(() => createFirstRunAuthPort(d.callbacks)).toThrow();
    } else {
      const owner = { ...d.owner };
      if (kind === 'wrong-id') owner.authId = randomUUID();
      if (kind === 'wrong-operation') owner.authOperationId = randomUUID();
      if (kind === 'unverified-lock') d.checkBoundary.mockReturnValue(undefined);
      await expect(d.port.create(owner)).rejects.toThrow(failure);
    }
    expect(d.loadCredentials).not.toHaveBeenCalled();
    expect(d.loadPassword).not.toHaveBeenCalled();
    expect(d.transport).not.toHaveBeenCalled();
  },
);

it.each([
  'witness-lost',
  'wrong-project',
  'wrong-origin',
  'public-key',
  'malformed-key',
  'password-error',
])('rejects %s without dispatch or credential disclosure', async (kind) => {
  const d = setup();
  if (kind === 'witness-lost') d.checkBoundary.mockReturnValueOnce(true).mockReturnValue(false);
  if (kind === 'wrong-project') d.creds.projectRef = 'unknown';
  if (kind === 'wrong-origin') d.creds.apiOrigin = 'https://wrong.invalid';
  if (kind === 'public-key') d.creds.serviceRoleKey = d.callbacks.selection.publishableKey;
  if (kind === 'malformed-key') d.creds.serviceRoleKey = 'first.private.invalid';
  if (kind === 'password-error')
    d.loadPassword.mockImplementation(() => {
      throw new Error(secret);
    });
  await expect(d.port.create(d.owner)).rejects.toMatchObject({ message: failure });
  expect(d.transport).not.toHaveBeenCalled();
});

it.each([
  'wrong-id',
  'wrong-email',
  'missing-role',
  'privileged-role',
  'missing-audience',
  'wrong-audience',
  'super-admin',
  'wrong-marker',
  'editable-marker',
  'unconfirmed',
  'future',
  'anonymous',
  'deleted',
  'banned',
  'unknown-factor',
  'existing-factor',
])('rejects incomplete or ineligible exact readback: %s', async (kind) => {
  const d = setup();
  const changes = {
    'wrong-id': { id: randomUUID() },
    'wrong-email': { email: 'other@school.invalid' },
    'missing-role': { role: undefined },
    'privileged-role': { role: 'service_role' },
    'missing-audience': { aud: undefined },
    'wrong-audience': { aud: 'another-app' },
    'super-admin': { is_super_admin: true },
    'wrong-marker': { app_metadata: { flyeye_fixture_create_operation: randomUUID() } },
    'editable-marker': { app_metadata: {}, user_metadata: d.user.app_metadata },
    unconfirmed: { email_confirmed_at: null },
    future: { email_confirmed_at: '2999-01-01T00:00:00Z' },
    anonymous: { is_anonymous: true },
    deleted: { deleted_at: '2020-01-01T00:00:00Z' },
    banned: { banned_until: '2999-01-01T00:00:00Z' },
    'unknown-factor': { factors: null },
    'existing-factor': { factors: [{ id: randomUUID() }] },
  };
  Object.assign(d.user, changes[kind]);
  await expect(d.port.verify(d.owner)).rejects.toThrow(failure);
  expect(d.transport).toHaveBeenCalledTimes(1);
  expect(d.loadPassword).not.toHaveBeenCalled();
});

it('checks the exact subject factor inventory when the user response omits factors', async () => {
  const d = setup();
  delete d.user.factors;
  expect(await d.port.verify(d.owner)).toBe(true);
  expect(d.sends.map((s) => s.endpoint)).toEqual([
    url + '/' + d.owner.authId,
    url + '/' + d.owner.authId + '/factors',
  ]);
});

it.each([
  'not-found',
  'redirect',
  'upstream-error',
  'bad-json',
  'incomplete',
  'over-size',
  'interrupted',
])('withholds raw %s responses, without redirect, redispatch or granting success', async (kind) => {
  const d = setup();
  d.transport.mockImplementationOnce((_url, _opts, receive) => {
    const req = new EventEmitter();
    req.end = () => {
      if (kind === 'interrupted') return req.emit('error', new Error(secret));
      const bytes = kind === 'over-size' ? Buffer.alloc(262145) : Buffer.from(secret);
      receive(
        Object.assign(Readable.from([bytes]), {
          complete: kind !== 'incomplete',
          headers: { location: 'https://other.invalid' },
          statusCode: { 'not-found': 404, redirect: 307, 'upstream-error': 500 }[kind] ?? 200,
        }),
      );
    };
    return req;
  });
  await expect(d.port.verify(d.owner)).rejects.toMatchObject({ message: failure });
  expect(d.transport).toHaveBeenCalledTimes(1);
  expect(d.loadPassword).not.toHaveBeenCalled();
});

it('does not reissue a POST after transport lost its acknowledgement', async () => {
  const d = setup();
  d.transport.mockImplementationOnce(() => {
    const req = new EventEmitter();
    req.end = () => req.emit('error', new Error(secret));
    return req;
  });
  await expect(d.port.create(d.owner)).rejects.toThrow(failure);
  await expect(d.port.create(d.owner)).rejects.toThrow(failure);
  expect(d.transport).toHaveBeenCalledTimes(1);
  expect(await d.port.verify(d.owner)).toBe(true);
});

it.each(['checkBoundary', 'loadCredentials', 'loadPassword'])(
  'requires callable %s before any operator callback',
  (key) => {
    const d = setup();
    expect(() => createFirstRunAuthPort({ ...d.callbacks, [key]: undefined })).toThrow(failure);
    expect(d.loadCredentials).not.toHaveBeenCalled();
    expect(d.loadPassword).not.toHaveBeenCalled();
    expect(d.checkBoundary).not.toHaveBeenCalled();
    expect(d.transport).not.toHaveBeenCalled();
  },
);
