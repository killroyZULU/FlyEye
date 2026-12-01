import { streamedRequest } from '../../../src/test/request-stream';
import { describe, expect, it, vi } from 'vitest';

import {
  createMemberAdministrationHandler,
  MemberAdministrationAuditWriteError,
  type MemberAdministrationDependencies,
} from './handler.ts';

const ORIGIN = 'http://127.0.0.1:5173';
const USER_ID = '10000000-0000-4000-8000-000000000001';
const TARGET_USER_ID = '10000000-0000-4000-8000-000000000002';
const FACTOR_ID = '60000000-0000-4000-8000-000000000001';
const SESSION_ID = '20000000-0000-4000-8000-000000000001';
const ORGANIZATION_ID = '30000000-0000-4000-8000-000000000001';
const MEMBERSHIP_ID = '40000000-0000-4000-8000-000000000001';
const CORRELATION_ID = '50000000-0000-4000-8000-000000000001';
const IDEMPOTENCY_KEY = '0123456789abcdef0123456789abcdef';

const actor = {
  actorUserId: USER_ID,
  actorSubjectId: USER_ID,
  sessionId: SESSION_ID,
  assuranceLevel: 'aal2' as const,
  authenticationMethods: ['password', 'totp'],
  passwordAuthenticatedAt: 900,
  totpAuthenticatedAt: 950,
};

const summary = {
  membershipId: MEMBERSHIP_ID,
  displayName: 'Synthetic Member',
  email: 'member@example.test',
  roleCode: 'student_pilot',
  roleLabel: 'Student Pilot',
  status: 'active' as const,
  membershipVersion: 1,
  profileVersion: 1,
  profileComplete: true,
  createdAt: '2026-08-11T00:00:00Z',
};

const statusReasonOptions = [
  { action: 'suspend' as const, code: 'temporary_access_hold', label: 'Temporary access hold' },
  { action: 'suspend' as const, code: 'administrative_review', label: 'Administrative review' },
  { action: 'revoke' as const, code: 'membership_ended', label: 'Membership ended' },
  {
    action: 'revoke' as const,
    code: 'membership_created_in_error',
    label: 'Membership created in error',
  },
];
const roleOptions = [
  { code: 'instructor_pilot', label: 'Instructor Pilot', requiresMfa: true },
  { code: 'admin', label: 'Organization Admin', requiresMfa: true },
];
const roleReasonOptions = [
  { code: 'responsibility_changed' as const, label: 'Responsibility changed' },
  { code: 'assignment_corrected' as const, label: 'Assignment corrected' },
];

const profile = {
  organizationId: ORGANIZATION_ID,
  organizationName: 'Synthetic Flight School',
  membershipId: MEMBERSHIP_ID,
  displayName: 'Synthetic Member',
  contactNumber: null,
  email: 'member@example.test',
  roleCode: 'student_pilot',
  roleLabel: 'Student Pilot',
  status: 'active' as const,
  version: 1,
  complete: true,
};

function dependencies(
  overrides: Partial<MemberAdministrationDependencies> = {},
): MemberAdministrationDependencies {
  return {
    allowedOrigin: ORIGIN,
    runtimeProfile: 'local-synthetic-v1',
    credentialWorkspace: vi.fn(),
    authenticate: vi.fn().mockResolvedValue(actor),
    resolveLimitScope: vi.fn().mockResolvedValue(ORGANIZATION_ID),
    resolveProfileAssurance: vi.fn().mockResolvedValue('aal1'),
    listFactors: vi.fn().mockResolvedValue([
      {
        id: FACTOR_ID,
        friendly_name: 'Synthetic authenticator',
        factor_type: 'totp',
        status: 'verified',
        created_at: '2026-08-13T00:00:00Z',
        updated_at: '2026-08-13T00:00:00Z',
      },
    ]),
    consumeLimit: vi.fn().mockResolvedValue({
      allowed: true,
      retryAfterSeconds: null,
      correlationId: CORRELATION_ID,
      networkSourceUsed: false,
      policyVersion: 'member-administration-subject-scope-v1',
    }),
    recordDenied: vi.fn().mockResolvedValue(undefined),
    reportAuditFailure: vi.fn(),
    decodeCursor: vi.fn().mockResolvedValue({
      createdAt: '2026-08-10T00:00:00Z',
      membershipId: MEMBERSHIP_ID,
    }),
    encodeCursor: vi.fn().mockResolvedValue('signed-cursor'.padEnd(32, '0')),
    list: vi.fn().mockResolvedValue({
      decision: 'listed',
      organizationId: ORGANIZATION_ID,
      members: [summary],
      hasMore: false,
      correlationId: CORRELATION_ID,
    }),
    detail: vi.fn().mockResolvedValue({
      decision: 'found',
      organizationId: ORGANIZATION_ID,
      member: {
        ...summary,
        contactNumber: null,
        statusReasonOptions,
        roleOptions,
        roleReasonOptions,
        updatedAt: '2026-08-11T00:00:00Z',
      },
      correlationId: CORRELATION_ID,
    }),
    getProfile: vi.fn().mockResolvedValue({
      decision: 'found',
      profile,
      correlationId: CORRELATION_ID,
    }),
    updateProfile: vi.fn().mockResolvedValue({
      decision: 'updated',
      profile: { ...profile, version: 2 },
      correlationId: CORRELATION_ID,
    }),
    changeStatus: vi.fn().mockResolvedValue({
      decision: 'suspended',
      organizationId: ORGANIZATION_ID,
      membershipId: MEMBERSHIP_ID,
      status: 'suspended',
      roleCode: 'student_pilot',
      roleLabel: 'Student Pilot',
      version: 2,
      replayed: false,
      correlationId: CORRELATION_ID,
    }),
    resolveRoleContext: vi.fn().mockResolvedValue({
      decision: 'authorized',
      organizationId: ORGANIZATION_ID,
      membershipId: MEMBERSHIP_ID,
      targetUserId: TARGET_USER_ID,
      newRoleCode: 'instructor_pilot',
      requiresMfa: true,
      correlationId: CORRELATION_ID,
    }),
    changeRole: vi.fn().mockResolvedValue({
      decision: 'changed',
      organizationId: ORGANIZATION_ID,
      membershipId: MEMBERSHIP_ID,
      roleCode: 'instructor_pilot',
      roleLabel: 'Instructor Pilot',
      version: 2,
      replayed: false,
      correlationId: CORRELATION_ID,
    }),
    createCorrelationId: () => CORRELATION_ID,
    nowSeconds: () => 1_000,
    ...overrides,
  };
}

function request(body: unknown, options: { origin?: string; token?: string } = {}) {
  const headers = new Headers({
    'content-type': 'application/json',
    origin: options.origin ?? ORIGIN,
  });
  if (options.token !== '') headers.set('authorization', `Bearer ${options.token ?? 'verified'}`);
  return new Request('http://127.0.0.1:55321/functions/v1/member-administration', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

async function payload(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

describe('member administration handler compatibility', () => {
  const credentialRead = {
    action: 'my_credentials',
    organizationId: ORGANIZATION_ID,
    membershipId: MEMBERSHIP_ID,
  };
  it('binds a credential result to the authenticated actor, school and requested owner', async () => {
    const result = {
      decision: 'credential_workspace',
      organizationId: ORGANIZATION_ID,
      correlationId: CORRELATION_ID,
      hasMore: false,
      members: [
        { membershipId: MEMBERSHIP_ID, displayName: null, applicability: 'both', version: 2 },
      ],
    };
    const deps = dependencies({
      credentialWorkspace: vi
        .fn()
        .mockResolvedValueOnce(result)
        .mockResolvedValueOnce({ ...result, organizationId: USER_ID })
        .mockResolvedValueOnce({
          ...result,
          members: [{ ...result.members[0], membershipId: USER_ID }],
        }),
    });
    const invoke = () => createMemberAdministrationHandler(deps)(request(credentialRead));
    expect((await invoke()).status).toBe(200);
    expect(deps.credentialWorkspace).toHaveBeenCalledWith(credentialRead, actor, CORRELATION_ID);
    expect((await invoke()).ok).toBe(false);
    expect((await invoke()).ok).toBe(false);
  });
  it.each([
    { ...credentialRead, actorUserId: USER_ID },
    { ...credentialRead, permissions: ['credential.school.read'] },
    {
      action: 'set_credential_applicability',
      organizationId: ORGANIZATION_ID,
      membershipId: MEMBERSHIP_ID,
      applicability: 'admin',
      expectedVersion: 1,
    },
  ])('rejects forged credential input before invoking the database', async (body) => {
    const deps = dependencies();
    expect((await createMemberAdministrationHandler(deps)(request(body))).status).toBe(422);
    expect(deps.credentialWorkspace).not.toHaveBeenCalled();
  });
  it('denies staging credential actions and non-password owner sessions', async () => {
    for (const deps of [
      dependencies({ runtimeProfile: 'staging-synthetic-v1' }),
      dependencies({
        authenticate: vi.fn().mockResolvedValue({
          ...actor,
          authenticationMethods: ['otp'],
          passwordAuthenticatedAt: null,
        }),
      }),
    ]) {
      expect((await createMemberAdministrationHandler(deps)(request(credentialRead))).ok).toBe(
        false,
      );
      expect(deps.credentialWorkspace).not.toHaveBeenCalled();
    }
  });
  const roleRequest = {
    action: 'assign_role',
    organizationId: ORGANIZATION_ID,
    membershipId: MEMBERSHIP_ID,
    roleCode: 'instructor_pilot',
    reasonCode: 'responsibility_changed',
    expectedVersion: 1,
    idempotencyKey: IDEMPOTENCY_KEY,
  };
  const IDEMPOTENCY_DIGEST = '3eb1bd439947eb762998e566ccc2e099c791118b2f40579cc4f7da2b5061b7f9';
  const actions = [
    { action: 'list', organizationId: ORGANIZATION_ID },
    { action: 'detail', organizationId: ORGANIZATION_ID, membershipId: MEMBERSHIP_ID },
    { action: 'get_profile', membershipId: MEMBERSHIP_ID },
    {
      action: 'update_profile',
      membershipId: MEMBERSHIP_ID,
      displayName: '  Synthetic Member  ',
      contactNumber: ' +63 123 ',
      expectedVersion: 1,
    },
    ...(['suspend', 'reactivate', 'revoke'] as const).map((action) => ({
      ...roleRequest,
      roleCode: undefined,
      action,
      reasonCode: 'administrative_review',
    })),
    roleRequest,
  ];
  const commands = [
    'list',
    'detail',
    'getProfile',
    'updateProfile',
    'changeStatus',
    'changeStatus',
    'changeStatus',
    'changeRole',
  ] as const;

  it.each(actions.filter((body) => body.action !== 'get_profile'))(
    'P3c denies $action with an audited response before the command',
    async (body) => {
      const deps = dependencies({ runtimeProfile: 'staging-synthetic-v1' });
      const response = await createMemberAdministrationHandler(deps)(request(body));
      expect(response.status).toBe(403);
      expect(deps.recordDenied).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ reasonCode: 'runtime_action_denied' }),
      );
      expect(deps.consumeLimit).toHaveBeenCalledOnce();
      for (const command of commands) expect(deps[command]).not.toHaveBeenCalled();
    },
  );

  it('P3c blocks a disallowed action when mandatory denial audit fails', async () => {
    const deps = dependencies({
      runtimeProfile: 'staging-synthetic-v1',
      recordDenied: vi.fn().mockRejectedValue(new Error('synthetic audit failure')),
    });
    const response = await createMemberAdministrationHandler(deps)(request(roleRequest));
    expect(response.status).toBe(503);
    expect(deps.changeRole).not.toHaveBeenCalled();
  });

  it('P3c rejects unknown actions before authentication', async () => {
    const deps = dependencies({ runtimeProfile: 'staging-synthetic-v1' });
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'future_action' }),
    );
    expect(response.status).toBe(422);
    expect(deps.authenticate).not.toHaveBeenCalled();
  });

  it.each(actions.map((body, index) => ({ body, command: commands[index]! })))(
    'preserves $body.action inputs and guard order',
    async ({ body, command }) => {
      const deps = dependencies();
      if (body.action === 'reactivate' || body.action === 'revoke') {
        const status = body.action === 'reactivate' ? 'active' : 'revoked';
        vi.mocked(deps.changeStatus).mockResolvedValue({
          decision: status,
          organizationId: ORGANIZATION_ID,
          membershipId: MEMBERSHIP_ID,
          status,
          version: 2,
          replayed: false,
          correlationId: CORRELATION_ID,
        });
      }
      const response = await createMemberAdministrationHandler(deps)(request(body));
      expect(response.status).toBe(200);
      const isProfile = body.action === 'get_profile' || body.action === 'update_profile';
      expect(deps.resolveLimitScope).toHaveBeenCalledExactlyOnceWith({
        actorUserId: USER_ID,
        action: body.action,
        organizationId: isProfile ? null : ORGANIZATION_ID,
        membershipId: body.action === 'list' ? null : MEMBERSHIP_ID,
      });
      expect(deps.consumeLimit).toHaveBeenCalledExactlyOnceWith({
        actorSubjectId: USER_ID,
        action: body.action,
        scopeId: ORGANIZATION_ID,
        correlationId: CORRELATION_ID,
      });
      const input: Record<string, unknown> = {
        actorUserId: USER_ID,
        correlationId: CORRELATION_ID,
      };
      if (!isProfile) input.organizationId = ORGANIZATION_ID;
      if (body.action !== 'list') input.membershipId = MEMBERSHIP_ID;
      if (body.action === 'list')
        Object.assign(input, { status: null, search: null, boundary: null });
      if (body.action === 'update_profile')
        Object.assign(input, {
          displayName: 'Synthetic Member',
          contactNumber: '+63 123',
          expectedVersion: 1,
        });
      if (['suspend', 'reactivate', 'revoke'].includes(body.action))
        Object.assign(input, {
          action: body.action,
          reasonCode: 'administrative_review',
          expectedVersion: 1,
          idempotencyKeyHash: IDEMPOTENCY_DIGEST,
        });
      if (body.action === 'assign_role')
        Object.assign(input, {
          roleCode: roleRequest.roleCode,
          reasonCode: roleRequest.reasonCode,
          expectedVersion: 1,
          idempotencyKeyHash: IDEMPOTENCY_DIGEST,
          factorReferenceHash: '6964221939c942adcd4ab5cbc4d35e1822f2603fd379717a1a8ee7f2434a96ee',
        });
      expect(deps[command]).toHaveBeenCalledExactlyOnceWith(input);
      expect(vi.mocked(deps.authenticate).mock.invocationCallOrder[0]!).toBeLessThan(
        vi.mocked(deps.resolveLimitScope).mock.invocationCallOrder[0]!,
      );
      expect(vi.mocked(deps.resolveLimitScope).mock.invocationCallOrder[0]!).toBeLessThan(
        vi.mocked(deps.consumeLimit).mock.invocationCallOrder[0]!,
      );
      expect(vi.mocked(deps.consumeLimit).mock.invocationCallOrder[0]!).toBeLessThan(
        vi.mocked(deps[command]).mock.invocationCallOrder[0]!,
      );
      if (isProfile) {
        expect(deps.resolveProfileAssurance).toHaveBeenCalledExactlyOnceWith({
          actorUserId: USER_ID,
          membershipId: MEMBERSHIP_ID,
        });
        expect(vi.mocked(deps.resolveProfileAssurance).mock.invocationCallOrder[0]!).toBeLessThan(
          vi.mocked(deps[command]).mock.invocationCallOrder[0]!,
        );
      } else expect(deps.resolveProfileAssurance).not.toHaveBeenCalled();
      expect(deps.recordDenied).not.toHaveBeenCalled();
    },
  );

  it.each([
    { correlationId: TARGET_USER_ID },
    { networkSourceUsed: true },
    { policyVersion: 'untrusted' },
    ...[null, 0, 3601].map((retryAfterSeconds) => ({ allowed: false, retryAfterSeconds })),
  ])('fails closed on invalid limiter metadata %j', async (override) => {
    const deps = dependencies();
    const valid = await deps.consumeLimit({
      actorSubjectId: USER_ID,
      action: 'assign_role',
      scopeId: ORGANIZATION_ID,
      correlationId: CORRELATION_ID,
    });
    vi.mocked(deps.consumeLimit)
      .mockClear()
      .mockResolvedValue({ ...valid, ...override } as typeof valid);
    const response = await createMemberAdministrationHandler(deps)(request(roleRequest));
    expect(response.status).toBe(503);
    expect(deps.recordDenied).not.toHaveBeenCalled();
    expect(deps.resolveRoleContext).not.toHaveBeenCalled();
    expect(deps.changeRole).not.toHaveBeenCalled();
  });

  it('audits rate limits before returning the exact retry response', async () => {
    const deps = dependencies({
      consumeLimit: vi.fn().mockResolvedValue({
        allowed: false,
        retryAfterSeconds: 17,
        correlationId: CORRELATION_ID,
        networkSourceUsed: false,
        policyVersion: 'member-administration-subject-scope-v1',
      }),
    });
    const response = await createMemberAdministrationHandler(deps)(request(roleRequest));
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('17');
    expect(await payload(response)).toEqual({
      error: {
        code: 'member_administration.rate_limited',
        message: 'Wait 17 seconds before trying again.',
      },
      correlationId: CORRELATION_ID,
    });
    expect(deps.recordDenied).toHaveBeenCalledExactlyOnceWith({
      actorUserId: USER_ID,
      eventName: 'member_administration.denied',
      reasonCode: 'rate_limited',
      correlationId: CORRELATION_ID,
      organizationId: ORGANIZATION_ID,
      membershipId: MEMBERSHIP_ID,
    });
    expect(deps.resolveRoleContext).not.toHaveBeenCalled();
  });

  it.each([
    'validation_failed',
    'not_found',
    'state_conflict',
    'last_administrator',
    'self_action',
    'target_mfa_not_ready',
  ])('preserves the audited %s decision', async (decision) => {
    const deps = dependencies({
      detail: vi.fn().mockResolvedValue({ decision, correlationId: CORRELATION_ID }),
    });
    const response = await createMemberAdministrationHandler(deps)(request(actions[1]));
    expect(response.status).toBe(
      ({ validation_failed: 422, not_found: 404, self_action: 403 } as Record<string, number>)[
        decision
      ] ?? 409,
    );
    expect(await payload(response)).toMatchObject({
      error: { code: `member_administration.${decision}` },
      correlationId: CORRELATION_ID,
    });
    expect(deps.recordDenied).toHaveBeenCalledExactlyOnceWith({
      actorUserId: USER_ID,
      eventName: ['state_conflict', 'last_administrator'].includes(decision)
        ? 'member_administration.conflicted'
        : 'member_administration.denied',
      reasonCode: decision,
      correlationId: CORRELATION_ID,
      organizationId: ORGANIZATION_ID,
      membershipId: MEMBERSHIP_ID,
    });
  });

  it.each([false, true])(
    'keeps denial audit failure closed when typed=%s and telemetry throws',
    async (typed) => {
      const deps = dependencies({
        detail: vi.fn().mockResolvedValue({ decision: 'not_found', correlationId: CORRELATION_ID }),
        recordDenied: vi
          .fn()
          .mockRejectedValue(
            typed ? new MemberAdministrationAuditWriteError() : new Error('synthetic failure'),
          ),
        reportAuditFailure: vi.fn(() => {
          throw new Error('synthetic telemetry failure');
        }),
      });
      const response = await createMemberAdministrationHandler(deps)(request(actions[1]));
      expect(response.status).toBe(503);
      expect(deps.recordDenied).toHaveBeenCalledTimes(1);
      expect(deps.reportAuditFailure).toHaveBeenCalledTimes(typed ? 1 : 0);
      if (typed)
        expect(deps.reportAuditFailure).toHaveBeenCalledWith({
          action: 'detail',
          correlationId: CORRELATION_ID,
        });
    },
  );

  it.each([
    'detail',
    'getProfile',
    'updateProfile',
    'changeStatus',
    'resolveRoleContext',
    'changeRole',
  ] as const)(
    'catches asynchronous mandatory audit failures from %s without retry',
    async (command) => {
      const deps = dependencies({
        [command]: vi.fn().mockRejectedValue(new MemberAdministrationAuditWriteError()),
      });
      const index = commands.indexOf(command === 'resolveRoleContext' ? 'changeRole' : command);
      const response = await createMemberAdministrationHandler(deps)(request(actions[index]));
      expect(response.status).toBe(503);
      expect(deps[command]).toHaveBeenCalledTimes(1);
      expect(deps.reportAuditFailure).toHaveBeenCalledExactlyOnceWith({
        action: actions[index]!.action,
        correlationId: CORRELATION_ID,
      });
    },
  );

  it.each(['correlationId', 'organizationId', 'membershipId', 'newRoleCode'])(
    'rejects role context with mismatched %s before factors or mutation',
    async (field) => {
      const deps = dependencies();
      const context = await deps.resolveRoleContext({
        actorUserId: USER_ID,
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: roleRequest.roleCode,
        expectedVersion: 1,
        correlationId: CORRELATION_ID,
      });
      vi.mocked(deps.resolveRoleContext)
        .mockClear()
        .mockResolvedValue({
          ...(context as object),
          [field]: field === 'newRoleCode' ? 'admin' : TARGET_USER_ID,
        });
      expect((await createMemberAdministrationHandler(deps)(request(roleRequest))).status).toBe(
        503,
      );
      expect(deps.listFactors).not.toHaveBeenCalled();
      expect(deps.changeRole).not.toHaveBeenCalled();
    },
  );

  it.each(['replayed', 'correlationId', 'organizationId', 'membershipId', 'roleCode'])(
    'rejects an unbound role replay with mismatched %s',
    async (field) => {
      const deps = dependencies({
        resolveRoleContext: vi
          .fn()
          .mockResolvedValue({ decision: 'state_conflict', correlationId: CORRELATION_ID }),
      });
      vi.mocked(deps.changeRole).mockResolvedValue({
        decision: 'changed',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: roleRequest.roleCode,
        roleLabel: 'Instructor Pilot',
        version: 2,
        replayed: true,
        correlationId: CORRELATION_ID,
        [field]: field === 'replayed' ? false : field === 'roleCode' ? 'admin' : TARGET_USER_ID,
      });
      expect((await createMemberAdministrationHandler(deps)(request(roleRequest))).status).toBe(
        503,
      );
      expect(deps.changeRole).toHaveBeenCalledTimes(1);
      expect(deps.changeRole).toHaveBeenCalledWith(
        expect.objectContaining({
          factorReferenceHash: null,
          idempotencyKeyHash: IDEMPOTENCY_DIGEST,
        }),
      );
      expect(deps.listFactors).not.toHaveBeenCalled();
    },
  );

  it('binds both cursor directions to normalized filters and hides raw pagination fields', async () => {
    const boundary = { createdAt: '2026-08-10T00:00:00Z', membershipId: MEMBERSHIP_ID };
    const deps = dependencies({
      list: vi.fn().mockResolvedValue({
        decision: 'listed',
        organizationId: ORGANIZATION_ID,
        members: [summary],
        hasMore: true,
        nextCreatedAt: boundary.createdAt,
        nextMembershipId: boundary.membershipId,
        correlationId: CORRELATION_ID,
      }),
    });
    const cursor = 'synthetic-cursor'.padEnd(32, '0');
    const response = await createMemberAdministrationHandler(deps)(
      request({ ...actions[0], search: '  MEMBER  ', status: 'active', cursor }),
    );
    expect(deps.decodeCursor).toHaveBeenCalledExactlyOnceWith(cursor, 'active', 'member');
    expect(deps.encodeCursor).toHaveBeenCalledExactlyOnceWith(boundary, 'active', 'member');
    expect(deps.list).toHaveBeenCalledExactlyOnceWith({
      actorUserId: USER_ID,
      organizationId: ORGANIZATION_ID,
      status: 'active',
      search: 'member',
      boundary,
      correlationId: CORRELATION_ID,
    });
    expect(await payload(response)).toEqual({
      decision: 'listed',
      organizationId: ORGANIZATION_ID,
      members: [summary],
      nextCursor: 'signed-cursor'.padEnd(32, '0'),
      correlationId: CORRELATION_ID,
    });
  });

  it.each(['scope', 'profile', 'factor'] as const)(
    'fails closed on unavailable %s authority dependency',
    async (stage) => {
      const deps = dependencies({
        [stage === 'scope'
          ? 'resolveLimitScope'
          : stage === 'profile'
            ? 'resolveProfileAssurance'
            : 'listFactors']: vi.fn().mockRejectedValue(new Error('synthetic unavailable')),
      });
      const response = await createMemberAdministrationHandler(deps)(
        request(stage === 'profile' ? actions[2] : roleRequest),
      );
      expect(response.status).toBe(503);
      expect(deps.getProfile).not.toHaveBeenCalled();
      expect(deps.changeRole).not.toHaveBeenCalled();
      expect(deps.recordDenied).toHaveBeenCalledTimes(stage === 'factor' ? 1 : 0);
      if (stage === 'factor')
        expect(deps.recordDenied).toHaveBeenCalledWith(
          expect.objectContaining({ reasonCode: 'factor_inventory_unavailable' }),
        );
    },
  );

  it('captures factory callbacks once while reading allowed origin per request', async () => {
    const deps = dependencies();
    const handler = createMemberAdministrationHandler(deps);
    deps.createCorrelationId = () => TARGET_USER_ID;
    deps.nowSeconds = () => 100000;
    deps.allowedOrigin = 'https://synthetic.example.test';
    const response = await handler(request(roleRequest, { origin: deps.allowedOrigin }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(deps.allowedOrigin);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Vary')).toBe('Origin');
    expect(await payload(response)).toMatchObject({ correlationId: CORRELATION_ID });
  });
});

describe('FEAT-005 member administration handler', () => {
  it('rejects a foreign origin before authentication', async () => {
    const deps = dependencies();
    const response = await createMemberAdministrationHandler(deps)(
      request(
        { action: 'list', organizationId: ORGANIZATION_ID },
        { origin: 'https://example.test' },
      ),
    );
    expect(response.status).toBe(403);
    expect(deps.authenticate).not.toHaveBeenCalled();
  });

  it('rejects client-supplied authority fields', async () => {
    const deps = dependencies();
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'list', organizationId: ORGANIZATION_ID, actorUserId: USER_ID }),
    );
    expect(response.status).toBe(422);
    expect(deps.list).not.toHaveBeenCalled();
  });

  it('requires AAL2 with TOTP for the member directory', async () => {
    const deps = dependencies({
      authenticate: vi
        .fn()
        .mockResolvedValue({ ...actor, assuranceLevel: 'aal1', totpAuthenticatedAt: null }),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'list', organizationId: ORGANIZATION_ID }),
    );
    expect(response.status).toBe(403);
    expect(deps.recordDenied).toHaveBeenCalledWith(
      expect.objectContaining({ reasonCode: 'authentication_assurance_required' }),
    );
    expect(deps.list).not.toHaveBeenCalled();
  });

  it('returns a bounded protected member list', async () => {
    const response = await createMemberAdministrationHandler(dependencies())(
      request({ action: 'list', organizationId: ORGANIZATION_ID }),
    );
    expect(response.status).toBe(200);
    expect(await payload(response)).toEqual({
      decision: 'listed',
      organizationId: ORGANIZATION_ID,
      members: [summary],
      correlationId: CORRELATION_ID,
    });
  });

  it('returns incomplete profiles with an explicit nullable display name', async () => {
    const incompleteSummary = {
      ...summary,
      displayName: null,
      profileComplete: false,
    };
    const response = await createMemberAdministrationHandler(
      dependencies({
        list: vi.fn().mockResolvedValue({
          decision: 'listed',
          organizationId: ORGANIZATION_ID,
          members: [incompleteSummary],
          hasMore: false,
          correlationId: CORRELATION_ID,
        }),
      }),
    )(request({ action: 'list', organizationId: ORGANIZATION_ID }));

    expect(response.status).toBe(200);
    expect(await payload(response)).toEqual({
      decision: 'listed',
      organizationId: ORGANIZATION_ID,
      members: [incompleteSummary],
      correlationId: CORRELATION_ID,
    });
  });

  it('binds pagination to the normalized search request', async () => {
    const deps = dependencies();
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'list', organizationId: ORGANIZATION_ID, search: '  SYNTHETIC  ' }),
    );
    expect(response.status).toBe(200);
    expect(deps.list).toHaveBeenCalledWith(expect.objectContaining({ search: 'synthetic' }));
  });

  it('fails closed when a successful database response is not bound to the request', async () => {
    const deps = dependencies({
      list: vi.fn().mockResolvedValue({
        decision: 'listed',
        organizationId: '30000000-0000-4000-8000-000000000099',
        members: [summary],
        hasMore: false,
        correlationId: CORRELATION_ID,
      }),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'list', organizationId: ORGANIZATION_ID }),
    );
    expect(response.status).toBe(503);
  });

  it('emits a minimized signal when a mandatory success audit write fails', async () => {
    const deps = dependencies({
      list: vi.fn().mockRejectedValue(new MemberAdministrationAuditWriteError()),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'list', organizationId: ORGANIZATION_ID }),
    );
    expect(response.status).toBe(503);
    expect(deps.reportAuditFailure).toHaveBeenCalledWith({
      action: 'list',
      correlationId: CORRELATION_ID,
    });
  });

  it('emits a minimized signal when a mandatory denial audit write fails', async () => {
    const deps = dependencies({
      authenticate: vi
        .fn()
        .mockResolvedValue({ ...actor, assuranceLevel: 'aal1', totpAuthenticatedAt: null }),
      recordDenied: vi.fn().mockRejectedValue(new MemberAdministrationAuditWriteError()),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'list', organizationId: ORGANIZATION_ID }),
    );
    expect(response.status).toBe(503);
    expect(deps.reportAuditFailure).toHaveBeenCalledWith({
      action: 'list',
      correlationId: CORRELATION_ID,
    });
  });

  it('rejects a cursor that is not bound to the current query', async () => {
    const deps = dependencies({ decodeCursor: vi.fn().mockRejectedValue(new Error('bad cursor')) });
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'list', organizationId: ORGANIZATION_ID, cursor: 'x'.repeat(32) }),
    );
    expect(response.status).toBe(422);
    expect(deps.list).not.toHaveBeenCalled();
  });

  it.each(['local-synthetic-v1', 'staging-synthetic-v1'] as const)(
    'allows an active member to read a profile without AAL2 in %s',
    async (runtimeProfile) => {
      const deps = dependencies({
        runtimeProfile,
        authenticate: vi
          .fn()
          .mockResolvedValue({ ...actor, assuranceLevel: 'aal1', totpAuthenticatedAt: null }),
      });
      const response = await createMemberAdministrationHandler(deps)(
        request({ action: 'get_profile', membershipId: MEMBERSHIP_ID }),
      );
      expect(response.status).toBe(200);
      expect((await payload(response)).profile).toEqual(profile);
    },
  );

  it.each(['local-synthetic-v1', 'staging-synthetic-v1'] as const)(
    'requires server-derived portal MFA for a privileged member profile in %s',
    async (runtimeProfile) => {
      const deps = dependencies({
        runtimeProfile,
        authenticate: vi
          .fn()
          .mockResolvedValue({ ...actor, assuranceLevel: 'aal1', totpAuthenticatedAt: null }),
        resolveProfileAssurance: vi.fn().mockResolvedValue('aal2'),
      });
      const response = await createMemberAdministrationHandler(deps)(
        request({ action: 'get_profile', membershipId: MEMBERSHIP_ID }),
      );
      expect(response.status).toBe(403);
      expect(deps.recordDenied).toHaveBeenCalledWith(
        expect.objectContaining({ reasonCode: 'authentication_assurance_required' }),
      );
      expect(deps.getProfile).not.toHaveBeenCalled();
    },
  );

  it.each(['local-synthetic-v1', 'staging-synthetic-v1'] as const)(
    'denies an inactive or missing server-derived profile role at AAL1 in %s',
    async (runtimeProfile) => {
      const getProfile = vi.fn<MemberAdministrationDependencies['getProfile']>();
      const deps = dependencies({
        runtimeProfile,
        authenticate: vi
          .fn()
          .mockResolvedValue({ ...actor, assuranceLevel: 'aal1', totpAuthenticatedAt: null }),
        resolveProfileAssurance: vi.fn().mockResolvedValue('denied'),
        getProfile,
      });
      const response = await createMemberAdministrationHandler(deps)(
        request({ action: 'get_profile', membershipId: MEMBERSHIP_ID }),
      );
      expect(response.status).toBe(404);
      expect(deps.recordDenied).toHaveBeenCalledExactlyOnceWith({
        actorUserId: USER_ID,
        organizationId: null,
        membershipId: MEMBERSHIP_ID,
        eventName: 'member_administration.denied',
        reasonCode: 'not_found',
        correlationId: CORRELATION_ID,
      });
      expect(await payload(response)).not.toHaveProperty('profile');
      expect(getProfile).not.toHaveBeenCalled();
    },
  );

  it('preserves profile data when the database reports a stale version', async () => {
    const deps = dependencies({
      updateProfile: vi.fn().mockResolvedValue({
        decision: 'state_conflict',
        correlationId: CORRELATION_ID,
      }),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'update_profile',
        membershipId: MEMBERSHIP_ID,
        displayName: 'Synthetic Member',
        contactNumber: '',
        expectedVersion: 1,
      }),
    );
    expect(response.status).toBe(409);
    expect(deps.recordDenied).toHaveBeenCalledWith(
      expect.objectContaining({ eventName: 'member_administration.conflicted' }),
    );
  });

  it('requires a recent password and AAL2 for status changes', async () => {
    const deps = dependencies({
      authenticate: vi.fn().mockResolvedValue({ ...actor, passwordAuthenticatedAt: 1 }),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'suspend',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        reasonCode: 'temporary_access_hold',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );
    expect(response.status).toBe(403);
    expect(deps.changeStatus).not.toHaveBeenCalled();
  });

  it('returns an atomic membership status result', async () => {
    const changeStatus = vi
      .fn<MemberAdministrationDependencies['changeStatus']>()
      .mockResolvedValue({
        decision: 'suspended',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        status: 'suspended',
        roleCode: 'student_pilot',
        roleLabel: 'Student Pilot',
        version: 2,
        replayed: false,
        correlationId: CORRELATION_ID,
      });
    const deps = dependencies({ changeStatus });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'suspend',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        reasonCode: 'temporary_access_hold',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );
    expect(response.status).toBe(200);
    expect(changeStatus).toHaveBeenCalledOnce();
    const changeRequest = changeStatus.mock.calls[0]?.[0];
    expect(changeRequest?.actorUserId).toBe(USER_ID);
    expect(changeRequest?.idempotencyKeyHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('fails closed when a status response does not match the requested transition', async () => {
    const deps = dependencies({
      changeStatus: vi.fn().mockResolvedValue({
        decision: 'active',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        status: 'active',
        roleCode: 'student_pilot',
        roleLabel: 'Student Pilot',
        version: 2,
        replayed: false,
        correlationId: CORRELATION_ID,
      }),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'suspend',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        reasonCode: 'temporary_access_hold',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );
    expect(response.status).toBe(503);
  });

  it('assigns a privileged role only after validating the target factor inventory', async () => {
    const changeRole = vi.fn<MemberAdministrationDependencies['changeRole']>().mockResolvedValue({
      decision: 'changed',
      organizationId: ORGANIZATION_ID,
      membershipId: MEMBERSHIP_ID,
      roleCode: 'instructor_pilot',
      roleLabel: 'Instructor Pilot',
      version: 2,
      replayed: false,
      correlationId: CORRELATION_ID,
    });
    const deps = dependencies({ changeRole });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'assign_role',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: 'instructor_pilot',
        reasonCode: 'responsibility_changed',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );

    expect(response.status).toBe(200);
    expect(deps.listFactors).toHaveBeenCalledWith(TARGET_USER_ID);
    expect(changeRole).toHaveBeenCalledOnce();
    const roleRequest = changeRole.mock.calls[0]?.[0];
    expect(roleRequest?.actorUserId).toBe(USER_ID);
    expect(roleRequest?.roleCode).toBe('instructor_pilot');
    expect(roleRequest?.factorReferenceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(roleRequest?.idempotencyKeyHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('does not query provider factors when the database says the target role is AAL1', async () => {
    const deps = dependencies({
      resolveRoleContext: vi.fn().mockResolvedValue({
        decision: 'authorized',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        targetUserId: TARGET_USER_ID,
        newRoleCode: 'student_pilot',
        requiresMfa: false,
        correlationId: CORRELATION_ID,
      }),
      changeRole: vi.fn().mockResolvedValue({
        decision: 'changed',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: 'student_pilot',
        roleLabel: 'Student Pilot',
        version: 2,
        replayed: false,
        correlationId: CORRELATION_ID,
      }),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'assign_role',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: 'student_pilot',
        reasonCode: 'assignment_corrected',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );

    expect(response.status).toBe(200);
    expect(deps.listFactors).not.toHaveBeenCalled();
    expect(deps.changeRole).toHaveBeenCalledWith(
      expect.objectContaining({ factorReferenceHash: null }),
    );
  });

  it('denies and audits a privileged assignment when the target MFA state is not ready', async () => {
    const deps = dependencies({ listFactors: vi.fn().mockResolvedValue([]) });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'assign_role',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: 'instructor_pilot',
        reasonCode: 'responsibility_changed',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );

    expect(response.status).toBe(409);
    expect(await payload(response)).toMatchObject({
      error: { code: 'member_administration.target_mfa_not_ready' },
    });
    expect(deps.recordDenied).toHaveBeenCalledWith(
      expect.objectContaining({ reasonCode: 'target_mfa_not_ready' }),
    );
    expect(deps.changeRole).not.toHaveBeenCalled();
  });

  it('requires recent password authentication before resolving role authority', async () => {
    const deps = dependencies({
      authenticate: vi.fn().mockResolvedValue({ ...actor, passwordAuthenticatedAt: 1 }),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'assign_role',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: 'instructor_pilot',
        reasonCode: 'responsibility_changed',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );

    expect(response.status).toBe(403);
    expect(deps.resolveRoleContext).not.toHaveBeenCalled();
    expect(deps.changeRole).not.toHaveBeenCalled();
  });

  it('fails closed when the role-assignment result is not bound to the request', async () => {
    const deps = dependencies({
      changeRole: vi.fn().mockResolvedValue({
        decision: 'changed',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: 'admin',
        roleLabel: 'Organization Admin',
        version: 2,
        replayed: false,
        correlationId: CORRELATION_ID,
      }),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'assign_role',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: 'instructor_pilot',
        reasonCode: 'responsibility_changed',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );
    expect(response.status).toBe(503);
  });

  it('replays a committed role assignment after the context reports the current role conflict', async () => {
    const changeRole = vi.fn().mockResolvedValue({
      decision: 'changed',
      organizationId: ORGANIZATION_ID,
      membershipId: MEMBERSHIP_ID,
      roleCode: 'instructor_pilot',
      roleLabel: 'Instructor Pilot',
      version: 2,
      replayed: true,
      correlationId: CORRELATION_ID,
    });
    const deps = dependencies({
      resolveRoleContext: vi.fn().mockResolvedValue({
        decision: 'state_conflict',
        correlationId: CORRELATION_ID,
      }),
      changeRole,
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({
        action: 'assign_role',
        organizationId: ORGANIZATION_ID,
        membershipId: MEMBERSHIP_ID,
        roleCode: 'instructor_pilot',
        reasonCode: 'responsibility_changed',
        expectedVersion: 1,
        idempotencyKey: IDEMPOTENCY_KEY,
      }),
    );

    expect(response.status).toBe(200);
    expect(await payload(response)).toMatchObject({ replayed: true, version: 2 });
    expect(deps.listFactors).not.toHaveBeenCalled();
    expect(changeRole).toHaveBeenCalledWith(expect.objectContaining({ factorReferenceHash: null }));
  });

  it('fails closed when the limiter audit is unavailable', async () => {
    const deps = dependencies({
      consumeLimit: vi.fn().mockResolvedValue({
        allowed: false,
        retryAfterSeconds: 5,
        correlationId: CORRELATION_ID,
        networkSourceUsed: false,
        policyVersion: 'member-administration-subject-scope-v1',
      }),
      recordDenied: vi.fn().mockRejectedValue(new Error('audit unavailable')),
    });
    const response = await createMemberAdministrationHandler(deps)(
      request({ action: 'list', organizationId: ORGANIZATION_ID }),
    );
    expect(response.status).toBe(503);
    expect(deps.list).not.toHaveBeenCalled();
  });
});

describe('streaming request-body contract', () => {
  it('preserves strict UTF-8 rejection before authentication', async () => {
    const deps = dependencies();
    const fixture = streamedRequest([new Uint8Array([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x30, 0x7d])], {
      origin: deps.allowedOrigin,
      authorization: 'Bearer synthetic-token',
    });
    const response = await createMemberAdministrationHandler(deps)(fixture.request);
    expect(response.status).toBe(400);
    expect(deps.authenticate).not.toHaveBeenCalled();
    expect(fixture.cancel).toHaveBeenCalledOnce();
    expect(fixture.stream.locked).toBe(false);
  });

  it.each([undefined, '1'])(
    'stops oversized input with declared length %s before protected work',
    async (declaredLength) => {
      const deps = dependencies();
      const headers = new Headers({
        origin: deps.allowedOrigin,
        authorization: 'Bearer synthetic-token',
      });
      if (declaredLength !== undefined) headers.set('content-length', declaredLength);
      const fixture = streamedRequest(
        [new Uint8Array(8192), new Uint8Array(1), new Uint8Array(10)],
        headers,
      );
      const response = await createMemberAdministrationHandler(deps)(fixture.request);
      expect(response.status).toBe(413);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'member_administration.request_too_large' },
      });
      expect(fixture.pull).toHaveBeenCalledTimes(2);
      expect(fixture.cancel).toHaveBeenCalledOnce();
      expect(fixture.stream.locked).toBe(false);
      for (const dependency of Object.values(deps)) {
        if (vi.isMockFunction(dependency)) expect(dependency).not.toHaveBeenCalled();
      }
    },
  );

  it('accepts an exactly bounded valid body through to authentication', async () => {
    const deps = dependencies({
      authenticate: vi.fn().mockRejectedValue(new Error('Synthetic invalid credential')),
    });
    const body = '{"action":"list","organizationId":"10000000-0000-4000-8000-000000000001"}'.padEnd(
      8192,
      ' ',
    );
    const fixture = streamedRequest([new TextEncoder().encode(body)], {
      origin: deps.allowedOrigin,
      authorization: 'Bearer synthetic-token',
    });
    const response = await createMemberAdministrationHandler(deps)(fixture.request);
    expect(response.status).toBe(401);
    expect(deps.authenticate).toHaveBeenCalledOnce();
    expect(fixture.cancel).not.toHaveBeenCalled();
    expect(fixture.stream.locked).toBe(false);
  });
});
