import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { CredentialPanel } from './CredentialPanel';
import type { AccessMembership } from '../../lib/access-context';
import type { Comparison, ReviewVersion } from './review-gateway';

const membership: AccessMembership = {
  membershipId: crypto.randomUUID(),
  organizationId: crypto.randomUUID(),
  organizationName: 'Synthetic School',
  role: 'chief_flight_instructor',
  roleLabel: 'Chief Flight Instructor',
  workspacePermission: 'portal.instructor.access',
  permissions: ['credential.school.read', 'portal.instructor.access'],
  membershipVersion: 1,
  requiredAssuranceLevel: 'aal2',
  accessStatus: 'granted',
};
const target = { organizationId: membership.organizationId, membershipId: crypto.randomUUID() };
const pending: ReviewVersion = {
  id: crypto.randomUUID(),
  category: 'elp',
  state: 'pending',
  elpLevel: 6,
  licenseNumber: null,
  licenseType: null,
  noExpiry: true,
  expiryDate: null,
  issueDate: '2024-10-01',
  evidenceTypes: ['image/png', 'image/jpeg'],
};
const approved: ReviewVersion = {
  ...pending,
  id: crypto.randomUUID(),
  state: 'approved',
  elpLevel: 5,
  expiryDate: '2026-10-01',
  noExpiry: false,
};
const initial: ReviewVersion = {
  ...pending,
  id: crypto.randomUUID(),
  category: 'fi',
  elpLevel: null,
  evidenceTypes: ['application/pdf'],
};
const view: Comparison = {
  ...target,
  validUntil: new Date(Date.now() + 300000).toISOString(),
  applicability: 'trainee',
  versions: [pending, approved, initial],
};
function setup(role = membership.role) {
  const credentialReview = {
    queue: vi.fn().mockReturnValue(new Promise(() => {})),
    compare: vi.fn().mockResolvedValue(view),
    evidence: vi.fn(),
  };
  const gateway = {
    credentialWorkspace: vi.fn().mockResolvedValue({
      members: [
        {
          membershipId: membership.membershipId,
          displayName: 'Reviewer',
          applicability: 'both',
          version: 1,
        },
        {
          membershipId: target.membershipId,
          displayName: 'Trainee',
          applicability: 'both',
          version: 2,
        },
      ],
    }),
    credentialReview,
  };
  const { unmount } = render(
    <CredentialPanel personnel membership={{ ...membership, role }} gateway={gateway} />,
  );
  const directory = screen.queryByRole('button', { name: 'All personnel' });
  if (directory) fireEvent.click(directory);
  return { ...credentialReview, unmount };
}
async function compare() {
  fireEvent.click(await screen.findByRole('button', { name: 'Compare submissions for Trainee' }));
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('Personnel Credentials comparison', () => {
  it.each(['admin', 'instructor_pilot', 'student_pilot'])(
    'keeps comparison out of %s controls',
    async (role) => {
      setup(role);
      await screen.findByText('Reviewer');
      expect(screen.queryByRole('button', { name: /Compare/ })).toBeNull();
    },
  );
  it('pairs by category and marks only changed values, preserving first submission and applicability', async () => {
    const { compare: read } = setup();
    await compare();
    const table = await screen.findByRole('table', { name: 'ELP comparison' });
    expect(read).toHaveBeenCalledWith(target);
    expect(screen.queryByRole('button', { name: /for Reviewer/ })).toBeNull();
    expect(within(table).getAllByText('Changed')).toHaveLength(2);
    expect(within(table).getByText('No expiry')).toBeVisible();
    expect(screen.getByText('Not currently required')).toBeVisible();
    expect(screen.getByText(/First submission/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /approve\b|reject/i })).toBeNull();
  });
  it('releases the old preview and clears values on denial of a second slot', async () => {
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:preview', revokeObjectURL });
    const { evidence } = setup();
    evidence
      .mockResolvedValueOnce({
        blob: new Blob(['front'], { type: 'image/png' }),
        until: Date.now() + 30000,
      })
      .mockRejectedValueOnce(new Error('Access denied'));
    await compare();
    fireEvent.click(await screen.findByRole('button', { name: /View pending evidence \(front\)/ }));
    expect(await screen.findByRole('img')).toHaveAttribute('src', 'blob:preview');
    fireEvent.click(screen.getByRole('button', { name: /View pending evidence \(back\)/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Access denied');
    expect(evidence).toHaveBeenLastCalledWith(target, pending.id, pending, 1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Trainee')).toBeNull();
    expect(screen.queryByText('Membership ' + target.membershipId)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh credentials' }));
    await screen.findByRole('button', { name: /Compare submissions/ });
  });
  it('clears the directory on an expired comparison', async () => {
    const { compare: read } = setup();
    read.mockResolvedValueOnce({ ...view, validUntil: '2000-01-01T00:00:00Z' });
    await compare();
    await screen.findByRole('alert');
    expect(screen.queryByText('Reviewer')).toBeNull();
    expect(screen.queryByText('Membership ' + target.membershipId)).toBeNull();
  });
  it('shows loading, empty and sanitized retry states', async () => {
    const { compare: read } = setup();
    read
      .mockRejectedValueOnce(new Error('private failure'))
      .mockResolvedValueOnce({ ...view, versions: [] })
      .mockReturnValueOnce(new Promise(() => {}));
    await compare();
    expect(await screen.findByRole('alert')).toHaveTextContent('Comparison unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh credentials' }));
    await compare();
    await screen.findByText('No pending submissions.');
    fireEvent.click(screen.getByRole('button', { name: /Close comparison/ }));
    await compare();
    expect(screen.getByRole('status')).toHaveTextContent('Loading comparison');
  });
});
