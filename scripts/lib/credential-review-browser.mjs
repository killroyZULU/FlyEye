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
export const reviewMember = {
  membershipId: '10000000-0000-4000-8000-000000000002',
  displayName: 'Synthetic Member',
  applicability: 'trainee',
  version: 1,
};
export async function mockReview(page, organizationId) {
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
    return route.fulfill({ status: 403, body: 'null' });
  });
}
export async function checkReview(page) {
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await nav.getByRole('button', { name: 'Personnel Credentials', exact: true }).click();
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
