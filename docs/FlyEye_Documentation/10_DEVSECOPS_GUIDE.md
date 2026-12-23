# DevSecOps Guide

## 1. Objective

DevSecOps integrates build, test, security, deployment, monitoring, recovery, and evidence into normal delivery. It is mandatory because AI-generated code, isolated school data, and aviation-adjacent workflows make late security testing inadequate.

## 2. Source-control model

Use one repository containing the React app, `supabase/` migrations/functions/tests, end-to-end tests, and docs. [Branch policy](../../AGENTS.md#git-policy) and [delivery authorization](../../AGENTS.md#delivery-workflow) follow AGENTS.md; [publication](09_AI_DEVELOPMENT_GUIDE.md#6-publish) and [integration](09_AI_DEVELOPMENT_GUIDE.md#7-integrate-when-authorized) follow the AI Development Guide.

Verify repository protection settings rather than assuming plan restrictions. Where GitHub-enforced protection is not configured, apply the manual gate: use a pull request and checklist, require green CI, inspect the final diff and unresolved conversations, keep deployment separate, and obtain explicit authorization before every merge. Add required reviews/CODEOWNERS when additional qualified collaborators join and the repository plan supports the controls.

Before committing, stage only reviewed files and run `pnpm check:secrets`; rerun it after the final commit and before every push. It scans committed history, staged changes, and unstaged tracked changes using Gitleaks `8.30.1`, with complete value redaction and failure if the scanner is unavailable or mismatched. Install the official release after verifying its published checksum; expose the executable through `PATH` or `GITLEAKS_PATH`. Untracked files must be staged before this gate can cover them. Review exact-fingerprint or inline suppressions; never add a blanket exception to publish a credential.

CI detects leaks after publication. Enable repository secret scanning and push protection through an authorized settings change to block supported credential patterns before GitHub accepts them. These controls supplement local scans and do not prove that arbitrary passwords, private documents, or every secret format are absent. If a real secret is exposed, stop publication and obtain authorization for revocation/rotation and coordinated cleanup; deleting the current file alone is insufficient.

The Gitleaks configuration retains default rules and exempts only complete `sb_publishable_` values from its generic API-key rule because these are public client identifiers. It does not exempt a file, environment-variable name, or server-key format. Authorization still depends on the server controls in [Security Requirements](08_SECURITY_REQUIREMENTS.md#4-authorization-and-tenant-isolation).

## 3. Pull-request pipeline

Run the verification pipeline for pull requests targeting any branch, including
stacked feature PRs. Push-triggered runs remain limited to `main`. A manually
dispatched run is evidence for its recorded head, not an attached PR check;
verify the current head and required results before delivery claims.

The full CI baseline is verification-only. It runs frozen installation,
formatting, documentation and code-maintainability architecture checks, ESLint,
TypeScript, coverage-gated unit/component/handler tests, production build, a
browser-specific Supabase key scan, a general Git-history secret scan,
Playwright tests, dependency audit, local Supabase reset, schema-wide and
feature-specific SQL/RLS tests, real Auth/TOTP/Edge/browser/cross-organization
integration, database lint, and generated database-type drift. It uses
synthetic local data, least-privilege read-only repository permissions, and no
deployment credentials.

Select local groups using [QA risk and verification applicability](11_QA_TEST_PLAN.md#verification-applicability).
The following commands expose the checks; `package.json` and the workflow own
their executable definitions. Do not assume exact local/CI parity without
comparing them.

- `pnpm verify:app` runs the complete application-side quality group;
- `pnpm check:secrets` is the redacted general prepublication gate;
- `pnpm check:code` enforces production TypeScript file budgets, feature and
  Edge Function import boundaries, and acyclic production imports;
- `pnpm check:docs` validates active-document size budgets, local links,
  required entry points, prohibited historical/prompt structure, and duplicate
  long paragraphs;
- `pnpm verify:database:running` runs reset, SQL/RLS, every automatically
  discovered `scripts/test-*-runtime.mjs` fixture through a body/output-suppressed
  runner, database lint, and a non-mutating generated-type comparison against an
  already running local stack. **It starts with `db:reset` and is destructive**;
  apply [database safety](#local-setup-and-database-safety) first; and
- GitHub Actions publishes the stable aggregate `Required quality gate` after
  the [selected route](#ci-routing-and-required-checks) finishes.

### CI routing and required checks

The [QA prose eligibility rule](11_QA_TEST_PLAN.md#non-normative-prose-ci) is the
only exception to full PR CI. Keep workflow triggers unfiltered; classify the
entire Git comparison using explicit event base/head and checkout SHAs, not a
truncated path API or commit message. Require the base to be an ancestor of the
head and the checked-out tree to match the head before granting prose eligibility;
otherwise run full. Missing objects, malformed identities or classifier failure
block the aggregate and never grant prose eligibility. Changed classifier/workflow
code is itself subject to full verification and independent review.

Keep `Application quality`, `Local Supabase security`, `Stale-factors security`
and `Required quality gate` names stable. Preserve mandatory commands and parallel
execution. Full jobs run unless successful classification explicitly selects
prose; the prose job requires affirmative eligibility. The aggregate uses
`always()` and all job dependencies: full requires classification, application,
core database and stale-job success, both successful teardown outputs and prose
unselected. Prose requires classification/prose success, all three full jobs
unselected and no teardown outputs. Unknown routes, failures, missing outputs,
cancellations and unexpected skips cannot pass. Summaries identify route,
compared SHAs and unexecuted groups.

#### Mandatory runtime partitions

The [canonical inventory](../../scripts/lib/runtime-matrix-plan.mjs) feeds the
unchanged unpartitioned `pnpm test:runtime` route and two fixed GitHub CI selections:
`--partition=core` and `--partition=stale`. No arbitrary fixture exclusions are
supported. Reject invalid, duplicate, empty, overlapping or incomplete selections
before starting child processes. Every discovered fixture remains mandatory;
[inventory tests](../../scripts/lib/runtime-matrix-plan.test.mjs) prove the disjoint
union, while [runner tests](../../scripts/lib/runtime-matrix-diagnostics.test.mjs)
retain invocation, cleanup-gated restart, diagnostic identity and timeout checks.

On the full route (including governance, CI, security, mixed and uncertain
changes), both Ubuntu jobs run in parallel with the same pins, Chromium,
synthetic Edge configuration, Auth policy and complete migrations. The
[QA matrix](11_QA_TEST_PLAN.md#verification-applicability) maps checks by
change type. Only the narrow prose case above uses the alternate route.

- **Stale-factors security** runs three FEAT-003 pairs in order on a fresh stack.
  Run [stale factors](features/FEAT-003_ORGANIZATION_ADMIN_AND_MFA_ONBOARDING.md#stale-unverified-factor-entry-and-cancellation)
  first, then [current factor](features/FEAT-003_CURRENT_FACTOR_SESSIONS.md)
  and [provider uncertainty](features/FEAT-003_ORGANIZATION_ADMIN_AND_MFA_ONBOARDING.md#provider-uncertainty-investigation).
  Each cleanup probe immediately precedes its journey. Every mode keeps its
  original diagnostic index, timeout and worker restart. Failure or missing
  cleanup evidence stops subsequent modes on that runner.
- **Local Supabase security** runs every other mode in its original order,
  including newly discovered fixtures by default. SQL/RLS, A010/H002 and
  no-send artifact preparation stay here.

Each journey creates its own synthetic state. The two moved pairs now follow
stale-factor cleanup instead of earlier core activity. They retain within-journey
state, foreign-state checks and provider-residue assertions. This schedule
does not reproduce historical cross-mode cache or database activity. A failure
in one job cannot excuse a failure or omission in the other.

Both jobs retain their 50-minute limits, pre-runtime type checks, final database
lint and generated types after successful reset even on runtime failure, and
unconditional blocking teardown. The [workflow contract](../../scripts/lib/runtime-ci-isolation.test.mjs)
and [aggregate tests](../../scripts/lib/ci-gates.test.mjs) cover failure propagation.
Cancellation or unproved cleanup never establishes success.

Recheck actual branch protection/rulesets before publication and integration;
never change settings as part of routing. A skipped check is not test evidence.
If required-check configuration cannot represent the route reliably, retain full
verification until a separately authorized compatible decision. Main push and
manual-dispatch runs remain full; a manual run cannot substitute for final-head
PR checks. Exact post-merge checks, fixture cleanup and teardown remain necessary
for integration, separately from PR completion.

### Local setup and database safety

Use Git, Node `24.14.0` ([CI](../../.github/workflows/ci.yml)) and pnpm
`11.28.10` ([package](../../package.json)). From the intended checkout root
run `pnpm install --frozen-lockfile`. On Windows use `pnpm.cmd` if PowerShell
blocks the script shim. For publication see [secret scanner setup](#2-source-control-model).

#### Local browser demo

Complete [local setup](#local-setup-and-database-safety) first.
The [browser runner](../../scripts/run-e2e.mjs) uses Playwright 1.61.1 with
installed Edge on Windows. Elsewhere install its Chromium once with
`pnpm exec playwright install chromium`.

1. Run `node scripts/run-e2e.mjs --demo` from the checkout root outside CI.
   Check the printed path, HEAD and any local changes against your intended
   revision. The runner builds the full app in a temporary directory. Wait for
   `Ready at http://127.0.0.1:4173`. This checks that GET `/` returns this
   run's unique build and the sign-in form loads. If occupied, leave the listener
   alone. Set `FLYEYE_E2E_PORT` to a free port (1024–65535) for this process
   and retry. Use a free port for the automated checks too.
2. Use only the tab it opens. Select **Sign in securely** with the prefilled
   synthetic student. Check **Synthetic Flight School**, **Student dashboard**
   and the primary navigation. Open **My Credentials** and expect
   **No credentials on record.** Never enter real credentials.
3. Close the demo tab. Wait for `Demo stopped` and the terminal prompt. The runner
   closes its browser, stops its own preview and removes its temporary build.
   The URL should no longer respond. If it does, check ownership before acting.

The runner supplies `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
Playwright answers synthetic requests in that tab. Port 55321 is a fixture
address only. No environment file, persistent account, Docker or database is
required. Plain `pnpm dev` starts Vite without the fixture.

For the FEAT-009 comparison, run `node scripts/run-e2e.mjs --reviewer-demo` instead.
Use the same startup and shutdown checks. Sign in with the prefilled synthetic
reviewer and open **Personnel Credentials**. In **Review queue**, search for
**Instructor** and select **Apply filters**. Switch **Show** to **Missing required**
and apply again to see the instructor’s missing items. Select **Reset**, then
**Compare submissions** for Synthetic Member.
Check the approved and pending mother licenses, first medical submission and
**View pending evidence**. The sample PNG is one pixel.

For automated desktop and mobile regression run `pnpm test:e2e` after shutdown.
Both paths use synthetic responses. They provide no evidence of live Auth,
protected operations, device behavior or logging. Use [QA applicability](11_QA_TEST_PLAN.md#verification-applicability)
for separate SQL and runtime checks.

#### Local Supabase

Before any local Supabase start, stop, restart, reset or fixture run, establish
the exact repository/project, ports, containers/volumes, data and service users
through non-sensitive inspection. A loopback URL, synthetic data or running
container does not establish disposability or permission to interrupt it.

Local Supabase development services may bind to `0.0.0.0` and use shared
development credentials. Keep this stack synthetic-only and network-restricted;
never copy its credentials or startup output into source, prompts, screenshots,
logs, staging or production.

- Reset only a verified disposable synthetic target whose disposal is authorized
  for the task, including an already approved disposable fixture lifecycle.
- Never reset, stop, reconfigure or run mutating fixtures against a stack occupied
  by other work, shared, unknown or valuable. Use the existing disposable CI job or
  an authorized isolated environment. A Git worktree alone does not isolate
  Supabase resources; a backup alone does not authorize their destruction.
- Keep hosted targets, real data, destructive operations and uncertain cleanup
  under the hard stops in [AGENTS.md](../../AGENTS.md). Do not repeatedly ask to
  reset an occupied stack when disposable CI can supply the required evidence.

For an authorized disposable local target, configure ignored environment files
from the checked-in examples only when absent; preserve existing values. Keep
frontend values browser-safe and the Edge origin exact and loopback-only. See
[`.env.example`](../../.env.example) and [Edge environment example](../../supabase/functions/.env.example).
Do not print credentials from environment files or Supabase startup/status.

Start the target with `pnpm db:start` using suppressed credential-bearing output,
then run the selected checks. The complete `pnpm verify:database:running` group
resets and rebuilds it; `pnpm test:runtime` creates/deletes synthetic records and
restarts the stack for fixture isolation and readiness recovery; it is not
read-only. `pnpm db:types:check` compares generated types;
`pnpm db:types` writes them and is an implementation action. Stop only services
owned by the task and verify fixture cleanup even after failure. Use reviewed
fixed-stage diagnostics, not raw provider output. FEAT-001-specific Auth/TOTP
controls and assertions remain in [local security testing](features/FEAT-001_LOCAL_SECURITY_TESTING.md).

### Disposable local stale-factors observation

The [local target guard](../../scripts/lib/local-stale-target.mjs) permits only
`--stale-factors --local-stale-target <absolute-receipt-path>` with diagnostics
enabled and without CI impersonation. Other provider modes retain their CI gate.
Apply [database safety](#local-setup-and-database-safety).
Preparation, execution and resource teardown require their applicable owner scope;
the receipt records operator attestation, not independent proof of authorization.

Use a fresh source workspace directly under the system temporary directory,
named `flyeye-stale-<32 lowercase hexadecimal characters>`. The
[preparation helper](../../scripts/lib/local-stale-preparation.mjs) reuses the
unchanged verified Linux startup artifact only for its exact
`flyeye-nosend-p3d1` project, `flyeye-nosend-p3d1-isolated` network and fixed ports.
Reject existing profile resources before creation and acquire the exclusive
`flyeye-stale-profile.lock`; never adopt an occupied stack. Fresh immutable IDs,
creation times and the unique workspace establish each run's ownership.

The [workspace copier](../../scripts/lib/local-stale-workspace.mjs) requires the
reviewed source digest, copies application/fixture/template inputs and all
migrations, and excludes environment files, Git/history and retained artifacts.
Dependencies are copied privately (maximum 1 GiB), without installation or builds.
Only the project, profile addresses and disabled seeding differ from the original
configuration; Auth/MFA rates, templates and Edge policy remain intact. Startup
applies the copied migrations and must yield exactly DB/Auth/Kong/mail/REST with
loopback bindings and non-relaying Mailpit. The existing fixture uses the standard
pinned CLI for its Edge worker with the explicit owned network and no inspector.
The patched CLI override belongs only to the startup child.

`local-stale-target.json` in that workspace contains only: `version: 1`,
`purpose: "one-local-stale-factors-observation"`, canonical `root`, `projectId`,
`approvedAt` (UTC whole seconds, before resource creation), `expiresAt` (at most
one hour later), `configSha256`, local Docker `daemonId`, full `networkId`,
`containers` mapping `db/auth/kong/inbucket/rest` to full IDs, integer `ports`
mapping `api/database/mail`, and owned named `volumes`. Label the network
`flyeye.fixture.owner=<workspace-basename>` and set its default host binding to
`127.0.0.1`. The receipt must match the preparation lease.
The guard checks actual identities, freshness, sharing, loopback bindings, mail
isolation and empty Auth/organization/Storage data before reading Supabase status
credentials or starting fixture operations. Inspection output stays suppressed.
Only Kong may bind the four reviewed recovery, invite, magic-link and
password-change notification template files read/write. The
[template guard](../../scripts/lib/local-stale-template-mounts.mjs) requires exact
private-workspace sources and container destinations, pinned content hashes,
regular single-link files with no symlink components, private ownership and no
other container attachment. Extra mounts, aliases, unknown inspection shapes,
sharing and changed content fail closed. Other writable bind mounts remain denied.
Attachment checks inspect only IDs and mount metadata for all containers,
including stopped containers, and compare exact sources. At most 100 containers
and 100 mounts per container are accepted; missing, duplicate, malformed or
changing inventories fail closed. A source-path `volume` filter is not evidence
of bind-source exclusivity.
Inventory source syntax accepts canonical POSIX paths and fully qualified Windows
drive paths independently of the runner OS, without rewriting sources. Relative,
UNC, device and ambiguous forms fail closed; protected template mappings retain
their exact private-workspace checks.
This exception changes neither the CLI artifact nor template contents.

An exclusive `local-stale-target.consumed` marker prevents reuse, including after
failed resource preflight; do not remove it to retry. Preserve sanitized evidence
and perform separately authorized owned-resource teardown. The preparation helper
attempts teardown on settled failures, verifies existing resources and source/
artifact integrity, and removes only proven owned resources. The resource
comparison ignores mount-array ordering, preserving every field and duplicate.
Startup failures return only bounded exit/signal/error codes and fixed output
categories; missing, unreadable, oversized or ambiguous evidence cannot establish
a cause. Command output and error messages are never returned. The observation
callback must settle all child processes and return `{exitCode, childrenSettled:true}`,
including nonzero exits. Startup timeout, callback rejection or missing settlement
retains the workspace/lease and reports uncertain cleanup for a separate recovery
decision. Preparation and callback execution require Linux x64 with pinned Node;
imports and synthetic tests do not authorize either. Local failure output
adds only the bounded bootstrap trace; provider logs remain CI-only. Fixture
requests, assertions, timeouts and cleanup retain their existing contract.

### Gate implementation and diagnostics

Application tests enforce repository-level statement, branch, function, and
line coverage floors in `vite.config.ts`. ESLint owns function complexity,
nesting, parameter, and length limits. Existing hotspots are named in the code
checker with exact no-growth ceilings; exceptions do not establish acceptable
patterns for new modules. Threshold changes require a reviewed explanation and
must not hide untested authority, tenancy, audit, calculation, or workflow
logic.

Feature runtime fixtures are registered by filename rather than by repeatedly
editing the workflow. The runtime-matrix runner emits only the fixed fixture
identifier, pass/fail result and allowlisted fixed-stage diagnostics; other child output is discarded to keep
credentials, provider payloads, messages, links, QR material, and local stack
output out of CI logs. Diagnose failures locally with reviewed sanitizers or
fixed-stage diagnostics in disposable CI when the local stack is occupied.
Never print raw child errors or payloads to diagnose a failure.

The schema-wide pgTAP guard discovers ordinary and partitioned tables in the exposed `public` and `graphql_public` Data API schemas and fails if any lacks enabled RLS. The general scanner uses the MIT-licensed Gitleaks CLI `8.30.1`, pinned by version and official Linux archive SHA-256, on a full Git-history checkout with 100% finding redaction. Gitleaks is feature-complete and receives security-maintenance releases. The separately licensed Gitleaks Action is not used. The browser-specific scan separately rejects Supabase secret-key values, service-role JWTs, and forbidden browser environment names in source, HTML, and compiled output. `pnpm check:browser-secrets` also runs synthetic scanner regressions and a redacted general scan of `dist` to cover other recognized provider keys injected during builds.

SAST/CodeQL, broader license review, SBOM generation, configuration scanning, staging smoke/DAST, artifact promotion, and deployment remain later pre-pilot gates. They must not be described as passing until implemented and evidenced.

CI optimization must preserve useful parallelism and a stable required-check
name rather than collapsing all verification into one opaque shell command.
The [route-aware aggregate](#ci-routing-and-required-checks) preserves the full
application/database gate and explicitly reports the narrow prose exception. Green
CI plus the local evidence and separate-agent review permits the agent to mark
the PR ready for merge review. CI cannot merge, deploy, or approve production.

The target release pipeline is:

```text
Formatting/documentation/lint/type checks
 -> React/Vite build
 -> unit/component tests
 -> SQL, RLS, Edge Function, integration and tenant-isolation tests
 -> generated database type drift check
 -> migration safety check
 -> SAST/CodeQL and secret scan
 -> dependency/license review and SBOM
 -> infrastructure/configuration scan
 -> package artifact
 -> staging deployment
 -> smoke/E2E/DAST
 -> human approval
 -> production promotion
 -> smoke/metrics/rollback watch
```

Use OIDC/short-lived federation for CI-to-cloud authentication, not permanent publish credentials.

## 4. Environments

| Environment | Purpose                                                                    | Data                                                                                       |
| ----------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Development | Local Vite plus local Supabase CLI or isolated dev project                 | Synthetic only                                                                             |
| Staging     | Separate frontend deployment and Supabase project for release/security/UAT | Realistic synthetic or approved anonymized pilot-like data; never unapproved customer data |
| Production  | Separate frontend deployment and Supabase project                          | Approved real customer data                                                                |

Track PR verification, verified main, staging readiness, hosted feature evidence,
real-data approval and release separately. Treat staging bootstrap and major
infrastructure changes as separate work. Reuse an accepted baseline only within
its [target and execution gates](features/FEAT-003_SYNTHETIC_STAGING_BASELINE.md#execution-gates).
Record redacted receipts. CI cannot establish hosted acceptance or authorize
[deployment](../../AGENTS.md#hard-stops).

Separate credentials, databases, storage, keys, monitoring, and AI configuration. Production access is least-privileged, time-limited where possible, and audited.

## 5. Infrastructure and configuration

Manage schema, RLS, functions, triggers, Storage policy, and security-relevant configuration as reviewed migrations/code. Keep service-role and external-provider secrets only in protected Supabase/CI secret stores. Use private buckets, least-privilege policies, approved frontend exposure, rate/WAF controls where warranted, database and object-backup procedures, retention, and alerts. Detect dashboard/configuration drift.

## 6. Database delivery

- Explicit reviewed Supabase CLI SQL migrations
- Staging rehearsal on representative volume
- Backup/restore status checked before risky change
- Expand/migrate/contract pattern for breaking changes
- Document data backfill, lock/time impact, rollback/forward-fix plan
- Regenerate and review TypeScript database types after schema changes
- Do not make untracked production schema or RLS edits only through the dashboard

## 7. Supabase project controls

- Separate staging and production project ownership, keys, buckets, Auth settings, email templates, redirect URLs, Edge Function secrets, and providers.
- Keep publishable keys environment-specific; remember that secrecy of a publishable key is not a security boundary.
- Treat service-role possession as privileged production access and rotate immediately on suspected exposure.
- Review migrations for RLS enablement, grants, function `search_path`, security-definer use, views, triggers, and unsafe policy widening.
- Back up Storage objects separately and test reconciliation with database metadata.

## 8. Dependency and supply chain

Pin supported versions, use lockfiles, review new packages and licenses, run vulnerability alerts, generate an SBOM per release, protect workflows from untrusted PR execution, pin third-party actions appropriately, and define update SLAs based on severity/exposure.

Exact direct dependency pins live in [`package.json`](../../package.json),
security overrides in [`pnpm-workspace.yaml`](../../pnpm-workspace.yaml), and
resolved versions in [`pnpm-lock.yaml`](../../pnpm-lock.yaml). Keep paired tooling
packages compatible with their declared peer requirements. Advisory remediation
and verification evidence belong in the bounded issue/PR linked from
[Current State](CURRENT_STATE.md).

## 9. Release process

Each release has a version, commit, artifacts/SBOM, migration, change log, risk/known limitations, test evidence, approvals, deployment time, rollback/forward-fix steps, and monitoring owner. Use the [Production Release Checklist](templates/PRODUCTION_RELEASE_CHECKLIST.md).

## 10. Observability

Capture structured application logs, metrics, distributed correlation, background-job status, database/storage health, availability tests, security signals, and business process failures. Redact secrets and restricted content. Establish dashboards and actionable alert owners before pilot.

## 11. Rollback and recovery

Frontend and Edge Function artifacts must be redeployable. Database changes need compatible rollback or a rehearsed forward-fix path. Restore drills must cover both PostgreSQL and Storage objects. A rollback is not complete until authentication, RLS, critical workflows, audit, files, and data state are verified.

## 12. Vulnerability management

Record finding, asset, severity, exploitability, tenant/data impact, owner, target date, mitigation, evidence, and closure. Critical/exploitable high issues block release. Independent penetration testing is required before unrestricted commercial availability and repeated after major security/architecture change.

## 13. Operational readiness

Before production: support rota/escalation, status/incident communications, backup and alert tests, access review, runbooks, capacity limits, provider contacts, privacy/DPA readiness, and customer onboarding/offboarding procedures must exist.
