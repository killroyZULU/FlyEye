import { afterEach, describe, it, expect, vi } from 'vitest';
import { credentialOwnerHandler } from './handler';
const actor = 'd8834278-2366-45b6-bbd1-91c38aa14f11';
const session = '67acb2a2-2dbd-4657-bdfe-f9dd43391651';
const scope = { organizationId: crypto.randomUUID(), membershipId: crypto.randomUUID() };
const pendingId = crypto.randomUUID();
const request = { ...scope, action: 'review_evidence', pendingId, versionId: pendingId, slot: 0 };
const bytes = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQzlwPAAIGAUQpAeg+AAAAAElFTkSuQmCC',
  ),
  (c) => c.charCodeAt(0),
);
const meta = {
  key: 'synthetic/private.png',
  size: 69,
  mime: 'image/png',
  digest: 'b75368e414a64c223ffb18fef090a45ff203704613e11bdb922757ac5b00ee06',
  validUntil: new Date(Date.now() + 600000).toISOString(),
};
const origin = 'http://127.0.0.1:58329';
async function exercise(body: unknown, results: unknown[], mfa = true) {
  const calls: unknown[] = [];
  const token =
    'eyJhbGciOiJIUzI1NiJ9.' +
    btoa(
      JSON.stringify({
        sub: actor,
        session_id: session,
        aal: mfa ? 'aal2' : 'aal1',
        amr: (mfa ? ['password', 'totp'] : ['password']).map((method) => ({
          method,
          timestamp: 100,
        })),
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ) +
    '.stub';
  vi.stubGlobal('fetch', (input: URL | Request | string, init: RequestInit = {}) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    if (path.endsWith('/user')) return Response.json({ id: actor });
    if (path.startsWith('/storage/v1/object/')) {
      calls.push('private download');
      return new Response(bytes);
    }
    if (typeof init.body !== 'string') throw new Error('Missing body');
    const rpc: unknown = JSON.parse(init.body);
    calls.push(rpc);
    if (path.endsWith('/credential_request_guard')) return Response.json(true);
    if (path.endsWith('/credential_review')) return Response.json(results.shift());
    throw new Error('Unexpected endpoint');
  });
  const handler = credentialOwnerHandler({
    supabaseUrl: 'http://127.0.0.1:58321',
    supabaseServiceRoleKey: 'synthetic-service',
    supabasePublishableKey: 'synthetic-public',
    allowedOrigin: origin,
  });
  const response = await handler(
    new Request(origin, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify(body),
    }),
  );
  return { response, calls };
}
afterEach(() => vi.unstubAllGlobals());
describe('review read boundary', () => {
  it('rechecks the exact pair before releasing private bytes', async () => {
    const { response, calls } = await exercise(request, [meta, meta]);
    const args = {
      p_actor: actor,
      p_session: session,
      p_school: scope.organizationId,
      p_member: scope.membershipId,
      p_pending: pendingId,
      p_slot: 0,
      p_version: pendingId,
    };
    expect(calls).toMatchObject([
      { p_denial: false },
      { ...args, p_action: 'locate' },
      'private download',
      { ...args, p_action: 'serve' },
    ]);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });
  it.each([
    ['no MFA', false, [], false],
    ['initial denial', true, [null], false],
    ['revoked after lookup', true, [meta, null], true],
    ['rebound object', true, [meta, { ...meta, key: 'other' }], true],
    ['expired', true, [meta, { ...meta, validUntil: '2000-01-01T00:00:00Z' }], true],
  ] as const)('withholds bytes and metadata on %s', async (_, mfa, results, download) => {
    const { response, calls } = await exercise(request, [...results], mfa);
    expect(response.status).toBe(403);
    expect(calls.includes('private download')).toBe(download);
    expect(calls.at(-1)).toMatchObject({ p_action: 'review_evidence', p_denial: true });
    expect(response.headers.has('X-Credential-Type')).toBe(false);
    expect(response.headers.has('X-Credential-Until')).toBe(false);
    expect(await response.json()).toBeNull();
  });
  it('denies missing authority and refuses malformed private projections', async () => {
    const body = { ...scope, action: 'compare' };
    const view = { ...scope, validUntil: meta.validUntil, applicability: 'both', versions: [] };
    expect(await (await exercise(body, [view])).response.json()).toEqual(view);
    for (const result of [null, { ...view, membershipId: actor }, { ...view, key: meta.key }]) {
      const { response } = await exercise(body, [result]);
      expect(response.ok).toBe(false);
      expect(await response.json()).toBeNull();
    }
    expect((await exercise({ ...body, actor }, [])).response.status).toBe(400);
  });
});
