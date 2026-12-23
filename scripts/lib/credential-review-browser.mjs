import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';

export function reviewerOptions(base) {
  return {
    reviewer: true,
    context: {
      ...base,
      currentAssuranceLevel: 'aal2',
      memberships: base.memberships.map((m) => ({
        ...m,
        role: 'head_of_training',
        roleLabel: 'Head of Training',
        workspacePermission: 'portal.instructor.access',
        requiredAssuranceLevel: 'aal2',
        permissions: ['portal.instructor.access', 'credential.school.read', 'credential.own.read'],
      })),
    },
  };
}
const reviewMember = {
  membershipId: '10000000-0000-4000-8000-000000000002',
  displayName: 'Synthetic Member',
  applicability: 'trainee',
  version: 1,
};
const instructor = {
  membershipId: '10000000-0000-4000-8000-000000000003',
  displayName: 'Synthetic Instructor',
  applicability: 'instructor',
  version: 1,
};
export const reviewMembers = [reviewMember, instructor];
export async function mockReview(page, organizationId, reviewerId) {
  const current = {
    category: 'mother_license',
    state: 'approved',
    id: '40000000-0000-4000-8000-000000000001',
    issueDate: '2024-05-10',
    expiryDate: '2026-05-10',
    noExpiry: false,
    licenseType: 'SPL',
    licenseNumber: '0001-SYN',
    elpLevel: null,
    evidenceTypes: ['image/png'],
  };
  const pending = {
    ...current,
    id: '40000000-0000-4000-8000-000000000002',
    state: 'pending',
    licenseType: 'PPL',
    issueDate: '2025-06-01',
    expiryDate: null,
    noExpiry: true,
  };
  const initial = {
    ...pending,
    id: '40000000-0000-4000-8000-000000000003',
    category: 'medical',
    licenseType: null,
    licenseNumber: null,
  };
  const { membershipId, applicability } = reviewMember;
  await page.route('**/functions/v1/credential-owner', (route) => {
    const body = route.request().postDataJSON();
    const validUntil = new Date(Date.now() + 600_000).toISOString();
    if (
      body.organizationId === organizationId &&
      body.membershipId === reviewerId &&
      body.action === 'review_queue'
    ) {
      const missing = body.mode === 'missing';
      const members = [
        {
          membershipId,
          displayName: reviewMember.displayName,
          applicability,
          categories: missing ? [] : ['medical', 'mother_license'],
        },
        {
          membershipId: instructor.membershipId,
          displayName: instructor.displayName,
          applicability: instructor.applicability,
          categories: missing ? ['ntc', 'elp'] : ['medical'],
        },
      ]
        .filter(
          (m) =>
            (body.applicability === 'all' || body.applicability === m.applicability) &&
            (m.displayName.toLowerCase().includes(body.search.toLowerCase()) ||
              body.search === m.membershipId),
        )
        .map((m) => ({
          ...m,
          categories: m.categories.filter(
            (kind) => body.category === 'all' || kind === body.category,
          ),
        }))
        .filter((m) => m.categories.length);
      return route.fulfill({
        json: {
          organizationId,
          membershipId: reviewerId,
          mode: body.mode,
          members,
          hasMore: false,
          validUntil,
        },
      });
    }
    if (body.organizationId === organizationId && body.membershipId === instructor.membershipId) {
      if (body.action === 'compare')
        return route.fulfill({
          json: {
            organizationId,
            membershipId: body.membershipId,
            applicability: 'instructor',
            validUntil,
            versions: [{ ...initial, id: '40000000-0000-4000-8000-000000000004' }],
          },
        });
      if (
        body.action === 'review_evidence' &&
        body.pendingId === '40000000-0000-4000-8000-000000000004' &&
        body.versionId === body.pendingId &&
        body.slot === 0
      )
        return imageResponse(route, validUntil);
    }
    if (body.organizationId === organizationId && body.membershipId === membershipId) {
      if (body.action === 'compare')
        return route.fulfill({
          json: {
            organizationId,
            membershipId,
            applicability,
            validUntil,
            versions: [current, pending, initial],
          },
        });
      if (
        body.action === 'review_evidence' &&
        body.slot === 0 &&
        ((body.pendingId === pending.id && [current.id, pending.id].includes(body.versionId)) ||
          (body.pendingId === initial.id && body.versionId === initial.id))
      )
        return imageResponse(route, validUntil);
    }
    return route.fulfill({ status: 403, body: 'null' });
  });
}
function imageResponse(route, validUntil) {
  return route.fulfill({
    contentType: 'application/octet-stream',
    headers: {
      'Access-Control-Expose-Headers': 'X-Credential-Until, X-Credential-Type',
      'X-Credential-Until': validUntil,
      'X-Credential-Type': 'image/png',
      'Cache-Control': 'private, no-store',
    },
    body: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQzlwPAAIGAUQpAeg+AAAAAElFTkSuQmCC',
      'base64',
    ),
  });
}
export async function checkReview(page) {
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByRole('button', { name: 'Personnel Credentials', exact: true }).click();
  await page.getByRole('button', { name: 'All personnel', exact: true }).press('Enter');
  await page.getByText('Synthetic Instructor', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Review queue', exact: true }).press('Enter');
  const search = page.getByRole('searchbox', { name: 'Member' });
  await page.getByText('2 members on this page', { exact: false }).waitFor();
  if (page.viewportSize().width < 480) await page.setViewportSize({ width: 320, height: 760 });
  await search.fill('Not a match');
  await search.press('Enter');
  await page.getByText('No members match these filters.').waitFor();
  await search.fill('instructor');
  await page.getByRole('combobox', { name: 'Show', exact: true }).selectOption('missing');
  await page.getByRole('button', { name: 'Apply filters' }).press('Space');
  await page.getByText('Synthetic Instructor', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Compare submissions/ }).count(), 0);
  await page.getByRole('button', { name: 'Reset', exact: true }).press('Enter');
  await page.getByText('2 members on this page', { exact: false }).waitFor();
  await page
    .getByRole('combobox', { name: 'Credential', exact: true })
    .selectOption('mother_license');
  await page.getByRole('combobox', { name: 'Applicability', exact: true }).selectOption('trainee');
  await search.fill('MEMBER');
  await search.press('Enter');
  await page.getByText('1 member on this page', { exact: false }).waitFor();
  assert.equal(await page.getByText('Synthetic Instructor', { exact: true }).count(), 0);
  const compare = page.getByRole('button', { name: 'Compare submissions for Synthetic Member' });
  await compare.press('Enter');
  const table = page.getByRole('table', { name: 'Mother license comparison' });
  await table.getByRole('columnheader', { name: 'Current approved' }).waitFor();
  assert.equal(await table.getByText('Changed', { exact: true }).count(), 3);
  await page.getByText(/First submission\. No approved/).waitFor();
  const view = page.getByRole('button', { name: 'View pending evidence for Mother license' });
  assert.ok(
    await view.evaluate((button) => {
      const css = globalThis.getComputedStyle(button);
      return (
        button.getBoundingClientRect().height >= 44 &&
        parseFloat(css.borderTopWidth) > 0 &&
        parseFloat(globalThis.getComputedStyle(button.parentElement.parentElement).gap) >= 8
      );
    }),
  );
  if (page.viewportSize().width < 480) await page.setViewportSize({ width: 320, height: 760 });
  await view.press('Space');
  const image = page.getByRole('img', { name: 'pending evidence for Mother license' });
  await image.waitFor();
  await image.evaluate((img) => img.decode());
  assert.equal(await image.evaluate((img) => img.naturalWidth), 1);
  assert.ok(
    await page.evaluate(
      () =>
        globalThis.document.documentElement.scrollWidth <=
        globalThis.document.documentElement.clientWidth,
    ),
  );
  await page.route('**/functions/v1/credential-owner', (route) =>
    route.fulfill({ status: 403, body: 'null' }),
  );
  await view.press('Enter');
  await page.getByText('Access denied or submission changed.').waitFor();
  assert.equal(await page.getByText('Synthetic Member', { exact: true }).count(), 0);
  assert.equal((await table.count()) + (await image.count()), 0);
}
