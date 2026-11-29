import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { credentialOwnerHandler } from '../../supabase/functions/credential-owner/handler.ts';
import { currentTotp } from '../lib/no-send-runtime-client.mjs';
import { proveOwnerBrowser } from './credential-owner-browser.mjs';
import { passwordTransportMarker, requireStatus } from './credential-checkpoint-log.mjs';
import { observeDevToolsFailure } from './credential-password-devtools.mjs';
import { withProofStorage } from './credential-proof-storage.mjs';
import { syntheticSample } from '../../src/features/credentials/owner-gateway.ts';

export function authorizedMetadata(result, school, member, expectedApplicability = 'trainee') {
  return (
    result?.decision === 'credential_workspace' &&
    result.organizationId === school &&
    result.hasMore === false &&
    result.members?.length === 1 &&
    result.members[0].membershipId === member &&
    (expectedApplicability === 'trainee' || expectedApplicability === 'both') &&
    result.members[0].applicability === expectedApplicability
  );
}
// Correlate by Playwright Request identity. Observe only the checkpoint's first password POST.
export async function observePasswordPost(page, apiOrigin, mark, click) {
  const endpoint = apiOrigin + '/auth/v1/token?grant_type=password';
  const devTools = await observeDevToolsFailure(page, endpoint);
  let multiplePosts = false;
  let first,
    headers,
    transportFailed = false,
    active = true;
  const dispatch = (req) => {
    if (req.method() === 'POST' && req.url() === endpoint) {
      if (first) {
        multiplePosts = true;
        return;
      }
      first = req;
      mark('password-request-dispatched');
    }
  };
  const failed = (req) => {
    if (first && req === first && !headers && !transportFailed) {
      transportFailed = true;
      mark('password-transport-failed-before-headers');
      mark(passwordTransportMarker(req));
    }
  };
  page.on('request', dispatch);
  page.on('requestfailed', failed);
  try {
    const wait = page
      .waitForResponse((response) => {
        if (!active || !first || response.request() !== first) return false;
        headers = true;
        const status = response.status();
        mark(
          status >= 200 && status < 300
            ? 'password-headers-2xx'
            : status >= 400 && status < 500
              ? 'password-headers-4xx'
              : status >= 500 && status < 600
                ? 'password-headers-5xx'
                : 'password-headers-other',
        );
        return true;
      })
      .catch((error) => {
        if (active && error?.name === 'TimeoutError')
          mark(
            transportFailed
              ? 'password-ended-with-transport-failure'
              : first
                ? 'password-timeout-before-headers'
                : 'password-timeout-before-dispatch',
          );
        throw error;
      });
    mark('password-click-start');
    const [response] = await Promise.all([
      wait,
      click().then(
        () => {
          if (active) mark('password-click-complete');
        },
        (error) => {
          if (active) mark('password-click-failed');
          throw error;
        },
      ),
    ]);
    return response;
  } finally {
    active = false;
    page.off('request', dispatch);
    page.off('requestfailed', failed);
    if (transportFailed) mark(multiplePosts ? 'password-devtools-unknown' : devTools.result());
    await devTools.close();
  }
}
export async function checkpoint({
  replacement = false,
  elp = false,
  elpLifecycle = false,
  elpDeclaration = false,
  ntc = false,
  ntcLifecycle = false,
  medical = false,
  medicalLifecycle = false,
  auth,
  email,
  password,
  actor,
  school,
  member,
  status,
  sql,
  ownership,
  bundle,
  mark,
}) {
  const origin = 'http://127.0.0.1:58329';
  // Prepare a verified synthetic authenticator only. No setup token crosses into Chromium.
  mark('factor-setup');
  const setup = await auth('POST', '/token?grant_type=password', { email, password });
  const factor = await auth(
    'POST',
    '/factors',
    { factor_type: 'totp', friendly_name: 'Synthetic checkpoint' },
    setup.access_token,
  );
  const challenge = await auth(
    'POST',
    '/factors/' + factor.id + '/challenge',
    {},
    setup.access_token,
  );
  const firstCode = currentTotp(factor.totp.secret);
  await auth(
    'POST',
    '/factors/' + factor.id + '/verify',
    { challenge_id: challenge.id, code: firstCode },
    setup.access_token,
  );
  const service = createClient(status.API_URL, status.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const invoke = credentialOwnerHandler({
    supabaseUrl: status.API_URL,
    supabasePublishableKey: status.ANON_KEY,
    supabaseServiceRoleKey: status.SERVICE_ROLE_KEY,
    allowedOrigin: origin,
  });
  mark('schema-readiness');
  sql(
    `update public.organization_member_profiles set credential_applicability='trainee' where membership_id='${member}'; notify pgrst,'reload schema';`,
  );
  let ready = false;
  for (let i = 0; i < 20; i++) {
    const { error } = await service.rpc('credential_owner_submission', {
      p_actor: actor,
      p_session: randomUUID(),
      p_mfa: false,
      p_school: school,
      p_member: member,
      p_token_exp: Math.floor(Date.now() / 1000) + 60,
      p_action: 'status',
      p_version: null,
      p_details: null,
    });
    if (!error) {
      ready = true;
      break;
    }
    if (error.code !== 'PGRST202') break;
    await delay(250);
  }
  assert.ok(ready);
  mark('storage-setup');
  await withProofStorage(status, ownership, async () => {
    mark('approved-control');
    const prior = randomUUID(),
      key = school + '/' + member + '/' + prior + '.png';
    const { error } = await service.storage
      .from('credential-synthetic')
      .upload(key, Buffer.from(syntheticSample, 'base64'), {
        contentType: 'image/png',
        upsert: false,
      });
    assert.ok(!error);
    sql(`insert into credential_private.versions(id,organization_id,membership_id,category,state,license_type,license_number,issued_on,no_expiry,object_key,submitted_by,operation_id,evidence_sha256)
      values('${prior}','${school}','${member}','mother_license','approved','SPL','previous','2024-01-01',true,'${key}','${actor}',gen_random_uuid(),'b75368e414a64c223ffb18fef090a45ff203704613e11bdb922757ac5b00ee06')`);
    async function stageControlEvidence() {
      const id = randomUUID(),
        elpKey = school + '/' + member + '/' + id + '.png';
      const upload = await service.storage
        .from('credential-synthetic')
        .upload(elpKey, Buffer.from(syntheticSample, 'base64'), {
          contentType: 'image/png',
          upsert: false,
        });
      assert.ok(!upload.error);
      return { id, key: elpKey };
    }
    async function seedApprovedElp() {
      const { id, key: elpKey } = await stageControlEvidence();
      sql(`insert into credential_private.versions(id,organization_id,membership_id,category,state,issued_on,expires_on,no_expiry,elp_level,object_key,submitted_by,operation_id,evidence_sha256)
        select '${id}',organization_id,membership_id,'elp','approved','2020-01-01','2023-12-31',false,4,'${elpKey}',submitted_by,gen_random_uuid(),evidence_sha256 from credential_private.versions where id='${prior}'`);
    }
    if (elpLifecycle) await seedApprovedElp();
    const approved = () =>
      sql(
        `select to_jsonb(v)::text from credential_private.versions v where id='${prior}' and state='approved'`,
      );
    if (replacement)
      sql(
        `update credential_private.versions set no_expiry=false,expires_on='2028-12-31' where id='${prior}'`,
      );
    const initial = approved();
    assert.ok(initial);
    async function login(page, expectedApplicability) {
      mark('browser-password');
      const mail = page.getByLabel('Email address');
      const pass = page.getByLabel('Password', { exact: true });
      const signIn = page.getByRole('button', { name: 'Sign in securely' });
      mark('password-fill-email');
      await mail.fill(email);
      mark('password-fill-password');
      await pass.fill(password);
      const signed = await observePasswordPost(page, status.API_URL, mark, () => signIn.click());
      mark('password-check-status');
      requireStatus(signed.status(), 200);
      mark('password-owner-identity');
      assert.ok((await signed.json()).user?.id === actor);
      mark('browser-password-passed');
      const input = page.getByLabel('Verification code');
      await input.waitFor();
      // Use a new full TOTP period after enrollment; never retry a rejected challenge.
      await delay(30100 - (Date.now() % 30000));
      const code = currentTotp(factor.totp.secret);
      assert.ok(code !== firstCode);
      await input.fill(code);
      mark('browser-totp');
      const metadata = page.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          r.url() === status.API_URL + '/functions/v1/member-administration' &&
          r.request().postDataJSON()?.action === 'my_credentials',
      );
      // Observe the first metadata call even when it finishes before the page becomes idle.
      // Attach rejection handling immediately; a failed MFA remains the first failing boundary.
      void metadata.catch(() => {});
      const [verified] = await Promise.all([
        page.waitForResponse(
          (r) =>
            r.request().method() === 'POST' &&
            r.url() === status.API_URL + '/auth/v1/factors/' + factor.id + '/verify',
        ),
        page.getByRole('button', { name: 'Verify and continue' }).click(),
      ]);
      requireStatus(verified.status(), 200);
      mark('browser-totp-passed');
      mark('first-owner-metadata');
      const response = await metadata;
      requireStatus(response.status(), 200);
      mark('metadata-school-owner');
      assert.ok(authorizedMetadata(await response.json(), school, member, expectedApplicability));
      mark('first-owner-metadata-passed');
    }
    const replacementProof = replacement
      ? (await import('./credential-replacement-proof.mjs')).replacementProof({
          apiUrl: status.API_URL,
          invoke,
          origin,
          sql,
          school,
          member,
          actor,
          mark,
        })
      : undefined;
    await proveOwnerBrowser({
      status,
      school,
      member,
      origin,
      invoke,
      login,
      bundle,
      mark,
      replacementProof,
      maxReloads: medicalLifecycle ? 2 : 1,
      categoryProof: medical
        ? (page, reloadAndLogin) =>
            (medicalLifecycle
              ? import('./credential-ntc-lifecycle-proof.mjs')
              : import('./credential-medical-proof.mjs')
            ).then(async ({ proveMedical }) => {
              await proveMedical({
                page,
                reloadAndLogin,
                school,
                member,
                actor,
                sql,
                mark,
                stageControlEvidence,
                origin,
                invoke,
                apiUrl: status.API_URL,
                bucket: service.storage.from('credential-synthetic'),
              });
              if (medicalLifecycle) {
                mark('instructor-evidence');
                const { proveInstructorEvidence } =
                  await import('./credential-instructor-evidence-proof.mjs');
                await proveInstructorEvidence({
                  page,
                  reloadAndLogin,
                  setApplicability(kind) {
                    assert(['both', 'instructor', 'trainee'].includes(kind));
                    const fiHistory = () =>
                      sql(`select jsonb_build_array(to_jsonb(v),
                        (select jsonb_agg(to_jsonb(e) order by e.id) from credential_private.events e
                         where e.organization_id=v.organization_id and e.version_id=v.id))::text
                        from credential_private.versions v where v.organization_id='${school}'
                        and v.membership_id='${member}' and v.category='fi' and v.state='pending'`);
                    const before = kind === 'trainee' ? fiHistory() : null;
                    if (before !== null) {
                      const [, events] = JSON.parse(before);
                      assert.ok(
                        events?.some(
                          (event) => event.event === 'submitted' && event.actor_id === actor,
                        ),
                      );
                    }
                    sql(
                      `update public.organization_member_profiles set credential_applicability='${kind}' where organization_id='${school}' and membership_id='${member}'`,
                    );
                    if (kind === 'trainee') assert.ok(before && fiHistory() === before);
                  },
                });
                mark('instructor-evidence-passed');
              }
            })
        : ntc
          ? (page, reloadAndLogin) =>
              (ntcLifecycle
                ? import('./credential-ntc-lifecycle-proof.mjs')
                : import('./credential-ntc-proof.mjs')
              ).then(({ proveNtc }) =>
                proveNtc({
                  page,
                  school,
                  member,
                  actor,
                  origin,
                  invoke,
                  sql,
                  mark,
                  apiUrl: status.API_URL,
                  stageControlEvidence,
                  seedApprovedElp,
                  reloadAndLogin,
                  bucket: service.storage.from('credential-synthetic'),
                }),
              )
          : elp
            ? (page) =>
                (elpDeclaration
                  ? import('./credential-elp-declaration-proof.mjs')
                  : elpLifecycle
                    ? import('./credential-elp-lifecycle-proof.mjs')
                    : import('./credential-elp-proof.mjs')
                ).then(({ proveElp }) =>
                  proveElp({
                    page,
                    sql,
                    school,
                    member,
                    actor,
                    mark,
                    origin,
                    invoke,
                    apiUrl: status.API_URL,
                    seedApprovedElp,
                  }),
                )
            : undefined,
    });
    if (medical || ntc || elp) {
      assert.equal(approved(), initial);
      mark(
        medical
          ? 'medical-invariants-passed'
          : ntc
            ? 'ntc-invariants-passed'
            : 'elp-invariants-passed',
      );
      return;
    }
    if (replacement) {
      assert.equal(approved(), initial);
      mark('replacement-invariants-passed');
      return;
    }
    mark('single-pending-version');
    assert.equal(
      sql("select count(*) from credential_private.versions where state='pending'"),
      '1',
    );
    mark('pending-owner-and-license');
    assert.equal(
      sql(
        `select count(*) from credential_private.versions where state='pending' and organization_id='${school}' and membership_id='${member}' and submitted_by='${actor}' and category='mother_license' and license_number='001-SYN'`,
      ),
      '1',
    );
    mark('approved-record-unchanged');
    assert.ok(approved() === initial);
    mark('private-preview-audit');
    assert.equal(
      sql(`select count(*) from credential_private.events e
        join credential_private.versions v on v.id=e.version_id and v.organization_id=e.organization_id
        join storage.buckets b on b.id='credential-synthetic' and not b.public
        where e.event='evidence_served' and e.actor_id='${actor}' and e.organization_id='${school}'
          and v.membership_id='${member}' and v.state='pending'`),
      '1',
    );
    mark('persisted-versions-passed');
  });
}
