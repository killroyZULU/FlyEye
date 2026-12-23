import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AccessMembership } from '../../lib/access-context';
import { CredentialPanel } from './CredentialPanel';
import { queueResponse, type QueuePage } from './queue-contract';

const scope = { organizationId: crypto.randomUUID(), membershipId: crypto.randomUUID() };
const membership: AccessMembership = {
  ...scope,
  organizationName: 'Synthetic',
  role: 'head_of_training',
  roleLabel: 'Head of Training',
  workspacePermission: 'portal.instructor.access',
  permissions: ['credential.school.read', 'portal.instructor.access'],
  membershipVersion: 1,
  requiredAssuranceLevel: 'aal2',
  accessStatus: 'granted',
};
const row = {
  membershipId: crypto.randomUUID(),
  displayName: 'Synthetic member',
  applicability: 'both',
  categories: ['mother_license', 'medical'],
} as const;
const initial = {
  ...scope,
  mode: 'pending',
  members: [row],
  hasMore: false,
  validUntil: new Date(Date.now() + 300000).toISOString(),
};
const defaults = { mode: 'pending', search: '', applicability: 'all', category: 'all' } as const;
function setup(change: Partial<AccessMembership> = {}) {
  const queue = vi.fn().mockResolvedValue(initial);
  const compare = vi.fn().mockResolvedValue({
    ...scope,
    membershipId: row.membershipId,
    applicability: 'both',
    versions: [],
    validUntil: initial.validUntil,
  });
  const gateway = {
    credentialReview: { queue, compare, evidence: vi.fn() },
    credentialWorkspace: vi.fn().mockResolvedValue({ members: [], hasMore: false }),
  };
  const view = render(
    <CredentialPanel personnel gateway={gateway} membership={{ ...membership, ...change }} />,
  );
  return { queue, compare, gateway, ...view };
}
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const change = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
describe('Reviewer queue', () => {
  it.each(['head_of_training', 'chief_flight_instructor'] as const)(
    'opens pending work directly for %s and can switch to the directory',
    async (role) => {
      const { gateway, queue, compare } = setup({ role });
      await screen.findByText(row.displayName);
      expect(queue).toHaveBeenCalledWith({ ...scope, ...defaults, after: undefined });
      expect(gateway.credentialWorkspace).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: /approve|reject/i })).toBeNull();
      click(/Compare submissions/);
      await screen.findByText('No pending submissions.');
      expect(compare).toHaveBeenCalledWith({ ...scope, membershipId: row.membershipId });
      click('All personnel');
      await screen.findByText('No personnel credentials on record.');
      expect(screen.queryByText(row.displayName)).toBeNull();
    },
  );
  it.each([
    { role: 'admin' },
    { role: 'student_pilot' },
    { role: 'instructor_pilot' },
    { permissions: ['portal.instructor.access'] },
    { permissions: ['credential.school.read'] },
  ])('does not request the queue without reviewer scope', async (change) => {
    const { queue } = setup(change);
    await screen.findByText('No personnel credentials on record.');
    expect(queue).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Review queue' })).toBeNull();
  });
  it('applies all filters together, keeps them across pages and resets to the first pending page', async () => {
    const { queue } = setup();
    await screen.findByText(row.displayName);
    queue
      .mockResolvedValueOnce({
        ...initial,
        mode: 'missing',
        hasMore: true,
        members: [{ ...row, categories: ['elp'] }],
      })
      .mockResolvedValueOnce({ ...initial, mode: 'missing', members: [] });
    change('Member', ' Synthetic ');
    change('Credential', 'elp');
    change('Show', 'missing');
    change('Applicability', 'both');
    expect(screen.queryByText(row.displayName)).toBeNull();
    click('Apply filters');
    await screen.findByText(row.displayName);
    const applied = {
      ...scope,
      mode: 'missing',
      search: 'Synthetic',
      category: 'elp',
      applicability: 'both',
    };
    expect(queue).toHaveBeenLastCalledWith({ ...applied, after: undefined });
    expect(screen.queryByRole('button', { name: /Compare/ })).toBeNull();
    expect(within(screen.getByRole('list')).getByText('ELP')).toBeVisible();
    click('Next page');
    await screen.findByText('No members match these filters.');
    expect(queue).toHaveBeenLastCalledWith({ ...applied, after: row.membershipId });
    click('First page');
    expect(queue).toHaveBeenLastCalledWith({ ...applied, after: undefined });
    click('Reset');
    await screen.findByText(row.displayName);
    expect(queue).toHaveBeenLastCalledWith({ ...scope, ...defaults, after: undefined });
  });
  it('ignores a late page, closes comparisons on failure and sanitizes errors', async () => {
    const { queue, compare } = setup();
    await screen.findByText(row.displayName);
    let resolveLate!: (result: QueuePage) => void;
    const late = new Promise<QueuePage>((resolve) => {
      resolveLate = resolve;
    });
    queue.mockReturnValueOnce(late).mockRejectedValueOnce(new Error('private failure'));
    click('Refresh queue');
    expect(screen.getByRole('status')).toHaveTextContent('Loading queue');
    click('Reset');
    expect(await screen.findByRole('alert')).toHaveTextContent('Queue unavailable');
    await act(async () => {
      resolveLate({ ...initial, mode: 'pending', members: [] });
      await late;
    });
    expect(screen.queryByText('private failure')).toBeNull();
    click('Refresh queue');
    await screen.findByText(row.displayName);
    compare.mockRejectedValueOnce(new Error('Access denied'));
    click(/Compare submissions/);
    expect(await screen.findByRole('alert')).toHaveTextContent('Access denied');
    expect(screen.queryByText(row.displayName)).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });
  it('clears on page hide and refuses expired or denied pages', async () => {
    const { queue } = setup();
    await screen.findByText(row.displayName);
    fireEvent(window, new Event('pagehide'));
    expect(screen.queryByText(row.displayName)).toBeNull();
    queue
      .mockResolvedValueOnce({ ...initial, validUntil: '2000-01-01T00:00:00Z' })
      .mockRejectedValueOnce(new Error('Access denied'));
    click('Refresh queue');
    await screen.findByText(/Queue cleared/);
    click('Refresh queue');
    await screen.findByText(/Access denied/);
    expect(screen.queryByText(row.displayName)).toBeNull();
  });
  it('accepts only ordered scope-bound pages with no self or private fields', () => {
    const schema = queueResponse({ ...scope, ...defaults, action: 'review_queue' });
    expect(schema.safeParse(initial).success).toBe(true);
    for (const value of [
      { ...initial, organizationId: crypto.randomUUID() },
      { ...initial, hasMore: true },
      { ...initial, members: [{ ...row, membershipId: scope.membershipId }] },
      { ...initial, members: [{ ...row, key: 'private' }] },
      { ...initial, members: [row, row] },
    ])
      expect(schema.safeParse(value).success).toBe(false);
  });
});
