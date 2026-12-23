import { useCallback, useEffect, useState } from 'react';
import { applicabilityLabels as choices } from './credential-labels';
import { ReviewerQueue } from './ReviewerQueue';
import { ReviewerComparison } from './ReviewerComparison';
import type { ReviewGateway } from './review-gateway';
import { OwnerSubmission } from './OwnerSubmission';
import type { OwnerGateway } from './owner-gateway';
import type { AccessMembership } from '../../lib/access-context';
import type { CredentialRequest, CredentialResult } from './workspace';

type Gateway = {
  credentialWorkspace(request: CredentialRequest): Promise<CredentialResult>;
  credentialReview?: ReviewGateway;
  credentialOwner?: OwnerGateway;
  getMfaAssurance?(): Promise<{ currentLevel: string | null; nextLevel: string | null }>;
  verifyTotp?(code: string): Promise<void>;
};
type Member = CredentialResult['members'][number];
function Requirements({ member, showEmpty }: { member: Member; showEmpty: boolean }) {
  if (!member.applicability)
    return <p>Your administrator has not set your credential applicability yet.</p>;
  const instructor = member.applicability !== 'trainee';
  return (
    <>
      <p>{choices[member.applicability]}</p>
      {showEmpty && <p>No credentials on record.</p>}
      <ul>
        <li>Mother license — required</li>
        <li>Medical certificate — required</li>
        <li>NTC radio license — {instructor ? 'required' : 'may be marked not yet obtained'}</li>
        <li>ELP — {instructor ? 'required' : 'may be marked not yet obtained'}</li>
        {instructor && (
          <>
            <li>Flight instructor license (FI) — optional</li>
            <li>Ground instructor license (GI) — optional</li>
          </>
        )}
      </ul>
    </>
  );
}

function ApplicabilityForm({
  member,
  save,
  disabled,
}: {
  member: Member;
  save: (value: NonNullable<Member['applicability']>) => void;
  disabled: boolean;
}) {
  const [value, setValue] = useState<Member['applicability']>(member.applicability);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (value && value !== member.applicability) save(value);
      }}
    >
      <label>
        Applicability{' '}
        <select
          disabled={disabled}
          value={value ?? ''}
          onChange={(event) => {
            const key = event.target.value;
            if (key === 'trainee' || key === 'instructor' || key === 'both') setValue(key);
          }}
        >
          <option value="" disabled>
            Select applicability
          </option>
          {Object.entries(choices).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button disabled={disabled || !value || value === member.applicability}>
        Save applicability
      </button>
    </form>
  );
}

type PanelProps = { gateway: Gateway; membership: AccessMembership; personnel: boolean };

export function CredentialPanel(props: PanelProps) {
  const { membership, personnel, gateway } = props;
  const [directory, setDirectory] = useState(false);
  const reviewer =
    personnel &&
    membership.accessStatus === 'granted' &&
    membership.permissions.includes('credential.school.read') &&
    membership.permissions.includes(membership.workspacePermission) &&
    ['head_of_training', 'chief_flight_instructor'].includes(membership.role) &&
    gateway.credentialReview;
  const key = [
    membership.organizationId,
    membership.membershipId,
    membership.membershipVersion,
    membership.role,
    personnel,
  ].join(':');
  return (
    <section className="workspace-panel" aria-labelledby="credential-heading" key={key}>
      <h1 id="credential-heading">{personnel ? 'Personnel Credentials' : 'My Credentials'}</h1>
      {reviewer && (
        <div className="queue-switch" role="group" aria-label="Personnel view">
          <button aria-pressed={!directory} onClick={() => setDirectory(false)}>
            Review queue
          </button>
          <button aria-pressed={directory} onClick={() => setDirectory(true)}>
            All personnel
          </button>
        </div>
      )}
      {reviewer && !directory ? (
        <ReviewerQueue
          gateway={reviewer}
          organizationId={membership.organizationId}
          membershipId={membership.membershipId}
        />
      ) : (
        <CredentialWorkspace {...props} reviewer={reviewer || undefined} />
      )}
    </section>
  );
}
function CredentialWorkspace({
  gateway,
  membership,
  personnel,
  reviewer,
}: PanelProps & { reviewer: ReviewGateway | undefined }) {
  const { organizationId, membershipId } = membership;
  const getAssurance = useCallback(() => gateway.getMfaAssurance!(), [gateway]);
  const verifyTotp = useCallback((code: string) => gateway.verifyTotp!(code), [gateway]);
  const [reviewing, setReviewing] = useState<string>();
  const [page, setPage] = useState<CredentialResult>();
  const [after, setAfter] = useState<string>();
  const [revision, refresh] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let current = true;
    const req: CredentialRequest = personnel
      ? { action: 'personnel_credentials', organizationId, after }
      : { action: 'my_credentials', organizationId, membershipId };
    void gateway.credentialWorkspace(req).then(
      (data) => {
        if (current) setPage(data);
      },
      (reason) => {
        if (current)
          setError(
            reason instanceof Error ? reason.message : 'Credential information is unavailable.',
          );
      },
    );
    return () => {
      current = false;
    };
  }, [gateway, organizationId, membershipId, personnel, after, revision]);
  const clearPersonnel = useCallback((message: string) => {
    setPage(undefined);
    setReviewing(undefined);
    setError(message);
  }, []);
  function reload(cursor: string | undefined) {
    setPage(undefined);
    setError('');
    setReviewing(undefined);
    setAfter(cursor);
    refresh((n) => n + 1);
  }
  async function save(member: Member, value: NonNullable<Member['applicability']>) {
    setSaving(true);
    try {
      await gateway.credentialWorkspace({
        action: 'set_credential_applicability',
        organizationId,
        membershipId: member.membershipId,
        expectedVersion: member.version,
        applicability: value,
      });
      reload(after);
    } catch (reason) {
      setPage(undefined);
      setError(
        reason instanceof Error
          ? reason.message
          : 'The change could not be confirmed. Refresh before trying again.',
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button onClick={() => reload(after)}>Refresh credentials</button>
        </>
      ) : !page ? (
        <p role="status">Loading credentials…</p>
      ) : !personnel && page.members[0] ? (
        <>
          <Requirements member={page.members[0]} showEmpty={!gateway.credentialOwner} />
          {page.members[0].applicability &&
            gateway.credentialOwner &&
            gateway.getMfaAssurance &&
            gateway.verifyTotp && (
              <OwnerSubmission
                key={organizationId + membershipId}
                gateway={gateway.credentialOwner}
                organizationId={organizationId}
                membershipId={membershipId}
                getAssurance={getAssurance}
                verifyTotp={verifyTotp}
              />
            )}
        </>
      ) : (
        <>
          {!page.members.length && <p>No personnel credentials on record.</p>}
          {page.members.map((member) => (
            <section className="credential-person" key={member.membershipId}>
              <h2>{member.displayName ?? 'Unnamed school member'}</h2>
              <p>Membership {member.membershipId}</p>
              {reviewer && member.membershipId !== membershipId && (
                <button
                  aria-expanded={reviewing === member.membershipId}
                  aria-label={
                    (reviewing === member.membershipId
                      ? 'Close comparison'
                      : 'Compare submissions') +
                    ' for ' +
                    (member.displayName ?? member.membershipId)
                  }
                  onClick={() =>
                    setReviewing(
                      reviewing === member.membershipId ? undefined : member.membershipId,
                    )
                  }
                >
                  {reviewing === member.membershipId ? 'Close comparison' : 'Compare submissions'}
                </button>
              )}
              {reviewer && reviewing === member.membershipId ? (
                <ReviewerComparison
                  gateway={reviewer}
                  organizationId={organizationId}
                  membershipId={member.membershipId}
                  onFailure={clearPersonnel}
                />
              ) : (
                <p>
                  {member.applicability ? choices[member.applicability] : 'Applicability not set'}
                </p>
              )}
              {membership.permissions.includes('credential.applicability.manage') && (
                <ApplicabilityForm
                  key={member.version}
                  member={member}
                  disabled={saving}
                  save={(value) => void save(member, value)}
                />
              )}
            </section>
          ))}
          {after && (
            <button disabled={saving} onClick={() => reload(undefined)}>
              First page
            </button>
          )}
          {page.hasMore && (
            <button disabled={saving} onClick={() => reload(page.members.at(-1)?.membershipId)}>
              Next page
            </button>
          )}
        </>
      )}
    </>
  );
}
