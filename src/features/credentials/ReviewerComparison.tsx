import { useCallback, useEffect, useRef, useState } from 'react';
import type { Comparison, ReviewGateway, ReviewVersion } from './review-gateway';
import './review.css';

function expired(deadline: number) {
  return !(Date.now() < deadline);
}
const names = {
  mother_license: 'Mother license',
  medical: 'Medical certificate',
  elp: 'ELP',
  ntc: 'NTC radio license',
  fi: 'Flight instructor license (FI)',
  gi: 'Ground instructor license (GI)',
};
const applicabilityLabels = {
  trainee: 'Trainee',
  instructor: 'Instructor',
  both: 'Trainee and instructor',
};

function fields(v: ReviewVersion) {
  return [
    ...(v.category === 'mother_license'
      ? [
          ['License type', v.licenseType],
          ['License number', v.licenseNumber],
        ]
      : []),
    ...(v.category === 'elp' ? [['ELP level', String(v.elpLevel)]] : []),
    ['Issue date', v.issueDate],
    ['Expiry', v.noExpiry ? 'No expiry' : v.expiryDate],
  ];
}
function Values({ pending, current }: { pending: ReviewVersion; current?: ReviewVersion }) {
  const approved = current ? fields(current) : [];
  return (
    <>
      {!current && <p>First submission. No approved credential on record.</p>}
      <table aria-label={names[pending.category] + ' comparison'}>
        <thead>
          <tr>
            <th scope="col">Field</th>
            {current && <th scope="col">Current approved</th>}
            <th scope="col">Pending</th>
          </tr>
        </thead>
        <tbody>
          {fields(pending).map(([label, value], i) => {
            const before = approved[i]?.[1];
            const changed = current && before !== value;
            return (
              <tr key={label}>
                <th scope="row">{label}</th>
                {current && <td>{before}</td>}
                <td>
                  {value}
                  {changed && <strong>Changed</strong>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
type Props = {
  gateway: ReviewGateway;
  organizationId: string;
  membershipId: string;
  onFailure: (message: string) => void;
};

export function ReviewerComparison({ gateway, organizationId, membershipId, onFailure }: Props) {
  const [page, setPage] = useState<Comparison>();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ url: string; label: string }>();
  const generation = useRef(0);
  const url = useRef<string | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  function clearImage() {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = undefined;
  }
  const stop = useCallback(() => {
    generation.current++;
    clearImage();
    window.clearTimeout(timer.current);
  }, []);
  const fail = useCallback(
    (reason?: unknown) => {
      stop();
      setPreview(undefined);
      setPage(undefined);
      onFailure(
        reason instanceof Error && reason.message.startsWith('Access denied')
          ? 'Access denied or submission changed.'
          : 'Comparison unavailable. Check your session and refresh.',
      );
    },
    [stop, onFailure],
  );
  const expireAt = useCallback(
    (deadline: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => fail(), Math.max(0, deadline - Date.now()));
    },
    [fail],
  );
  useEffect(() => {
    const request = ++generation.current;
    const hide = () => {
      if (document.hidden) fail();
    };
    document.addEventListener('visibilitychange', hide);
    const leave = () => fail();
    window.addEventListener('pagehide', leave);
    void gateway.compare({ organizationId, membershipId }).then(
      (data) => {
        if (request !== generation.current) return;
        if (Date.parse(data.validUntil) <= Date.now()) return fail();
        setPage(data);
        expireAt(Date.parse(data.validUntil));
      },
      (reason) => {
        if (request === generation.current) fail(reason);
      },
    );
    return () => {
      stop();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
    };
  }, [gateway, organizationId, membershipId, stop, fail, expireAt]);
  if (!page) return <p role="status">Loading comparison…</p>;
  const pending = page.versions.filter((v) => v.state === 'pending');
  const deadline = Date.parse(page.validUntil);
  const openEvidence = async (pendingId: string, v: ReviewVersion, slot: number, label: string) => {
    const request = generation.current;
    clearImage();
    setPreview(undefined);
    setBusy(true);
    try {
      const { blob, until } = await gateway.evidence(
        { organizationId, membershipId },
        pendingId,
        v,
        slot,
      );
      if (request !== generation.current) return;
      const validTo = Math.min(deadline, until);
      if (expired(validTo)) return fail();
      expireAt(validTo);
      const href = URL.createObjectURL(blob);
      if (blob.type === 'application/pdf') {
        const link = document.createElement('a');
        link.href = href;
        link.download = 'credential.pdf';
        try {
          link.click();
        } finally {
          window.setTimeout(() => URL.revokeObjectURL(href), 0);
        }
      } else {
        url.current = href;
        setPreview({ url: href, label });
      }
      setBusy(false);
    } catch (reason) {
      if (request === generation.current) fail(reason);
    }
  };
  return (
    <div className="review-comparison">
      <p>
        Current applicability ·{' '}
        {page.applicability ? applicabilityLabels[page.applicability] : 'Not set'}
      </p>
      <p role="status">
        {busy
          ? 'Loading evidence…'
          : pending.length
            ? 'Pending submissions · ' + pending.length
            : 'No pending submissions.'}
      </p>
      {pending.map((p) => {
        const current = page.versions.find(
          (v) => v.category === p.category && v.state === 'approved',
        );
        return (
          <section key={p.id}>
            <h3>{names[p.category]}</h3>
            {(p.category === 'fi' || p.category === 'gi') && page.applicability === 'trainee' && (
              <p>Not currently required</p>
            )}
            <Values pending={p} current={current} />
            <div className="review-files">
              {[current, p].map((v) =>
                v?.evidenceTypes.map((type, slot) => {
                  const pdf = type === 'application/pdf';
                  const label =
                    v.state +
                    ' ' +
                    (pdf ? 'PDF' : 'evidence') +
                    (v.evidenceTypes.length === 2 ? (slot ? ' (back)' : ' (front)') : '') +
                    ' for ' +
                    names[p.category];
                  return (
                    <div key={v.id + slot}>
                      <button
                        disabled={busy}
                        onClick={() => void openEvidence(p.id, v, slot, label)}
                      >
                        {pdf ? 'Download' : 'View'} {label}
                      </button>
                      {preview?.label === label && (
                        <img src={preview.url} alt={label} onError={() => fail()} />
                      )}
                    </div>
                  );
                }),
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
