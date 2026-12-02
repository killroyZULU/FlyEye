import https from 'node:https';
import { z } from 'zod';
import { feat003StagingTarget as target } from '../../config/feat-003-staging-target.mjs';
import { readFirstRunPlan } from './p4-first-run-plan.mjs';

const adminEmail = 'admin@school.invalid';
const endpoint = target.apiOrigin + '/auth/v1/admin/users';
const maxResponseBytes = 262144;
const timestamp = z.iso.datetime({ offset: true });
const userRecord = z.object({
  id: z.uuidv4(),
  email: z.literal(adminEmail),
  role: z.literal('authenticated'),
  aud: z.literal('authenticated'),
  is_super_admin: z.literal(false).optional(),
  email_confirmed_at: timestamp,
  is_anonymous: z.literal(false),
  banned_until: timestamp.nullish(),
  deleted_at: z.null().optional(),
  app_metadata: z.object({ flyeye_fixture_create_operation: z.uuidv4() }),
  factors: z.tuple([]).optional(),
});

function reject() {
  throw new Error('First-run Auth outcome unverified. Preserve the private journal.');
}

function privateHeaders(credentials) {
  if (credentials.projectRef !== target.projectRef || credentials.apiOrigin !== target.apiOrigin)
    reject();
  const key = credentials.serviceRoleKey;
  if (typeof key !== 'string' || key.length > 8192) reject();
  // The gateway consumes new secret keys as apikey; legacy service-role JWTs use both headers.
  if (/^sb_secret_[A-Za-z0-9_-]+$/u.test(key)) return { apikey: key };
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(key)) reject();
  const claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
  if (claims.ref !== target.projectRef || claims.role !== 'service_role') reject();
  return { apikey: key, authorization: 'Bearer ' + key };
}

async function request(url, headers, body) {
  const writing = body !== undefined;
  const response = await new Promise((resolve, fail) => {
    // Native HTTPS makes one direct request. No proxy selection, redirects, pooled agent or replay.
    const req = https.request(
      url,
      {
        method: writing ? 'POST' : 'GET',
        headers: writing ? { ...headers, 'content-type': 'application/json' } : headers,
        agent: false,
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(10000),
      },
      resolve,
    );
    req.once('error', fail);
    req.end(body);
  });
  try {
    if (response.statusCode !== 200 && !(writing && response.statusCode === 201)) reject();
    const parts = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.byteLength;
      if (size > maxResponseBytes) reject();
      if (!writing) parts.push(chunk);
    }
    if (!response.complete) reject();
    if (!writing)
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)));
  } finally {
    response.destroy();
  }
}

// The caller holds the same private journal lock and checks current target, no-send and intent
// before and after credential loading. The successful POST never proves the user's identity.
export function createFirstRunAuthPort({
  input,
  selection,
  checkBoundary,
  loadCredentials,
  loadPassword,
}) {
  if (![checkBoundary, loadCredentials, loadPassword].every((port) => typeof port === 'function'))
    reject();
  let plan;
  try {
    plan = readFirstRunPlan(input, selection);
  } catch {
    reject();
  }
  const authId = plan.grant.eligibleUserId;
  const authOperationId = plan.adminOperationId;
  if (authOperationId === authId) reject();
  const owner = Object.freeze({ authId, authOperationId });
  let attempted = false;

  async function authorize(intent, action) {
    if (
      intent.authId !== authId ||
      intent.authOperationId !== authOperationId ||
      (await checkBoundary(owner, action)) !== true
    )
      reject();
  }
  return Object.freeze({
    async create(intent) {
      try {
        // Reserve before any await so concurrent callers cannot dispatch two creates.
        if (attempted) reject();
        attempted = true;
        await authorize(intent, 'create');
        const headers = privateHeaders(await loadCredentials());
        const password = await loadPassword();
        if (
          typeof password !== 'string' ||
          password.length < 15 ||
          Buffer.byteLength(password) > 1024
        )
          reject();
        const body = JSON.stringify({
          id: authId,
          email: adminEmail,
          password,
          email_confirm: true,
          app_metadata: { flyeye_fixture_create_operation: authOperationId },
        });
        await authorize(intent, 'create');
        await request(endpoint, headers, body);
      } catch {
        reject();
      }
    },
    async verify(intent) {
      try {
        await authorize(intent, 'verify');
        const headers = privateHeaders(await loadCredentials());
        await authorize(intent, 'verify');
        const url = endpoint + '/' + authId;
        const user = userRecord.parse(await request(url, headers));
        const now = Date.now();
        if (
          user.id !== authId ||
          user.app_metadata.flyeye_fixture_create_operation !== authOperationId ||
          Date.parse(user.email_confirmed_at) > now ||
          (user.banned_until && Date.parse(user.banned_until) > now)
        )
          reject();
        // GoTrue may omit an empty factors field. In that case require its exact-subject list.
        if (!user.factors) {
          await authorize(intent, 'verify');
          z.tuple([]).parse(await request(url + '/factors', headers));
        }
        return true;
      } catch {
        reject();
      }
    },
  });
}
