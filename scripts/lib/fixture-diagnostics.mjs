export const localStaleResourceStages = Object.freeze([
  'local-resource-inspection',
  'local-resource-container-count',
  'local-resource-volume-set',
  'local-resource-volume-inspection',
  'local-resource-volume-identity',
  'local-resource-volume-options',
  'local-resource-volume-created',
  'local-resource-volume-attachments-read',
  'local-resource-volume-attachments-owned',
  'local-resource-db-lookup',
  'local-resource-db-name',
  'local-resource-db-label',
  'local-resource-db-state',
  'local-resource-db-created',
  'local-resource-db-network-set',
  'local-resource-db-network-id',
  'local-resource-db-bindings-read',
  'local-resource-db-bindings-loopback',
  'local-resource-db-required-port',
  'local-resource-db-mount-list',
  'local-resource-db-mount-kind',
  'local-resource-db-mount-owned',
  'local-resource-auth-lookup',
  'local-resource-auth-name',
  'local-resource-auth-label',
  'local-resource-auth-state',
  'local-resource-auth-created',
  'local-resource-auth-network-set',
  'local-resource-auth-network-id',
  'local-resource-auth-bindings-read',
  'local-resource-auth-bindings-loopback',
  'local-resource-auth-required-port',
  'local-resource-auth-mount-list',
  'local-resource-auth-mount-kind',
  'local-resource-auth-mount-owned',
  'local-resource-kong-lookup',
  'local-resource-kong-name',
  'local-resource-kong-label',
  'local-resource-kong-state',
  'local-resource-kong-created',
  'local-resource-kong-network-set',
  'local-resource-kong-network-id',
  'local-resource-kong-bindings-read',
  'local-resource-kong-bindings-loopback',
  'local-resource-kong-required-port',
  'local-resource-kong-mount-list',
  'local-resource-kong-mount-kind',
  'local-resource-kong-mount-owned',
  'local-resource-inbucket-lookup',
  'local-resource-inbucket-name',
  'local-resource-inbucket-label',
  'local-resource-inbucket-state',
  'local-resource-inbucket-created',
  'local-resource-inbucket-network-set',
  'local-resource-inbucket-network-id',
  'local-resource-inbucket-bindings-read',
  'local-resource-inbucket-bindings-loopback',
  'local-resource-inbucket-required-port',
  'local-resource-inbucket-mount-list',
  'local-resource-inbucket-mount-kind',
  'local-resource-inbucket-mount-owned',
  'local-resource-rest-lookup',
  'local-resource-rest-name',
  'local-resource-rest-label',
  'local-resource-rest-state',
  'local-resource-rest-created',
  'local-resource-rest-network-set',
  'local-resource-rest-network-id',
  'local-resource-rest-bindings-read',
  'local-resource-rest-bindings-loopback',
  'local-resource-rest-required-port',
  'local-resource-rest-mount-list',
  'local-resource-rest-mount-kind',
  'local-resource-rest-mount-owned',
  'local-resource-template-root-path',
  'local-resource-template-root-metadata',
  'local-resource-template-root-uid',
  'local-resource-template-root-write-mode',
  'local-resource-template-root-private-mode',
  'local-resource-template-parent-path',
  'local-resource-template-parent-uid',
  'local-resource-template-parent-write-mode',
  'local-resource-template-mount-count',
  'local-resource-template-destination',
  'local-resource-template-source',
  'local-resource-template-mode',
  'local-resource-template-propagation',
  'local-resource-template-file-metadata',
  'local-resource-template-file-uid',
  'local-resource-template-file-write-mode',
  'local-resource-template-file-open',
  'local-resource-template-opened-metadata',
  'local-resource-template-content',
  'local-resource-template-final-metadata',
  'local-resource-template-file-close',
  'local-resource-template-attachments-read',
  'local-resource-template-attachments-exclusive',
]);

export const localStalePreflightStages = Object.freeze([
  'local-preflight-arguments',
  'local-preflight-cli-resolution',
  'local-preflight-configuration',
  'local-preflight-target',
  'local-preflight-status',
  'local-preflight-endpoints',
  'local-preflight-database-container',
  'local-preflight-limiter-baseline',
  'local-preflight-non-loopback-guard',
  'local-preflight-context',
  'local-preflight-target-receipt',
  'local-preflight-target-daemon',
  'local-preflight-target-network',
  'local-preflight-target-resources',
  'local-preflight-target-smtp',
  'local-preflight-target-empty-data',
]);

// Only fixed vocabulary may cross the runtime runner's output boundary.
const commonStages = [
  'identity-creation',
  'database-fixture',
  'authentication',
  'edge-runtime-startup',
  'fixture-cleanup',
  'cleanup-edge-shutdown',
  'cleanup-storage',
  'cleanup-role-restoration',
  'cleanup-domain-rows',
  'cleanup-auth-users',
  'cleanup-assertions',
  'cleanup-temporary-files',
];
const authCleanupStages = [
  ...commonStages,
  'fixture-failure-injection',
  'cleanup-identity-discovery',
  'cleanup-limiter-inventory',
  'cleanup-limiter-rows',
  'cleanup-limiter-preservation',
  'cleanup-mail',
  'cleanup-provider-audit-inventory',
  'cleanup-canary',
];
const stages = new Map([
  ['FEAT-001', new Set(authCleanupStages)],
  ['FEAT-002', new Set(authCleanupStages)],
  [
    'FEAT-003',
    new Set([
      ...commonStages,
      ...localStalePreflightStages,
      ...localStaleResourceStages,
      'current-setup',
      'current-complete',
      'current-start',
      'current-refresh',
      'current-rechallenge',
      'current-aal1-start',
      'current-aal1-before-start',
      'current-replay',
      'current-org',
      'current-grant',
      'current-binding',
      'current-browser',
      'current-interruption',
      'cleanup-current-browser',
      'cleanup-current-frontend',
      'uncertainty-authentication-start',
      'uncertainty-authentication-complete',
      'uncertainty-factors-start',
      'uncertainty-factors-complete',
      'uncertainty-bootstrap',
      'uncertainty-browser-lookup',
      'uncertainty-browser-enroll',
      'uncertainty-browser-enroll-lost',
      'uncertainty-browser-challenge',
      'uncertainty-browser-verify',
      'uncertainty-browser-verify-lost',
      'uncertainty-browser-assurance',
      'uncertainty-browser-bootstrap',
      'uncertainty-interruption',
      'cleanup-uncertainty-browser',
      'cleanup-uncertainty-frontend',
      'browser-frontend-startup',
      'browser-launch',
      'browser-sign-in',
      'browser-onboarding-ready',
      'browser-totp-completion',
      'auth-reset-initial',
      'identity-creation',
      'fixture-failure-injection',
      'fixture-issuance',
      'edge-runtime-startup',
      'first-admin-status',
      'first-admin-start',
      'first-admin-totp',
      'first-admin-completion',
      'first-admin-bootstrap',
      'first-replay-recovery',
      'first-completion-replay',
      'browser-onboarding',
      'completion-race',
      'auth-reset-limiter',
      'limiter-burst',
      'limiter-recovery',
      'race-completion-replay',
      'privacy-evidence',
      'fixture-cleanup',
      'fixture-assertions',
      'same-stack-attestation',
      'browser-frontend-shutdown',
      'edge-runtime-shutdown',
      'race-actor-one',
      'race-actor-two',
      'race-start',
      'race-complete',
      'race-assertions',
      'provider-grant-issuance',
      'provider-password',
      'provider-enroll',
      'provider-verify',
      'provider-assurance',
      'provider-parents',
      'provider-inventory',
      'provider-start',
      'provider-snapshot',
      'provider-lock-acquisition',
      'provider-org-retained',
      'provider-org-removed',
      'provider-grant-retained',
      'provider-grant-removed',
      'provider-observed-wait',
      'provider-factor-removal',
      'provider-completion-response',
      'provider-completion-membership',
      'provider-completion-profile',
      'provider-completion-role',
      'provider-completion-grant',
      'provider-completion-prior-audit',
      'provider-completion-audit',
      'provider-completion',
      'provider-final-bootstrap',
      'provider-interruption',
      'cleanup-provider-parents',
      'cleanup-provider-limiter',
      'cleanup-provider-residue',
      'stale-issuance',
      'stale-seed-factor',
      'stale-browser-login',
      'stale-login-email',
      'stale-login-password',
      'stale-login-submit',
      'stale-login-start-response',
      'stale-login-review-heading',
      'stale-login-review-guidance',
      'stale-login-enrollment-heading',
      'stale-network-password',
      'stale-network-bootstrap',
      'bootstrap-response',
      'bootstrap-trace',
      'bootstrap-500-source',
      'stale-network-status',
      'stale-network-start',
      'stale-api-cancel',
      'stale-browser-enrolled',
      'stale-browser-cancel',
      'stale-reentry',
      'stale-interruption',
      'stale-existing-passed',
      'stale-cancel-reentry-passed',
      'cleanup-stale-browser',
      'cleanup-stale-frontend',
      'challenge-setup',
      'churn-start-mixed',
      'churn-complete-mixed',
      'churn-start-double',
      'churn-complete-double',
      'churn-complete-replacement',
      'churn-org-mixed',
      'churn-grant-mixed',
      'churn-org-replacement',
      'churn-grant-replacement',
      'churn-setup',
      'churn-password',
      'password-transport',
      'churn-start',
      'churn-enroll',
      'churn-verify',
      'churn-remove',
      'churn-inventory',
      'churn-denial',
      'churn-lock',
      'churn-wait',
      'churn-completion',
      'churn-bootstrap',
      'churn-interruption',
      'gateway-response',
      'gateway-log',
      'worker-log',
      'provider-log',
      'transition-authority',
      'transition-grant',
      'transition-prior-audit',
      'transition-response',
      'transition-status',
      'transition-audit-count',
      'transition-audit',
      'foreign-factor-challenge',
      'foreign-denial-status',
      'foreign-denial-code',
      'foreign-denial-data',
      'foreign-denial-domain',
      'foreign-denial-factors',
      'foreign-denial-challenges',
      'foreign-denial-assurance',
      'foreign-denial-cached-assurance',
      'foreign-snapshot-actor',
      'foreign-snapshot-owner',
      'foreign-snapshot-inventory',
      'foreign-snapshot-challenges',
      'foreign-snapshot-assurance',
      'foreign-provider-request',
      'provider-transport',
      'foreign-provider-returned',
      'foreign-factor-verify',
      'foreign-factor-challenge-passed',
      'foreign-factor-verify-passed',
      'challenge-browser-login',
      'challenge-browser-verify',
      'challenge-interruption',
      'challenge-browser-passed',
      'cleanup-challenge-browser',
      'cleanup-challenge-frontend',
    ]),
  ],
  [
    'FEAT-004',
    new Set([
      ...commonStages,
      'totp-enroll',
      'totp-verify',
      'invitation-list',
      ...['prepare', 'transport', 'decode', 'correlation', 'status', 'roles', 'invitations'].map(
        (step) => `invitation-list-${step}`,
      ),
      'new-invitation-create',
      'new-invitation-readback',
      'new-recipient-mail',
      'new-recipient-verification',
      'new-recipient-prepare',
      'new-recipient-password',
      'new-recipient-sign-in',
      'acceptance-race',
      'new-membership-evidence',
      'existing-invitation-create',
      'existing-recipient-mail',
      'existing-recipient-verification',
      'existing-recipient-prepare',
      'existing-recipient-sign-in',
      'existing-recipient-accept',
      'existing-membership-evidence',
      'recipient-setup',
      'recipient-snapshot',
      'recipient-provider-wait',
      'recipient-interruption',
      'recipient-recovery',
      'recipient-before',
      'recipient-lock',
      'recipient-command-wait',
      'recipient-command-pid',
      'recipient-auth-wait',
      'recipient-auth-pid',
      'recipient-release',
      'recipient-command-response',
      'recipient-auth-response',
      'recipient-idle',
      'recipient-blocker-absence',
      'recipient-observer-close',
      'recipient-session-absence',
      'recipient-accepted',
      'forged-school',
      'direct-data-denial',
      'cleanup-identity-discovery',
      'cleanup-mail',
    ]),
  ],
  [
    'FEAT-005',
    new Set([
      ...commonStages,
      'privileged-aal1',
      'inactive-role',
      'inactive-role-disable',
      'inactive-role-request',
      'inactive-role-response',
      'inactive-role-status',
      'inactive-role-restore',
      'initial-profile',
      'profile-update',
      'profile-concealment',
      'directory-list',
      'directory-detail',
      'forged-school',
      'aal1-directory',
      'direct-data-denial',
      'suspension',
      'suspended-access',
      'reactivation',
      'revocation',
      'revocation-replay',
      'concurrent-admin-status',
      'audit-privacy',
    ]),
  ],
  [
    'FEAT-006B',
    new Set([
      ...commonStages,
      'runtime-configuration',
      ...['actor', 'second-admin', 'target'].flatMap((identity) =>
        ['sign-in', 'totp-enroll', 'totp-verify', 'session'].map((step) => identity + '-' + step),
      ),
      'forged-school',
      'target-readiness',
      'role-assignment',
      'role-replay',
      'last-admin-concurrency',
    ]),
  ],
  [
    'FEAT-007',
    new Set([
      ...commonStages,
      'empty-list',
      'registry-create',
      'registry-replay',
      'duplicate-registration',
      'concurrent-create',
      'registry-search',
      'record-concealment',
      'stale-update',
      'registry-update',
      'concurrent-archive',
      'registry-reactivate',
      'role-boundary',
      'direct-data-audit',
    ]),
  ],
  [
    'FEAT-007B',
    new Set([
      ...commonStages,
      'password-session-denial',
      'role-boundary',
      'file-lifecycle',
      'file-initiate',
      'file-upload',
      'file-complete',
      'file-resume',
      'metadata-create',
      'metadata-replay',
      'status-after-create',
      'detail-after-create',
      'concealed-detail-audit',
      'attachment-download',
      'reconciliation-ready',
      'reconciliation-orphan-row',
      'reconciliation-hash-mismatch',
      'reconciliation-missing-object',
      'reconciliation-orphan-object',
      'reconciliation-wrong-scope',
      'reconciliation-unclean-object',
      'renewal-conflict',
      'renewal-success',
      'history-read',
      'notification-read',
      'archived-download',
      'direct-data-audit',
    ]),
  ],
]);
const httpStatuses = new Set([400, 401, 403, 404, 405, 409, 422, 429, 500, 502, 503, 504]);
const failureDetails = new Set([
  'readiness-no-response',
  'readiness-transport-error',
  'readiness-unreadable-response',
  'readiness-auth-rejected',
  'readiness-server-error',
  'readiness-old-origin',
  'readiness-contract-mismatch',
  'readiness-cors-mismatch',
  'transport-connection-refused',
  'transport-connection-reset',
  'transport-socket-closed',
  'transport-dns-failed',
  'transport-timeout',
  'transport-invalid-request',
  'transport-aborted',
  'transport-unknown',
  'assertion',
  'timeout',
  'transport-failed',
  'database-operation-failed',
  'response-decoding-failed',
  'unclassified',
  'http-other',
  ...[...httpStatuses].map((status) => `http-${status}`),
]);
const bootstrapDetails = new Set([
  'bootstrap-403-origin-denied',
  'bootstrap-403-authentication-method-not-allowed',
  'bootstrap-403-unknown',
  'bootstrap-limiter-unavailable',
  'bootstrap-factor-inventory-unavailable',
  'bootstrap-audit-unavailable',
  'bootstrap-access-context-unavailable',
  'bootstrap-response-missing',
  'bootstrap-response-unreadable',
  'bootstrap-response-oversize',
]);
const responseDetails = new Set([
  'provider-panic',
  'provider-error-log',
  'kong-response',
  'upstream-invalid-response',
  'upstream-refused',
  'upstream-reset',
  'upstream-timeout',
  'worker-boot-error',
  'worker-error',
  'worker-limit',
  'diagnostic-unavailable',
  'no-recognized-log-signature',
  'gateway-502',
  'proxy-name-resolution',
  'audit-failed',
  'service-unavailable',
  'storage-unavailable',
  'scan-failed',
  'scan-unavailable',
  'unknown-server-response',
]);

export function fixtureDiagnostic(feature, stage, event, detail) {
  if (stage === 'bootstrap-500-source') {
    if (
      feature !== 'FEAT-003' ||
      event !== 'response' ||
      !['handler-returned-500', 'handler-threw', 'unknown'].includes(detail)
    )
      throw new Error('Unsupported fixture diagnostic.');
    return `${feature} runtime diagnostic: stage=${stage} event=response detail=${detail}.`;
  }
  if (
    feature === 'FEAT-003' &&
    [
      'churn-client-dispatch',
      'churn-client-headers',
      'churn-gateway-receipt',
      'churn-auth-completion',
    ].includes(stage)
  ) {
    if (event !== 'response' || !['observed', 'unknown'].includes(detail))
      throw new Error('Unsupported fixture diagnostic.');
    return `${feature} runtime diagnostic: stage=${stage} event=response detail=${detail}.`;
  }
  const staleObservation =
    feature === 'FEAT-003' &&
    [
      'stale-network-password',
      'stale-network-bootstrap',
      'stale-network-status',
      'stale-network-start',
    ].includes(stage) &&
    event === 'response' &&
    [
      'http-2xx',
      'http-other',
      'transport-failed',
      'request-pending',
      'request-finished',
      'request-not-observed',
      ...[...httpStatuses].map((status) => `http-${status}`),
    ].includes(detail);
  const validEvent =
    (feature === 'FEAT-003' &&
      ['race-actor-one', 'race-actor-two'].includes(stage) &&
      event === 'boundary' &&
      [
        'password-sign-in',
        'totp-enrollment',
        'totp-challenge-and-verify',
        'aal2-assurance',
        'session-readback',
      ].includes(detail)) ||
    (feature === 'FEAT-003' &&
      stage === 'bootstrap-trace' &&
      event === 'response' &&
      [
        'bootstrap-trace-handler-500',
        'bootstrap-trace-handler-503',
        'bootstrap-trace-handler-non503',
        'bootstrap-trace-handler-threw',
        'bootstrap-trace-unknown',
      ].includes(detail)) ||
    (feature === 'FEAT-003' &&
      stage === 'bootstrap-response' &&
      event === 'response' &&
      bootstrapDetails.has(detail)) ||
    (feature === 'FEAT-004' &&
      stage === 'invitation-list-decode' &&
      event === 'response' &&
      ['http-2xx', 'http-other', ...[...httpStatuses].map((status) => `http-${status}`)].includes(
        detail,
      )) ||
    staleObservation ||
    (['enter', 'passed'].includes(event) && detail === undefined) ||
    (event === 'failed' && failureDetails.has(detail)) ||
    (event === 'response' && responseDetails.has(detail)) ||
    (event === 'retry' && ['http-502', 'http-503'].includes(detail));
  if (!stages.get(feature)?.has(stage) || !validEvent) {
    throw new Error('Unsupported fixture diagnostic.');
  }
  return `${feature} runtime diagnostic: stage=${stage} event=${event}${detail === undefined ? '' : ` detail=${detail}`}.`;
}

export function fixtureDiagnosticLines(feature, output) {
  if (typeof output !== 'string') return [];
  return output.split(/\r?\n/).filter((line) => {
    const match =
      /^(FEAT-\d{3}B?) runtime diagnostic: stage=([a-z0-9-]+) event=([a-z]+)(?: detail=([a-z0-9-]+))?\.$/.exec(
        line,
      );
    if (!match || match[1] !== feature) return false;
    try {
      return fixtureDiagnostic(...match.slice(1)) === line;
    } catch {
      return false;
    }
  });
}

function failureDetail(error) {
  if (['AuthApiError', 'AuthRetryableFetchError', 'AuthUnknownError'].includes(error?.name)) {
    if (Number.isInteger(error.status) && error.status >= 400 && error.status <= 599)
      return httpStatuses.has(error.status) ? `http-${error.status}` : 'http-other';
    if (error.name === 'AuthRetryableFetchError' && error.status === 0) return 'transport-failed';
    if (error.name === 'AuthUnknownError' && error.originalError?.name === 'SyntaxError')
      return 'response-decoding-failed';
  }
  if (error?.name === 'AssertionError') {
    if (Number.isInteger(error.actual) && error.actual >= 400 && error.actual <= 599) {
      return httpStatuses.has(error.actual) ? `http-${error.actual}` : 'http-other';
    }
    return 'assertion';
  }
  if (error?.name === 'TimeoutError') return 'timeout';
  if (error?.name === 'SyntaxError') return 'response-decoding-failed';
  return 'unclassified';
}

function responseDetail(feature, response, payload) {
  if (response.status === 502) return 'gateway-502';
  if (response.status === 503 && payload?.message === 'name resolution failed') {
    return 'proxy-name-resolution';
  }
  const namespace = {
    'FEAT-004': 'member_invitation',
    'FEAT-005': 'member_administration',
    'FEAT-006B': 'member_administration',
    'FEAT-007': 'aircraft_registry',
    'FEAT-007B': 'aircraft_documents',
  }[feature];
  for (const code of [
    'audit_failed',
    'service_unavailable',
    'storage_unavailable',
    'scan_failed',
    'scan_unavailable',
  ]) {
    if (payload?.error?.code === `${namespace}.${code}`) return code.replaceAll('_', '-');
  }
  return 'unknown-server-response';
}

export function createFixtureDiagnostics(
  feature,
  {
    enabled = process.env.FLYEYE_RUNTIME_DIAGNOSTICS === '1',
    write = (line) => process.stdout.write(`${line}\n`),
  } = {},
) {
  let currentStage;
  const emit = (stage, event, detail) => {
    const line = fixtureDiagnostic(feature, stage, event, detail);
    if (enabled) write(line);
  };
  const pass = () => {
    if (currentStage) emit(currentStage, 'passed');
    currentStage = undefined;
  };
  return {
    enter(stage) {
      pass();
      currentStage = stage;
      emit(stage, 'enter');
    },
    pass,
    fail(error, detail = failureDetail(error)) {
      if (currentStage) emit(currentStage, 'failed', detail);
      currentStage = undefined;
    },
    retry(status) {
      if (currentStage) emit(currentStage, 'retry', `http-${status}`);
    },
    async readResponse(response) {
      let payload;
      try {
        payload = await response.json();
        return { response, payload };
      } finally {
        if (response.status >= 500 && currentStage) {
          emit(currentStage, 'response', responseDetail(feature, response, payload));
        }
      }
    },
    async run(stage, operation) {
      emit(stage, 'enter');
      try {
        const result = await operation();
        emit(stage, 'passed');
        return result;
      } catch (error) {
        emit(stage, 'failed', failureDetail(error));
        throw error;
      }
    },
  };
}
