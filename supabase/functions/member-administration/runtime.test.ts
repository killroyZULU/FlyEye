// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { createMemberAdministrationDependencies } from './runtime';

it('binds the owner workspace to the verified session through the server RPC', async () => {
  const environment: Record<string, string> = {
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_ANON_KEY: 'public-fixture-key',
    SUPABASE_SERVICE_ROLE_KEY: `header.${btoa(JSON.stringify({ role: 'service_role' }))}.signature`,
    ALLOWED_ORIGIN: 'http://127.0.0.1:5173',
    FLYEYE_RUNTIME_PROFILE: 'local-synthetic-v1',
    FEAT005_LIMITER_POLICY_VERSION: 'member-administration-subject-scope-v1',
    FEAT005_DATA_CLASSIFICATION: 'synthetic-only',
    FEAT005_LIMITER_HMAC_SECRET: 'local-fixture-limiter-'.repeat(2),
  };
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: 'ok' }));
  const deps = await createMemberAdministrationDependencies((name) => environment[name], transport);
  const actor = {
    actorUserId: crypto.randomUUID(),
    actorSubjectId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    assuranceLevel: 'aal2' as const,
    authenticationMethods: ['password', 'totp'],
    passwordAuthenticatedAt: 1,
    totpAuthenticatedAt: 2,
  };
  const organizationId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  const correlationId = crypto.randomUUID();
  const result = await deps.credentialWorkspace(
    { action: 'my_credentials', organizationId, membershipId },
    actor,
    correlationId,
  );
  expect(result).toEqual({ status: 'ok' });
  expect(transport).toHaveBeenCalledTimes(1);
  const [url, init] = transport.mock.calls[0]!;
  const request = new Request(url, init);
  expect(request.url).toBe('http://127.0.0.1:54321/rest/v1/rpc/credential_workspace');
  expect(request.method).toBe('POST');
  expect(request.headers.get('apikey')).toBe(environment.SUPABASE_SERVICE_ROLE_KEY);
  expect(await request.json()).toEqual({
    p_actor: actor.actorUserId,
    p_session: actor.sessionId,
    p_totp: true,
    p_school: organizationId,
    p_action: 'my_credentials',
    p_member: membershipId,
    p_after: null,
    p_applicability: null,
    p_version: null,
    p_correlation: correlationId,
  });
});
