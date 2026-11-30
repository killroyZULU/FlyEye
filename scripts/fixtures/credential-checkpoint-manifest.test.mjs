import { describe, expect, it } from 'vitest';
import { checkStorageManifests } from './credential-checkpoint-manifest.mjs';
import { proofStorageImage } from './credential-proof-storage.mjs';

const digest = 'sha256:' + 'a'.repeat(64);
const sample = 'synthetic-private-detail';
const descriptor = { platform: { os: 'linux', architecture: 'amd64' }, digest };
const good = [{ token: sample }, { manifests: [descriptor] }, { layers: [{}] }];

function fixture(responses) {
  const calls = [];
  return {
    calls,
    check: () =>
      checkStorageManifests(async (url, options) => {
        calls.push({ url: new URL(url), options });
        const value = responses[calls.length - 1];
        if (value instanceof Error) throw value;
        return value instanceof Response ? value : Response.json(value);
      }),
  };
}

describe('runner Storage manifest preflight', () => {
  it('reads only the pinned tag and its Linux amd64 child from the fixed registry', async () => {
    const { check, calls } = fixture(good);
    expect(await check()).toBe('passed');
    expect(calls.map(({ url }) => url.pathname)).toEqual([
      '/token/',
      '/v2/supabase/storage-api/manifests/' + proofStorageImage.split(':')[1],
      '/v2/supabase/storage-api/manifests/' + digest,
    ]);
    const [grant, ...manifests] = calls;
    expect(grant.url.searchParams.get('scope')).toBe('repository:supabase/storage-api:pull');
    expect(grant.options.headers).toBeUndefined();
    for (const { url, options } of calls) {
      expect(url.origin).toBe('https://public.ecr.aws');
      expect(options.redirect).toBe('error');
      expect(options.signal).toBe(grant.options.signal);
    }
    for (const { options } of manifests)
      expect(options.headers.Authorization).toBe('Bearer ' + sample);
  });

  it.each([
    [0, new Response(sample, { status: 429 }), 'anonymous registry access: HTTP 429'],
    [0, {}, 'anonymous registry access: missing token'],
    [1, new Response(sample, { status: 403 }), 'tag manifest: HTTP 403'],
    [1, new Response(sample), 'tag manifest: transport or unreadable response'],
    [1, { manifests: [] }, 'tag manifest: linux/amd64 absent'],
    [
      1,
      { manifests: [{ ...descriptor, digest: 'https://other.invalid/' + sample }] },
      'tag manifest: invalid descriptor',
    ],
    [2, new Response(sample, { status: 503 }), 'linux/amd64 manifest: HTTP 503'],
    [2, new Error(sample), 'linux/amd64 manifest: transport or unreadable response'],
    [2, { layers: [] }, 'linux/amd64 manifest: missing layers'],
  ])(
    'stops at request %i and reports only the stage and outcome',
    async (index, failure, expected) => {
      const responses = [...good];
      responses[index] = failure;
      const { check, calls } = fixture(responses);
      expect(await check()).toBe(expected);
      expect(calls).toHaveLength(index + 1);
    },
  );
});
