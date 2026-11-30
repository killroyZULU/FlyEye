import { fixtureDiagnostic } from './fixture-diagnostics.mjs';
import { isLocalStaleTarget } from './local-stale-target.mjs';
import {
  collectGatewayDiagnostics,
  gatewayResponseDetails,
} from './onboarding-gateway-diagnostics.mjs';

const applicationCodes = new Map([
  ['auth.limiter_unavailable', 'bootstrap-limiter-unavailable'],
  ['auth.factor_inventory_unavailable', 'bootstrap-factor-inventory-unavailable'],
  ['auth.audit_unavailable', 'bootstrap-audit-unavailable'],
  ['auth.access_context_unavailable', 'bootstrap-access-context-unavailable'],
]);

// Read only an already received error response. No new request or retry.
async function responseDetails(response, forbidden = false) {
  const unavailable = (detail) => ({ details: [forbidden ? 'bootstrap-403-unknown' : detail] });
  if (!response) return unavailable('bootstrap-response-missing');
  let timer;
  try {
    const body = await Promise.race([
      response.body(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Diagnostic read expired.')), 1000);
      }),
    ]);
    // Playwright returns a complete buffer; bound parsing, not browser buffering.
    if (body.byteLength > 8192) return unavailable('bootstrap-response-oversize');
    const payload = JSON.parse(body.toString('utf8'));
    if (forbidden) {
      // The pinned handler sends JSON.stringify bytes. A lossy parse (e.g. duplicate
      // error codes or invalid UTF-8) cannot support a positive classification.
      if (!body.equals(Buffer.from(JSON.stringify(payload))))
        return unavailable('bootstrap-response-unreadable');
      if (payload && !Object.hasOwn(payload, 'code') && !Object.hasOwn(payload, 'message')) {
        switch (payload.error?.code) {
          case 'auth.origin_denied':
            return { details: ['bootstrap-403-origin-denied'] };
          case 'auth.authentication_method_not_allowed':
            return { details: ['bootstrap-403-authentication-method-not-allowed'] };
        }
      }
      return unavailable('bootstrap-response-unreadable');
    }
    const application = applicationCodes.get(payload?.error?.code);
    // The handler wraps errors under "error". A top-level provider-style envelope
    // can conflict with its trace, but cannot prove which upstream produced the 500.
    const providerEnvelope =
      typeof payload?.code === 'string' || typeof payload?.message === 'string';
    const details = application
      ? [application]
      : gatewayResponseDetails({ headers: { get: (name) => response.headers()[name] } }, payload);
    return { details, providerEnvelope, application };
  } catch {
    return unavailable('bootstrap-response-unreadable');
  } finally {
    clearTimeout(timer);
  }
}

function bootstrap500Source(unique, trace, response) {
  if (unique !== true || response?.providerEnvelope) return 'unknown';
  if (trace === 'bootstrap-trace-handler-500') return 'handler-returned-500';
  if (trace === 'bootstrap-trace-handler-threw' && !response?.application) return 'handler-threw';
  return 'unknown';
}

export async function reportBootstrapFailure({
  response,
  since,
  projectId,
  report,
  traceDetail,
  uniqueBootstrap500,
  forbiddenResponse,
  localStaleTarget,
  ci = process.env.CI,
  githubActions = process.env.GITHUB_ACTIONS,
  collect = collectGatewayDiagnostics,
}) {
  const inCi = ci === 'true' && githubActions === 'true';
  if (!inCi && !isLocalStaleTarget(localStaleTarget, projectId)) return;
  const emit = (stage, detail) => {
    try {
      fixtureDiagnostic('FEAT-003', stage, 'response', detail);
      report(stage, 'response', detail);
    } catch {
      // Never replace the original failure or prevent cleanup.
    }
  };
  if (traceDetail !== undefined || !inCi)
    emit('bootstrap-trace', traceDetail ?? 'bootstrap-trace-unknown');
  const evidenceResponse = inCi ? await responseDetails(response) : undefined;
  if (uniqueBootstrap500 !== undefined) {
    emit(
      'bootstrap-500-source',
      bootstrap500Source(uniqueBootstrap500, traceDetail, evidenceResponse),
    );
  }
  // Local approval covers only the private fixture trace, not provider-log collection.
  if (!inCi) return;
  if (forbiddenResponse !== undefined) {
    // A conflicting terminal trace makes even a recognizable body inconclusive.
    const consistent =
      !traceDetail ||
      traceDetail === 'bootstrap-trace-unknown' ||
      traceDetail === 'bootstrap-trace-handler-non503';
    const forbidden = await responseDetails(consistent ? forbiddenResponse : null, true);
    for (const detail of forbidden.details) emit('bootstrap-response', detail);
  }
  if (response || forbiddenResponse === undefined)
    for (const detail of evidenceResponse.details) emit('bootstrap-response', detail);
  let evidence;
  try {
    evidence = collect({ projectId, since, ci, githubActions });
  } catch {
    evidence = [];
  }
  for (const stage of ['gateway-log', 'worker-log']) {
    const entry = evidence.find((value) => value.stage === stage);
    for (const detail of entry?.details ?? ['diagnostic-unavailable']) emit(stage, detail);
  }
}
