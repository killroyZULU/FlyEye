// @vitest-environment node
import { createHmac } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { bootstrapTraceCapture } from './bootstrap-trace.mjs';
import { fixtureDiagnostic } from './fixture-diagnostics.mjs';
import { reportBootstrapFailure } from './onboarding-bootstrap-diagnostics.mjs';
import { observeOnboardingLogin } from './onboarding-login-diagnostics.mjs';
import { runtimeDiagnosticLines } from './runtime-diagnostics.mjs';

const api = 'http://127.0.0.1:54321';
const endpoint = api + '/functions/v1/auth-bootstrap';
const key = 'a'.repeat(64);
const privateValue = 'synthetic-private-marker';
const tag = createHmac('sha256', key).update(privateValue).digest('hex');
const boot = { code: 'BOOT_ERROR', message: privateValue };
const dns = { message: 'name resolution failed' };

async function report({
  events = [],
  payload = {},
  server = 'kong/2.8.1',
  url = endpoint,
  method = 'POST',
  status = 500,
  duplicate,
  frameTag = tag,
  readFails = false,
} = {}) {
  const lines = [];
  const emit = (...args) => lines.push(fixtureDiagnostic('FEAT-003', ...args));
  const page = new EventEmitter();
  const capture = bootstrapTraceCapture(key, api);
  const observer = observeOnboardingLogin(page, emit, api, capture);
  const request = {
    method: () => method,
    url: () => url,
    headers: () => ({ authorization: privateValue }),
  };
  const body = vi.fn(async () => {
    if (readFails) throw new Error(privateValue);
    return Buffer.from(JSON.stringify(payload));
  });
  const response = {
    status: () => status,
    request: () => request,
    body,
    headers: () => ({ server }),
  };
  observer.begin();
  page.emit('request', request);
  if (duplicate === 'request') page.emit('request', { ...request });
  page.emit('response', response);
  if (duplicate === 'response') page.emit('response', response);
  for (const event of events)
    capture.capture(`FLYEYE_BOOTSTRAP_TRACE_V1 ${frameTag} ${event}\n`, 'stderr');
  const snapshot = observer.finish();
  observer.dispose();
  capture.dispose();
  await reportBootstrapFailure({
    ...snapshot,
    report: emit,
    ci: 'true',
    githubActions: 'true',
    collect: () => [
      { stage: 'worker-log', details: ['worker-boot-error'] },
      { stage: 'gateway-log', details: ['proxy-name-resolution'] },
    ],
  });
  expect(body.mock.calls.length).toBeLessThanOrEqual(1);
  expect(page.eventNames()).toEqual([]);
  expect(runtimeDiagnosticLines('test-feat-003-runtime.mjs', lines.join('\n'))).toEqual(lines);
  for (const secret of [privateValue, tag, key, 'FLYEYE_BOOTSTRAP_TRACE_V1', '2.8.1'])
    expect(lines.join('\n')).not.toContain(secret);
  return lines.filter((line) => line.includes('stage=bootstrap-500-source'));
}

describe('source evidence for the exact bootstrap 500', () => {
  it.each([
    [
      'matching returned status',
      { events: ['entry', 'returned-500'], readFails: true },
      'handler-returned-500',
    ],
    ['matching exception', { events: ['entry', 'threw'] }, 'handler-threw'],
    ['worker boot response hint only', { payload: boot }, 'unknown'],
    ['gateway DNS response hint only', { payload: dns }, 'unknown'],
    ['partial entry and boot hint', { events: ['entry'], payload: boot }, 'unknown'],
    ['terminal only and DNS hint', { events: ['returned-500'], payload: dns }, 'unknown'],
    [
      'exception and application error envelope',
      { events: ['entry', 'threw'], payload: { error: { code: 'auth.audit_unavailable' } } },
      'unknown',
    ],
    [
      'application and provider envelope together',
      {
        events: ['entry', 'returned-500'],
        payload: { ...boot, error: { code: 'auth.audit_unavailable' } },
      },
      'unknown',
    ],
    ['unreadable response and only time-window hints', { readFails: true }, 'unknown'],
    [
      'wrong request tag',
      { frameTag: 'b'.repeat(64), events: ['entry', 'returned-500'] },
      'unknown',
    ],
    ['only handler entry', { events: ['entry'] }, 'unknown'],
    ['only terminal status', { events: ['returned-500'] }, 'unknown'],
    ['different returned status', { events: ['entry', 'returned-503'] }, 'unknown'],
    ['generic runtime error', { payload: { ...boot, code: 'WORKER_ERROR' } }, 'unknown'],
    [
      'diffuse gateway hint',
      { payload: { message: 'An invalid response was received from the upstream server' } },
      'unknown',
    ],
    ['no gateway provenance', { payload: dns, server: privateValue }, 'unknown'],
    ['mixed provider envelope', { payload: { ...boot, ...dns } }, 'unknown'],
    [
      'contradictory trace and exact response',
      { payload: boot, events: ['entry', 'returned-500'] },
      'unknown',
    ],
    ['second request', { duplicate: 'request', payload: dns }, 'unknown'],
    ['second response', { duplicate: 'response', events: ['entry', 'returned-500'] }, 'unknown'],
    ['query-bearing URL', { url: endpoint + '?' + privateValue, payload: boot }, 'unknown'],
  ])('%s', async (_description, input, expected) => {
    expect(await report(input)).toEqual([
      fixtureDiagnostic('FEAT-003', 'bootstrap-500-source', 'response', expected),
    ]);
  });
  it.each([
    { status: 503 },
    { status: 200 },
    { method: 'GET' },
    { url: 'https://elsewhere.invalid/functions/v1/auth-bootstrap' },
  ])('leaves other requests and statuses outside attribution', async (input) => {
    expect(await report(input)).toEqual([]);
  });
  it('rejects private and unrelated details at the publication boundary', () => {
    for (const value of [tag, privateValue, 'upstream-reset', 'bootstrap-trace-handler-500'])
      expect(() =>
        fixtureDiagnostic('FEAT-003', 'bootstrap-500-source', 'response', value),
      ).toThrow();
  });
});
