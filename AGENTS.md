# FlyEye AI Development Instructions

FlyEye is a Philippine flight-school operations and training PWA with one isolated deployment per school and internal organization-scoped security controls.

## Read before changing anything

Confirm the repository, actual worktree, branch, HEAD and dirty state. Read the applicable AGENTS hierarchy and [task route](docs/FlyEye_Documentation/README.md#task-routing). Use [document authority](docs/FlyEye_Documentation/README.md#document-authority) over chat history and report conflicts.

## Delivery workflow

Name one outcome, acceptance conditions and the requested endpoint before execution. Honor narrower instructions.

- **Read-only** ends with a cited answer. No changes or publication.
- **Local proof** ends with the agreed synthetic demonstration, checks, limitations and cleanup. No automatic issue, commit, push or PR.
- **Delivery** is the default for a direct request to build, fix, document or continue a bounded deliverable. Follow [planning and integration checkpoint](docs/FlyEye_Documentation/09_AI_DEVELOPMENT_GUIDE.md#planning-and-tracking) through one green, review-ready PR. Stop for the merge decision.
- **Integration** needs explicit owner authorization for each merge and [verification on the resulting main](docs/FlyEye_Documentation/09_AI_DEVELOPMENT_GUIDE.md#7-integrate-when-authorized). Deployment and release require separate approval.

For changes, select [risk and applicable checks](docs/FlyEye_Documentation/11_QA_TEST_PLAN.md#verification-applicability) and follow [database safety](docs/FlyEye_Documentation/10_DEVSECOPS_GUIDE.md#local-setup-and-database-safety). Continue reversible in-scope corrections, checks and separate agent review without routine approval prompts. Apply the [secret gate](docs/FlyEye_Documentation/10_DEVSECOPS_GUIDE.md#2-source-control-model) before publication. Review-ready completion requires fresh passing PR CI on the final head. Failed or missing required evidence blocks completion.

## Architecture boundary

Use React, TypeScript, Vite, Supabase PostgreSQL/Auth/private Storage/Row-Level Security/Edge Functions, and version-controlled SQL migrations. Do not introduce another backend framework, Firebase, microservices, native applications, or another cloud platform without an approved ADR.

## Non-negotiable product and security rules

1. Work on one bounded outcome at a time.
2. Do not invent CAAP, aircraft, training, legal, privacy, or operational rules. Mark unverified requirements unresolved.
3. Every tenant-owned row has `organization_id`; every exposed tenant table starts with deny-by-default RLS.
4. Derive membership and authority from server-controlled records, never user-editable metadata.
5. Never expose the Supabase service-role key to the browser.
6. Use Edge Functions or reviewed PostgreSQL functions for authority-bearing operations. Browser roles cannot directly modify status, approvals, finalization, roles, tenant ownership, or audit fields.
7. Create required audit evidence atomically with significant state changes. Audit failure blocks the sensitive action.
8. Use deterministic server-side decimal or PostgreSQL `numeric` calculations for weight and balance. AI cannot approve dispatch, release aircraft, or mark students competent.
9. Use SQL migrations for schema, RLS, policies, functions, triggers, grants, and indexes. Do not make undocumented production database changes.
10. Never use production data in development, tests, logs, screenshots, or prompts.
11. Explain a new package's need, maintenance, license, security posture, and existing alternative before adding it.
12. Test allowed, denied and cross-school access for school-owned data or protected commands. Use rollback-only database fixtures or separate isolated test deployments for cross-school cases.

## Hard stops

Stop the affected step on missing access or approval, a required check that cannot safely be fixed in scope, or any unresolved condition below. Preserve evidence, continue independent safe work and ask once for the smallest missing decision.

- an irreducible product or approved-architecture conflict;
- unsupported aviation, legal, privacy, competency, approval, or operational authority;
- credentials or restricted data, cross-tenant behavior, fail-open authority, missing mandatory audit, destructive-data risk, or uncertain cleanup;
- a new paid provider, material recurring cost, hosted changes to staging, applications, providers, infrastructure or data services outside repository branch/PR/CI publication, repository settings changes, or a message to real recipients;
- real-data use, merge, deployment, release, destructive Git/data action, or branch deletion; or
- the same environmental blocker after bounded safe diagnosis and reasonable recovery attempts.

These actions fall outside routine delivery. If merging deploys production, require explicit production approval as part of the merge decision. Never treat approval as a waiver of security controls.

## Documentation discipline

Before editing Markdown, follow the [Documentation Standard](docs/FlyEye_Documentation/DOCUMENTATION_STANDARD.md). Update only canonical owners. Run `pnpm check:docs` and `pnpm format:docs:check` without bypasses. Never weaken a control to meet a budget.

## Status reporting

Report evidence, blockers and next action for this outcome. Use [status and handoff rules](docs/FlyEye_Documentation/09_AI_DEVELOPMENT_GUIDE.md#status-reporting) and [policy adoption](docs/FlyEye_Documentation/09_AI_DEVELOPMENT_GUIDE.md#policy-adoption) on resumption.

## Git policy

- Treat `main` as protected; verify actual enforcement and apply the [manual gate](docs/FlyEye_Documentation/10_DEVSECOPS_GUIDE.md#2-source-control-model) when absent. Never commit or push directly to it, rewrite it, or merge without explicit authorization.
- Branches: `feat/FEAT-XXX-name`, `fix/FIX-XXX-name`, `security/SEC-XXX-name`, `docs/name`, or `chore/name`.
- Before branching, inspect status and refresh remote state when needed. Use `pull --ff-only` only on a verified clean base branch.
- Never discard, move, stage, or commit unrelated user changes. Do not use `git add .` before inspecting the complete tree.
- Commit only after the applicable formatting, lint, type, test, build, security, documentation, and diff checks pass.
- Use Conventional Commits and prefer one verified commit for a small bounded task.
- Push only the current task branch; never force-push without explicit authorization.
- Never run `git reset --hard`, `git clean`, destructive rebases, branch deletion, remote changes, or destructive data operations without explicit authorization.
