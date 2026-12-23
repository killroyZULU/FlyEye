import {
  reviewerOptions,
  reviewMembers,
  mockReview,
  checkReview,
} from './lib/credential-review-browser.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { on } from 'node:events';
import process from 'node:process';
import { stripVTControlCharacters } from 'node:util';

import { browserOrigin, browserPort } from './lib/e2e-target.mjs';
import { chromium } from '@playwright/test';
import { checkMemberMfaVerification } from './lib/member-mfa-verification-browser.mjs';
import { startProductionBrowserServer } from './lib/production-browser-server.mjs';
import { checkDeferredScreens } from './lib/deferred-screen-browser.mjs';
import { checkDeferredAircraftGateways } from './lib/deferred-aircraft-gateway-browser.mjs';
import { checkSignInFoundation } from './lib/sign-in-foundation-browser.mjs';
import { checkHeaderNavigation } from './lib/header-navigation-browser.mjs';
import { checkProfileFoundation } from './lib/profile-foundation-browser.mjs';
import { checkSecurityFoundation } from './lib/security-foundation-browser.mjs';
import { checkAircraftListFoundation } from './lib/aircraft-list-foundation-browser.mjs';

import {
  checkCompletedRecoveryNavigation,
  checkUnverifiedRecoveryNavigation,
} from './lib/recovery-browser-navigation.mjs';

const projectEnvironment = {
  ...process.env,
  VITE_SUPABASE_URL: 'http://127.0.0.1:55321',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
};

const reviewerDemo = process.argv.includes('--reviewer-demo');
const demo = reviewerDemo || process.argv.includes('--demo');
if (demo) {
  if (process.env.CI || process.argv.length !== 3)
    throw new Error('Run the local demo on its own outside CI.');
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const revision = git('rev-parse', 'HEAD');
  const dirty = git('status', '--porcelain') ? ' (local changes)' : '';
  console.log(`FlyEye demo: ${process.cwd()} @ ${revision}${dirty}`);
}

const production =
  demo || process.argv.includes('--production')
    ? await startProductionBrowserServer(projectEnvironment)
    : undefined;
const viteProcess =
  production?.child ??
  spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', browserPort, '--strictPort'],
    {
      env: projectEnvironment,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

const studentContext = {
  memberships: [
    {
      membershipId: '10000000-0000-4000-8000-000000000001',
      organizationId: '20000000-0000-4000-8000-000000000001',
      organizationName: 'Synthetic Flight School',
      role: 'student_pilot',
      roleLabel: 'Student Pilot',
      workspacePermission: 'portal.student.access',
      permissions: ['portal.student.access', 'aircraft.document.status.read'],
      membershipVersion: 1,
      requiredAssuranceLevel: 'aal1',
      accessStatus: 'granted',
    },
  ],
  correlationId: '30000000-0000-4000-8000-000000000001',
  decision: 'granted',
  currentAssuranceLevel: 'aal1',
  selectedOrganizationId: null,
  organizationIds: ['20000000-0000-4000-8000-000000000001'],
};

const adminContext = {
  ...studentContext,
  memberships: [
    {
      ...studentContext.memberships[0],
      role: 'admin',
      roleLabel: 'Organization Admin',
      workspacePermission: 'portal.admin.access',
      permissions: [
        'portal.admin.access',
        'aircraft.record.read',
        'aircraft.record.manage',
        'aircraft.document.status.read',
        'aircraft.document.read',
        'aircraft.document.notification.read',
        'aircraft.document.manage',
        'aircraft.document.category.manage',
        'aircraft.document.attachment.read',
        'membership.invitation.manage',
        'membership.member.review',
        'membership.member.manage_status',
        'membership.role.assign',
      ],
      requiredAssuranceLevel: 'aal2',
    },
  ],
  currentAssuranceLevel: 'aal2',
};

const targetMember = {
  membershipId: '10000000-0000-4000-8000-000000000002',
  displayName: 'Synthetic Member',
  email: 'member@example.test',
  roleCode: 'student_pilot',
  roleLabel: 'Student Pilot',
  status: 'active',
  membershipVersion: 1,
  profileVersion: 1,
  profileComplete: true,
  createdAt: '2026-08-11T00:00:00Z',
};

function base64Url(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

const accessToken = `${base64Url({ alg: 'none', typ: 'JWT' })}.${base64Url({
  sub: '40000000-0000-4000-8000-000000000001',
  role: 'authenticated',
  aal: 'aal1',
  exp: Math.floor(Date.now() / 1000) + 3600,
})}.synthetic-signature`;

async function waitForDemoListener() {
  // Wait for our strict-port child to bind before sending any HTTP request.
  // Never print raw subprocess output or probe a listener that won the bind.
  let output = '';
  const options = { close: ['end', 'close'], signal: AbortSignal.timeout(15_000) };
  for await (const [chunk] of on(viteProcess.stdout, 'data', options)) {
    output = (output + chunk).slice(-4096);
    if (stripVTControlCharacters(output).includes(`${browserOrigin}/`)) return;
  }
  throw new Error(`${browserOrigin} unavailable. Choose a free FLYEYE_E2E_PORT.`);
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      if (viteProcess.exitCode !== null || viteProcess.signalCode !== null) break;
      const response = await fetch(browserOrigin, { redirect: 'error' });
      if (response.ok && (!production || (await response.text()) === production.expectedIndex))
        return;
    } catch {
      // The bounded retry loop handles startup races.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('The FEAT-001 E2E server did not start within 15 seconds.');
}

async function mockSupabase(page, options = {}) {
  if (options.reviewer)
    await mockReview(
      page,
      studentContext.organizationIds[0],
      studentContext.memberships[0].membershipId,
    );
  let aircraftRecord;
  let documentCreated = false;
  await page.route('**/auth/v1/token?grant_type=password', async (route) => {
    if (options.invalid) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error_code: 'invalid_credentials',
          msg: 'Invalid login credentials',
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: accessToken,
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'synthetic-refresh-token',
        user: {
          id: '40000000-0000-4000-8000-000000000001',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'student@example.test',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
          identities: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      }),
    });
  });
  await page.route('**/functions/v1/auth-bootstrap', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        options.context ??
          (options.empty
            ? { ...studentContext, memberships: [], decision: 'denied', organizationIds: [] }
            : options.privilegedMissingMfa
              ? {
                  ...adminContext,
                  memberships: adminContext.memberships.map((membership) => ({
                    ...membership,
                    accessStatus: 'mfa_required',
                  })),
                  decision: 'mfa_required',
                  currentAssuranceLevel: 'aal1',
                }
              : options.admin
                ? adminContext
                : studentContext),
      ),
    });
  });
  await page.route('**/functions/v1/organization-admin-onboarding', async (route) => {
    const body = route.request().postDataJSON();
    assert.equal(body.action, 'status');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        grants: [],
        correlationId: '30000000-0000-4000-8000-000000000010',
      }),
    });
  });
  await page.route('**/functions/v1/member-mfa', async (route) => {
    const body = route.request().postDataJSON();
    assert.equal(body.action, 'status');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        decision: 'available',
        organizationId: studentContext.memberships[0].organizationId,
        organizationName: studentContext.memberships[0].organizationName,
        membershipId: studentContext.memberships[0].membershipId,
        ready: !options.privilegedMissingMfa,
        factorState: options.privilegedMissingMfa ? 'enrollment_required' : 'challenge_required',
        correlationId: '30000000-0000-4000-8000-000000000030',
      }),
    });
  });
  await page.route('**/functions/v1/member-administration', async (route) => {
    const body = route.request().postDataJSON();
    const correlationId = '30000000-0000-4000-8000-000000000020';
    const organizationId = '20000000-0000-4000-8000-000000000001';
    const ownMembershipId = '10000000-0000-4000-8000-000000000001';
    const ownProfile = {
      organizationId,
      organizationName: 'Synthetic Flight School',
      membershipId: ownMembershipId,
      displayName: body.action === 'update_profile' ? body.displayName : 'Synthetic Student',
      contactNumber: body.action === 'update_profile' ? body.contactNumber || null : null,
      email: 'student@example.test',
      roleCode: options.admin ? 'admin' : 'student_pilot',
      roleLabel: options.admin ? 'Organization Admin' : 'Student Pilot',
      status: 'active',
      version: body.action === 'update_profile' ? 2 : 1,
      complete: true,
    };
    const responses = {
      list: {
        decision: 'listed',
        organizationId,
        members: [targetMember],
        correlationId,
      },
      detail: {
        decision: 'found',
        organizationId,
        member: {
          ...targetMember,
          contactNumber: '+63 900 000 0000',
          statusReasonOptions: [
            {
              action: 'suspend',
              code: 'temporary_access_hold',
              label: 'Temporary access hold',
            },
            {
              action: 'suspend',
              code: 'administrative_review',
              label: 'Administrative review',
            },
            { action: 'revoke', code: 'membership_ended', label: 'Membership ended' },
            {
              action: 'revoke',
              code: 'membership_created_in_error',
              label: 'Membership created in error',
            },
          ],
          roleOptions: [
            { code: 'instructor_pilot', label: 'Instructor Pilot', requiresMfa: true },
            { code: 'admin', label: 'Organization Admin', requiresMfa: true },
          ],
          roleReasonOptions: [
            { code: 'responsibility_changed', label: 'Responsibility changed' },
            { code: 'assignment_corrected', label: 'Assignment corrected' },
          ],
          updatedAt: '2026-08-11T00:00:00Z',
        },
        correlationId,
      },
      my_credentials: {
        decision: 'credential_workspace',
        organizationId,
        correlationId,
        hasMore: false,
        members: [
          {
            membershipId: ownMembershipId,
            displayName: 'Synthetic Student',
            applicability: 'both',
            version: 1,
          },
        ],
      },
      personnel_credentials: {
        decision: 'credential_workspace',
        organizationId,
        correlationId,
        hasMore: false,
        members: options.reviewer ? reviewMembers : [],
      },
      get_profile: { decision: 'found', profile: ownProfile, correlationId },
      update_profile: { decision: 'updated', profile: ownProfile, correlationId },
      suspend: {
        decision: 'suspended',
        membershipId: targetMember.membershipId,
        organizationId,
        status: 'suspended',
        roleCode: targetMember.roleCode,
        roleLabel: targetMember.roleLabel,
        version: 2,
        replayed: false,
        correlationId,
      },
      assign_role: {
        decision: 'changed',
        organizationId,
        membershipId: targetMember.membershipId,
        roleCode: 'instructor_pilot',
        roleLabel: 'Instructor Pilot',
        version: 2,
        replayed: false,
        correlationId,
      },
    };
    assert.ok(Object.hasOwn(responses, body.action));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(responses[body.action]),
    });
  });
  await page.route('**/functions/v1/aircraft-registry', async (route) => {
    const body = route.request().postDataJSON();
    const correlationId = '30000000-0000-4000-8000-000000000040';
    if (body.action === 'list') {
      const records =
        aircraftRecord && (body.includeArchived || aircraftRecord.registryState === 'tracked')
          ? [aircraftRecord]
          : [];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          decision: 'listed',
          records,
          page: body.page,
          pageSize: body.pageSize,
          hasNext: false,
          correlationId,
        }),
      });
      return;
    }
    const decisions = {
      create: 'created',
      update: 'updated',
      archive: 'archived',
      reactivate: 'reactivated',
    };
    assert.ok(Object.hasOwn(decisions, body.action));
    aircraftRecord = {
      id: aircraftRecord?.id ?? '50000000-0000-4000-8000-000000000001',
      registrationMark: body.registrationMark ?? aircraftRecord.registrationMark,
      manufacturer: body.manufacturer ?? aircraftRecord.manufacturer,
      model: body.model ?? aircraftRecord.model,
      registryState:
        body.action === 'archive'
          ? 'archived'
          : body.action === 'reactivate'
            ? 'tracked'
            : (aircraftRecord?.registryState ?? 'tracked'),
      version: (aircraftRecord?.version ?? 0) + 1,
      updatedAt: '2026-08-29T00:00:00Z',
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        decision: decisions[body.action],
        record: aircraftRecord,
        replayed: false,
        correlationId,
      }),
    });
  });
  await page.route('**/functions/v1/aircraft-documents', async (route) => {
    const body = route.request().postDataJSON();
    const correlationId = '30000000-0000-4000-8000-000000000050';
    const aircraftId = '50000000-0000-4000-8000-000000000001';
    const documentId = '60000000-0000-4000-8000-000000000001';
    const categories = [
      [
        '70000000-0000-4000-8000-000000000001',
        'airworthiness_certificate',
        'Airworthiness Certificate',
      ],
      [
        '70000000-0000-4000-8000-000000000002',
        'registration_certificate',
        'Registration Certificate',
      ],
      ['70000000-0000-4000-8000-000000000003', 'radio_station_license', 'Radio Station License'],
      ['70000000-0000-4000-8000-000000000004', 'weight_balance_data', 'Weight and Balance Data'],
      ['70000000-0000-4000-8000-000000000005', 'operating_handbook', 'Operating Handbook'],
      ['70000000-0000-4000-8000-000000000006', 'insurance', 'Insurance'],
    ];
    const responses = {
      aircraft_list: {
        decision: 'listed',
        aircraft: [{ id: aircraftId, label: 'RP-C7B1 · Synthetic Document Trainer' }],
        page: body.page,
        pageSize: body.pageSize,
        hasNext: false,
        correlationId,
      },
      status_list: {
        decision: 'listed',
        aircraft: { id: aircraftId, label: 'RP-C7B1 · Synthetic Document Trainer' },
        items: categories.map(([categoryId, categoryCode, categoryLabel], index) => ({
          categoryId,
          categoryCode,
          categoryLabel,
          categoryKind: 'system',
          ...(options.admin
            ? {
                categoryVersion: 1,
                requirementId: null,
                requirementVersion: null,
                documentId: documentCreated && index === 0 ? documentId : null,
                aggregateVersion: documentCreated && index === 0 ? 1 : null,
              }
            : {}),
          status: documentCreated && index === 0 ? 'valid' : 'missing',
          expirationDate: documentCreated && index === 0 ? '2027-09-02' : null,
          calculatedOn: '2026-09-02',
        })),
        availableCustomCategories: [],
        calculatedOn: '2026-09-02',
        correlationId,
      },
      notifications_list: {
        decision: 'listed',
        items: [],
        page: body.page,
        pageSize: body.pageSize,
        hasNext: false,
        correlationId,
      },
      create: {
        decision: 'created',
        documentId,
        aggregateVersion: 1,
        documentState: 'active',
        currentVersionId: '80000000-0000-4000-8000-000000000001',
        currentVersionNumber: 1,
        replayed: false,
        correlationId,
      },
    };
    assert.ok(Object.hasOwn(responses, body.action));
    if (body.action === 'create') documentCreated = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(responses[body.action]),
    });
  });
  await page.route('**/auth/v1/logout*', async (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/auth/v1/recover*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/auth/v1/verify*', async (route) => {
    const body = route.request().postDataJSON();
    assert.equal(body.type, 'recovery');
    assert.equal(body.token_hash, 'synthetic-recovery-token-hash-1234567890');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: accessToken,
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'synthetic-recovery-refresh-token',
        user: {
          id: '40000000-0000-4000-8000-000000000001',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'student@example.test',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
          identities: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      }),
    });
  });
  await page.route('**/auth/v1/user*', async (route) => {
    assert.ok(['GET', 'PUT'].includes(route.request().method()));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: '40000000-0000-4000-8000-000000000001',
        aud: 'authenticated',
        role: 'authenticated',
        email: 'student@example.test',
        email_confirmed_at: new Date().toISOString(),
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: {},
        identities: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    });
  });
}

async function fillLogin(page) {
  await page.getByLabel('Email address').fill('student@example.test');
  await page.getByLabel('Password', { exact: true }).fill('SyntheticPassword1!');
}

async function submitLogin(page) {
  await fillLogin(page);
  await page.getByRole('button', { name: 'Sign in securely' }).click();
}

async function runScenario(browser, viewport, scenario) {
  const page = await browser.newPage({ viewport });
  try {
    await page.addInitScript(() => localStorage.clear());
    await mockSupabase(page, scenario.options);
    await page.goto(
      scenario.name === 'recovery'
        ? `${browserOrigin}/auth/forgot-password`
        : scenario.name === 'invitation'
          ? `${browserOrigin}/auth/invitation?invitation=40000000-0000-4000-8000-000000000001&version=2#access_token=${encodeURIComponent(accessToken)}&refresh_token=synthetic-invitation-refresh-token&expires_in=3600&token_type=bearer&type=invite`
          : browserOrigin,
    );

    if (scenario.name === 'viewport') {
      for (const label of ['Email address', 'Password']) {
        const locator = page.getByLabel(label, { exact: label === 'Password' });
        await locator.waitFor();
        assert.equal(
          await locator.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= globalThis.innerHeight;
          }),
          true,
        );
      }
      return;
    }

    if (scenario.name === 'recovery') {
      await checkUnverifiedRecoveryNavigation(page);
      await page.goto(`${browserOrigin}/auth/forgot-password`);
      await page.getByLabel('Email address').fill('student@example.test');
      await page.getByRole('button', { name: 'Send recovery instructions' }).click();
      const acknowledgementHeading = page.getByRole('heading', {
        name: 'Recovery request received',
      });
      await acknowledgementHeading.waitFor();
      assert.equal(
        await acknowledgementHeading.evaluate(
          (element) => element === globalThis.document.activeElement,
        ),
        true,
      );
      await page.goto(
        `${browserOrigin}/auth/recovery?token_hash=synthetic-recovery-token-hash-1234567890`,
      );
      const confirmationHeading = page.getByRole('heading', {
        name: 'Continue password recovery?',
      });
      await confirmationHeading.waitFor();
      assert.equal(
        await confirmationHeading.evaluate(
          (element) => element === globalThis.document.activeElement,
        ),
        true,
      );
      assert.equal(new URL(page.url()).search, '');
      await page.getByRole('button', { name: 'Continue securely' }).click();
      const passwordHeading = page.getByRole('heading', { name: 'Protect your account' });
      await passwordHeading.waitFor();
      assert.equal(
        await passwordHeading.evaluate((element) => element === globalThis.document.activeElement),
        true,
      );
      await page.getByLabel('New password', { exact: true }).fill('a secure synthetic password');
      await page
        .getByLabel('Confirm new password', { exact: true })
        .fill('a secure synthetic password');
      await page.getByRole('button', { name: 'Change password and end sessions' }).click();
      const completeHeading = page.getByRole('heading', { name: 'Your password has changed' });
      await completeHeading.waitFor();
      assert.equal(
        await completeHeading.evaluate((element) => element === globalThis.document.activeElement),
        true,
      );
      for (const heading of [
        'Student dashboard',
        'Instructor dashboard',
        'Administration dashboard',
      ]) {
        assert.equal(await page.getByRole('heading', { name: heading }).count(), 0);
      }
      await checkCompletedRecoveryNavigation(page);
      return;
    }

    if (scenario.name === 'invitation') {
      const heading = page.getByRole('heading', { name: 'Review and accept' });
      await heading.waitFor();
      assert.equal(
        await heading.evaluate((element) => element === globalThis.document.activeElement),
        true,
      );
      assert.equal(new URL(page.url()).search, '');
      for (const locator of [
        page.getByLabel('FlyEye password'),
        page.getByRole('button', { name: 'Accept invitation' }),
      ]) {
        assert.equal(
          await locator.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= globalThis.innerHeight;
          }),
          true,
        );
      }
      return;
    }

    await submitLogin(page);
    if (scenario.name === 'student') {
      await page.getByRole('heading', { name: 'Student dashboard' }).waitFor();
      await page.getByRole('banner').getByText('Synthetic Flight School').waitFor();
      assert.equal(await page.getByText('Secure school access').count(), 0);
      assert.equal(await page.getByRole('navigation', { name: 'Primary navigation' }).count(), 1);
      assert.equal(
        await page.evaluate(
          () =>
            globalThis.document.documentElement.scrollWidth <=
            globalThis.document.documentElement.clientWidth,
        ),
        true,
      );
      await page.getByRole('button', { name: 'Sign out' }).click();
      await page.getByRole('heading', { name: 'Sign in to FlyEye' }).waitFor();
    } else if (scenario.name === 'invalid') {
      await page
        .getByText('The email or password is incorrect, or access is unavailable.')
        .waitFor();
      assert.equal(await page.getByText(/account does not exist/i).count(), 0);
    } else if (scenario.name === 'empty') {
      await page.getByRole('heading', { name: 'Your account is not assigned' }).waitFor();
      await page.getByRole('button', { name: 'Return to sign in' }).click();
    } else if (scenario.name === 'profile') {
      await page.getByRole('button', { name: 'My profile', exact: true }).click();
      await page.getByRole('heading', { name: 'My basic profile' }).waitFor();
      await page.getByLabel('Display name').fill('Updated Synthetic Student');
      await page.getByLabel('Contact number (optional)').fill('+63 917 000 0000');
      await page.getByRole('button', { name: 'Save profile' }).click();
      await page.getByText('Your organization profile was saved.').waitFor();
    } else if (scenario.name === 'security') {
      await page.getByRole('button', { name: 'Account security', exact: true }).click();
      const heading = page.getByRole('heading', { name: 'Authenticator is ready' });
      await heading.waitFor();
      assert.equal(
        await heading.evaluate((element) => element === globalThis.document.activeElement),
        true,
      );
      assert.equal(await page.getByText(/does not change your role/i).count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Return to workspace' }).count(), 1);
    } else if (scenario.name === 'privileged-security') {
      const heading = page.getByRole('heading', { name: 'Set up an authenticator' });
      await heading.waitFor();
      assert.equal(
        await heading.evaluate((element) => element === globalThis.document.activeElement),
        true,
      );
      assert.equal(await page.getByText(/does not change your role/i).count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Begin secure setup' }).count(), 1);
    } else if (scenario.name === 'credential-review') {
      await checkReview(page);
    } else if (scenario.name === 'credential-owner' || scenario.name === 'credential-personnel') {
      const owner = scenario.name === 'credential-owner';
      const title = owner ? 'My Credentials' : 'Personnel Credentials';
      const nav = page.getByRole('navigation', { name: 'Primary navigation' });
      await nav.getByRole('button', { name: title, exact: true }).click();
      await page.getByRole('heading', { name: title, exact: true }).waitFor();
      if (owner) {
        await page.getByText('No credentials on record.').waitFor();
        assert.equal(await nav.getByRole('button', { name: 'Personnel Credentials' }).count(), 0);
        await page.getByText('Ground instructor license (GI) — optional').waitFor();
      } else {
        await page.getByText('No personnel credentials on record.').waitFor();
      }
    } else if (scenario.name === 'members') {
      await page.getByRole('heading', { name: 'Administration dashboard' }).waitFor();
      await page.getByRole('button', { name: 'People', exact: true }).click();
      await page.getByRole('heading', { name: 'Organization members' }).waitFor();
      await page.getByRole('button', { name: /Synthetic Member/ }).click();
      await page.getByRole('button', { name: 'Change FlyEye role' }).click();
      await page.getByRole('heading', { name: "Replace this member's FlyEye role?" }).waitFor();
      await page.getByText(/does not verify aviation qualification/i).waitFor();
      await page.getByRole('button', { name: 'Confirm role change' }).click();
      await page.getByText('Role changed to Instructor Pilot successfully.').waitFor();
      await page.getByRole('button', { name: /Synthetic Member/ }).click();
      await page.getByRole('button', { name: 'suspend membership' }).click();
      await page.getByRole('heading', { name: 'suspend this membership?' }).waitFor();
      await page.getByRole('button', { name: 'Confirm suspend' }).click();
      await page.getByText('Membership suspended successfully.').waitFor();
    } else if (scenario.name === 'aircraft') {
      await page.getByRole('heading', { name: 'Administration dashboard' }).waitFor();
      await page
        .getByRole('navigation', { name: 'Primary navigation' })
        .getByRole('button', { name: 'Aircraft', exact: true })
        .click();
      await page.getByRole('heading', { name: 'Aircraft registry' }).waitFor();
      await page.getByText(/Tracked does not mean operationally available/i).waitFor();
      await page.getByRole('button', { name: 'Add aircraft' }).click();
      await page.getByLabel('Registration mark').fill('rp-c1234');
      await page.getByLabel('Manufacturer').fill('Synthetic Airframes');
      await page.getByLabel('Model').fill('Trainer One');
      await page.getByRole('button', { name: 'Save record' }).click();
      await page.getByText('RP-C1234', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Archive record' }).click();
      const confirmation = page.getByRole('heading', { name: 'Archive RP-C1234?' });
      await confirmation.waitFor();
      assert.equal(
        await confirmation.evaluate((element) => element === globalThis.document.activeElement),
        true,
      );
      await page.getByRole('button', { name: 'Confirm archive' }).click();
      await page.getByText('No Tracked aircraft records yet.').waitFor();
      await page.getByLabel('Include archived').check();
      await page.getByText('RP-C1234', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Reactivate record' }).click();
      await page.getByRole('button', { name: 'Confirm reactivate' }).click();
      await page.getByText('RP-C1234', { exact: true }).waitFor();
    } else if (scenario.name === 'documents-admin') {
      await page.getByRole('heading', { name: 'Administration dashboard' }).waitFor();
      await page
        .getByRole('navigation', { name: 'Primary navigation' })
        .getByRole('button', { name: 'Aircraft documents', exact: true })
        .click();
      await page.getByRole('heading', { name: 'Aircraft documents' }).waitFor();
      await page.getByText(/not an airworthiness or dispatch decision/i).waitFor();
      await page.getByRole('button', { name: 'Add document' }).first().click();
      await page.getByLabel('Document title').fill('Airworthiness Certificate');
      await page.getByLabel('Source or issuing authority').fill('Synthetic Authority');
      await page.getByLabel('Expiration date').fill('2027-09-02');
      await page.getByRole('button', { name: 'Add document' }).click();
      await page.getByText('Expires 2027-09-02', { exact: true }).waitFor();
    } else if (scenario.name === 'documents-student') {
      await page.getByRole('heading', { name: 'Student dashboard' }).waitFor();
      await page
        .getByRole('navigation', { name: 'Primary navigation' })
        .getByRole('button', { name: 'Aircraft documents', exact: true })
        .click();
      await page.getByRole('heading', { name: 'Aircraft documents' }).waitFor();
      await page.getByText('Airworthiness Certificate').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Add document' }).count(), 0);
      assert.equal(await page.getByText('Private attachment').count(), 0);
    }
  } finally {
    await page.close();
  }
}

function credentialContext(base, permissions) {
  return {
    ...base,
    memberships: base.memberships.map((member) => ({
      ...member,
      permissions: [...member.permissions, ...permissions],
    })),
  };
}
const scenarios = [
  { name: 'credential-review', options: reviewerOptions(studentContext) },
  {
    name: 'credential-owner',
    options: { context: credentialContext(studentContext, ['credential.own.read']) },
  },
  {
    name: 'credential-personnel',
    options: {
      admin: true,
      context: credentialContext(adminContext, [
        'credential.own.read',
        'credential.school.read',
        'credential.applicability.manage',
      ]),
    },
  },
  { name: 'student', options: {} },
  { name: 'invalid', options: { invalid: true } },
  { name: 'empty', options: { empty: true } },
  { name: 'viewport', options: {} },
  { name: 'recovery', options: {} },
  { name: 'invitation', options: {} },
  { name: 'profile', options: {} },
  { name: 'security', options: {} },
  { name: 'privileged-security', options: { privilegedMissingMfa: true } },
  { name: 'members', options: { admin: true } },
  { name: 'aircraft', options: { admin: true } },
  { name: 'documents-admin', options: { admin: true } },
  { name: 'documents-student', options: {} },
];
const headerOnly = process.argv.includes('--header-only');
const aircraftListOnly = process.argv.includes('--aircraft-list-only');
const profileOnly = process.argv.includes('--profile-only');
const securityOnly = process.argv.includes('--security-only');
const selectedScenarios =
  process.argv.includes('--deferred-only') ||
  headerOnly ||
  profileOnly ||
  securityOnly ||
  aircraftListOnly
    ? []
    : scenarios;
const viewports = [
  { name: 'desktop', size: { width: 1280, height: 720 } },
  { name: 'mobile', size: { width: 393, height: 851 } },
];

async function showDemo(browser) {
  const selected = scenarios.find(
    (scenario) => scenario.name === (reviewerDemo ? 'credential-review' : 'credential-owner'),
  );
  const page = await browser.newPage({ serviceWorkers: 'block' });
  // Page fixtures handle synthetic requests first. Block unmatched API calls.
  await page.context().route('**/*', (route) => {
    const request = route.request();
    return new URL(request.url()).origin === browserOrigin && request.method() === 'GET'
      ? route.continue()
      : route.abort();
  });
  await mockSupabase(page, selected.options);
  await page.goto(browserOrigin);
  await fillLogin(page);
  console.log(`Ready at ${browserOrigin} in the opened window only. Synthetic login filled.`);
  console.log(
    reviewerDemo
      ? 'Sign in securely → Personnel Credentials → Review queue → Compare submissions. Close the demo tab to stop.'
      : 'Sign in securely → My Credentials. Close the demo tab to stop.',
  );
  await page.waitForEvent('close', { timeout: 0 });
}

async function runBrowser() {
  if (demo) await waitForDemoListener();
  await waitForServer();
  const browser = await chromium.launch({
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    headless: !demo,
  });
  try {
    if (demo) return await showDemo(browser);
    if (
      !aircraftListOnly &&
      !headerOnly &&
      !profileOnly &&
      !process.argv.includes('--deferred-only')
    )
      await checkMemberMfaVerification(browser, mockSupabase, submitLogin);
    for (const viewport of viewports) {
      for (const scenario of selectedScenarios) {
        await runScenario(browser, viewport.size, scenario);
        process.stdout.write(`PASS ${viewport.name}: ${scenario.name}\n`);
      }
    }
    if (production && !aircraftListOnly && !headerOnly && !profileOnly && !securityOnly) {
      await checkDeferredScreens(browser, production.manifest, mockSupabase, submitLogin);
      await checkDeferredAircraftGateways(browser, production.manifest, mockSupabase, submitLogin);
    }
    if (!process.argv.includes('--deferred-only')) {
      if (!aircraftListOnly && !headerOnly && !profileOnly && !securityOnly)
        await checkSignInFoundation(browser, mockSupabase);
      if (!aircraftListOnly && !profileOnly && !securityOnly)
        await checkHeaderNavigation(browser, mockSupabase, submitLogin, {
          student: studentContext,
          admin: adminContext,
        });
      if (!aircraftListOnly && !headerOnly && !securityOnly)
        await checkProfileFoundation(browser, mockSupabase, submitLogin);
      if (!aircraftListOnly && !headerOnly && !profileOnly)
        await checkSecurityFoundation(browser, mockSupabase, submitLogin);
      if (!headerOnly && !profileOnly && !securityOnly)
        await checkAircraftListFoundation(browser, mockSupabase, submitLogin);
    }
  } finally {
    await browser.close();
  }
  assert.equal(viteProcess.exitCode, null, 'Candidate server exited during E2E.');
  assert.equal(viteProcess.signalCode, null, 'Candidate server stopped during E2E.');
  process.stdout.write(
    `${selectedScenarios.length * viewports.length} Playwright E2E scenarios passed.\n`,
  );
}

try {
  await runBrowser();
} finally {
  if (production) await production.close();
  else viteProcess.kill();
}
if (demo) console.log('Demo stopped. Temporary build removed.');
