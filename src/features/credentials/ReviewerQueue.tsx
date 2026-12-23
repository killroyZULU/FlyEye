import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueuePage, QueueQuery } from './queue-contract';
import type { ReviewGateway } from './review-gateway';
import { ReviewerComparison } from './ReviewerComparison';
import { names, applicabilityLabels } from './credential-labels';
import './queue.css';

type Filters = Omit<QueueQuery, 'organizationId' | 'membershipId' | 'after'>;
const defaults: Filters = { mode: 'pending', search: '', category: 'all', applicability: 'all' };
type Props = { gateway: ReviewGateway; organizationId: string; membershipId: string };

function QueueFilters({
  filters,
  setFilters,
  load,
}: {
  filters: Filters;
  setFilters: (value: Filters) => void;
  load: (next: Filters) => void;
}) {
  return (
    <form
      aria-label="Queue filters"
      onSubmit={(event) => {
        event.preventDefault();
        load({ ...filters, search: filters.search.trim() });
      }}
    >
      <label>
        Show
        <select
          value={filters.mode}
          onChange={(e) =>
            setFilters({
              ...filters,
              mode: e.target.value === 'missing' ? 'missing' : 'pending',
            })
          }
        >
          <option value="pending">Pending review</option>
          <option value="missing">Missing required</option>
        </select>
      </label>
      <label>
        Member
        <input
          type="search"
          autoComplete="off"
          maxLength={80}
          placeholder="Name or membership ID"
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
        />
      </label>
      <label>
        Credential
        <select
          value={filters.category}
          onChange={(e) =>
            setFilters({ ...filters, category: e.target.value as Filters['category'] })
          }
        >
          <option value="all">All credentials</option>
          {Object.entries(names).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Applicability
        <select
          value={filters.applicability}
          onChange={(e) =>
            setFilters({
              ...filters,
              applicability: e.target.value as Filters['applicability'],
            })
          }
        >
          <option value="all">All members</option>
          {Object.entries(applicabilityLabels).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div className="queue-actions">
        <button type="submit">Apply filters</button>
        <button type="button" onClick={() => load(defaults)}>
          Reset
        </button>
      </div>
    </form>
  );
}

export function ReviewerQueue({ gateway, organizationId, membershipId }: Props) {
  const [filters, setFilters] = useState(defaults);
  const [request, setRequest] = useState<{ filters: Filters; after?: string }>({
    filters: defaults,
  });
  const [page, setPage] = useState<QueuePage>();
  const [reviewing, setReviewing] = useState<string>();
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const stop = useRef<() => void>(() => {});
  const clear = useCallback((message: string) => {
    stop.current();
    setPage(undefined);
    setReviewing(undefined);
    setFilters(defaults);
    setError(message);
  }, []);
  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    const expire = () => clear('Queue cleared. Refresh to check your session.');
    const hide = () => {
      if (document.hidden) expire();
    };
    const cancel = () => {
      current = false;
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', expire);
      document.removeEventListener('visibilitychange', hide);
    };
    stop.current = cancel;
    window.addEventListener('pagehide', expire);
    document.addEventListener('visibilitychange', hide);
    void gateway
      .queue({ organizationId, membershipId, ...request.filters, after: request.after })
      .then(
        (result) => {
          if (!current) return;
          const remaining = Date.parse(result.validUntil) - Date.now();
          if (!(remaining > 0) || document.hidden) return expire();
          timer = window.setTimeout(expire, remaining);
          setPage(result);
        },
        (reason) => {
          if (current)
            clear(
              reason instanceof Error && reason.message.startsWith('Access denied')
                ? 'Access denied. Refresh to check your permissions.'
                : 'Queue unavailable. Refresh to try again.',
            );
        },
      );
    return cancel;
  }, [request, organizationId, membershipId, gateway, clear]);

  function load(next: Filters, after?: string) {
    stop.current();
    setReviewing(undefined);
    setPage(undefined);
    setError('');
    setFilters(next);
    setRequest({ filters: next, after });
    heading.current?.focus();
  }
  const pending = request.filters.mode === 'pending';
  const dirty = filters !== request.filters;
  return (
    <div className="review-queue">
      <h2 tabIndex={-1} ref={heading}>
        Filter credentials
      </h2>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button onClick={() => load(defaults)}>Refresh queue</button>
        </>
      ) : (
        <>
          <QueueFilters filters={filters} setFilters={setFilters} load={load} />
          {dirty ? (
            <p role="status">Apply filters to update the list.</p>
          ) : !page ? (
            <p role="status">Loading queue…</p>
          ) : (
            <>
              <div className="queue-summary">
                <p role="status">
                  {page.members.length
                    ? `${page.members.length} ${page.members.length === 1 ? 'member' : 'members'} on this page · ${pending ? 'Pending review' : 'Missing required'}`
                    : filters.search ||
                        filters.category !== 'all' ||
                        filters.applicability !== 'all' ||
                        request.after
                      ? 'No members match these filters.'
                      : pending
                        ? 'No pending submissions to review.'
                        : 'No required credentials missing.'}
                </p>
                <button onClick={() => load(filters, request.after)}>Refresh queue</button>
              </div>
              {page.members.map((member) => {
                const id = member.membershipId;
                const expanded = reviewing === id;
                const action = expanded ? 'Close comparison' : 'Compare submissions';
                return (
                  <section className="credential-person" key={id}>
                    <div className="queue-row">
                      <div>
                        <h3>{member.displayName ?? 'Unnamed school member'}</h3>
                        <span>
                          {member.applicability
                            ? applicabilityLabels[member.applicability]
                            : 'Applicability not set'}
                        </span>
                        <small>Membership {id}</small>
                      </div>
                      <div>
                        <strong>{pending ? 'Pending review' : 'Missing required'}</strong>
                        <ul>
                          {member.categories.map((kind) => (
                            <li key={kind}>{names[kind]}</li>
                          ))}
                        </ul>
                      </div>
                      {pending && (
                        <button
                          aria-expanded={expanded}
                          aria-label={action + ' for ' + (member.displayName ?? id)}
                          onClick={() => setReviewing(expanded ? undefined : id)}
                        >
                          {action}
                        </button>
                      )}
                    </div>
                    {pending && expanded && (
                      <ReviewerComparison
                        gateway={gateway}
                        organizationId={organizationId}
                        membershipId={id}
                        onFailure={clear}
                      />
                    )}
                  </section>
                );
              })}
              <div className="queue-actions">
                {request.after && <button onClick={() => load(filters)}>First page</button>}
                {page.hasMore && (
                  <button onClick={() => load(filters, page.members.at(-1)?.membershipId)}>
                    Next page
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
