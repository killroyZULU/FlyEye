import type { Category, OwnerGateway } from './owner-gateway';

export function CredentialDeclaration({
  category,
  state,
  assured,
  busy,
  declare,
}: {
  category: 'elp' | 'ntc';
  state: Awaited<ReturnType<OwnerGateway['status']>>['elpCompleteness'];
  assured: boolean;
  busy: boolean;
  declare: () => void;
}) {
  const label = category.toUpperCase();
  if (state === 'not_yet_obtained') return <p>{label} — Not yet obtained</p>;
  if (state === 'required') return <p>{label} required — no approved credential on file.</p>;
  if (state === 'undeclared' && assured)
    return (
      <button disabled={busy} onClick={declare}>
        Declare {label} not yet obtained
      </button>
    );
  return null;
}

export function OwnerCompleteness({
  page,
  category,
  assured,
  busy,
  onDeclare,
}: {
  page: Awaited<ReturnType<OwnerGateway['status']>> | undefined;
  category: Category;
  assured: boolean;
  busy: boolean;
  onDeclare: (category: 'elp' | 'ntc') => void;
}) {
  if (!page) return null;
  if (category === 'fi' || category === 'gi') {
    if (!page.instructorApplicable) return <p>Not currently required</p>;
    return page.versions.some((v) => v.category === category) ? null : (
      <p>Optional — Not provided</p>
    );
  }
  if (category === 'medical' || category === 'mother_license') {
    return page.versions.some((v) => v.category === category && v.state === 'approved') ? null : (
      <p>
        {category === 'medical'
          ? 'Medical certificate required — no approved certificate on file.'
          : 'Mother license required — no approved license on file.'}
      </p>
    );
  }
  return (
    <CredentialDeclaration
      category={category}
      state={page[`${category}Completeness`]}
      assured={assured}
      busy={busy}
      declare={() => onDeclare(category)}
    />
  );
}
