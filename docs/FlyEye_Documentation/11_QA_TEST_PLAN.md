# QA and Test Plan

## 1. Quality objective

Prove that FlyEye performs approved workflows correctly, protects tenant and personal data, preserves trustworthy records, handles exceptions and weak connectivity, recovers from failure, and remains usable by actual flight-school roles. Passing tests are evidence, not an automatic claim of aviation correctness or production approval.

## 2. Test levels

| Level             | Focus                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| Unit              | Domain rules, calculation, expiry, state transitions, validation                               |
| Property/boundary | Envelope limits, dates, units, rounding, statuses                                              |
| Mutation          | Strength of safety-relevant calculation/rule tests                                             |
| Component         | Forms, states, accessibility, client behavior                                                  |
| Integration       | Supabase Auth, Data API, PostgreSQL functions, Edge Functions, Storage, PDF, providers         |
| Authorization     | Every RLS policy, Edge/RPC command, role/permission/record scope, positive and negative        |
| Tenant isolation  | School A attempts all direct and protected read/write/search/download/export paths on School B |
| Contract          | Generated database types and Edge Function request/response schema compatibility               |
| End-to-end        | Complete role workflows through browser and API                                                |
| Security          | Injection, XSS, CSRF, auth/session, upload, abuse, DAST                                        |
| Privacy           | Export, correction, retention, deletion/blocking workflows                                     |
| Offline/sync      | Loss, retries, duplicates, conflicts, stale data, queued files                                 |
| Performance       | Concurrent sessions, dashboards, submission, PDF/export, jobs                                  |
| Recovery          | Backup restore, integrity, RPO/RTO measurement                                                 |
| Usability/UAT     | Realistic users, tasks, errors, terminology, acceptance                                        |
| AI                | Accuracy, hallucination, prompt injection, leakage, schema/failure behavior                    |

## 3. Test environments and data

Automated tests use synthetic data in local or dedicated test Supabase environments. Committed runtime fixtures obey the one-school deployment invariant. Cross-school adversarial cases use rollback-only database transactions or separate isolated test deployments. Test data also covers overlapping names/IDs, multiple roles, expired/current documents, concurrent revisions, boundary calculations, and adversarial files/text. Production data is not copied into development.

## 4. Critical scenarios

- Expired aircraft document, medical, licence, or qualification
- Instructor not authorized/assigned for the selected activity
- Missing loading value; exact weight/CG boundary; invalid unit/configuration version
- Record returned, resubmitted, approved, cancelled, and reopened
- Aircraft/configuration changes between draft and submission
- Duplicate/idempotent submit; two reviewers race; stale version
- Connectivity loss during edit/upload and sync conflict
- Finalized assessment reopened; student tries to edit instructor result
- AI suggestion rejected/unavailable/maliciously prompted
- Audit write fails; backup restore; provider outage
- Valid user from another tenant tries list/search/direct ID/file/export access

## 5. Weight-and-balance verification

Every formula and unit has a documented approved source. Verify representative and boundary examples with qualified aviation personnel. Use decimal arithmetic, explicit rounding, snapshot reproduction, property tests, and mutation testing. Changes to engine/configuration schema require aviation-SME and technical review.

## 6. Performance test baseline

Before commercial pilot, rehearse approximately 100 authenticated sessions, 50 concurrent dashboard reads, 25 record submissions, 20 document-generation requests, and representative data such as 10,000 dispatch records, 25,000 assessments, and 100,000 audit entries. Tune these scenarios to measured usage and infrastructure; they are starting targets, not capacity guarantees.

## 7. Entry and exit criteria

Feature test entry: approved specification, traceable acceptance criteria, deployable build, migration/test data, and known dependencies.

Feature publication exit: the [applicable verification](#verification-applicability)
and required CI gates pass; affected RLS, protected functions, permissions,
tenancy, Storage, and audit are verified; separate-agent review findings are corrected; no unresolved
hard stop remains; and docs/traceability are updated. Aviation or other
qualified-human acceptance is required only for the regulated or formal claim it
covers, not for ordinary local feature publication.

Pilot release exit additionally requires security review, recovery drill, incident tabletop, UAT approval, monitoring/alerts, support runbooks, and signed pilot readiness.

## 8. Defect severity

| Severity | Definition                                                                                                    | Action                               |
| -------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Critical | Data loss, wrong authoritative result, auth bypass, cross-tenant access, RCE, unsafe workflow authority       | Stop release/pilot; immediate triage |
| High     | Unauthorized change, exposed restricted data, broken audit, core workflow unavailable, exploitable high issue | Block release                        |
| Medium   | Recoverable workflow/reporting/permission inconsistency with limited impact                                   | Fix or time-bound accepted plan      |
| Low      | Cosmetic/copy/minor inconvenience                                                                             | Prioritized backlog                  |

## 9. Test evidence

Store requirement ID, test ID, build/commit, Supabase/frontend environment identifiers, migration version, preconditions/data, steps or automated test link, expected/actual result, artifacts, tester, date, defect link, and reviewer. Evidence must be reproducible and privacy-safe.

### Verification applicability

Select checks from the actual diff and affected behavior, not the branch name.
Use the union of rows for mixed changes. The approved specification and security
requirements may add evidence; this table cannot waive them.

At kickoff record the endpoint, highest applicable risk, checks, approvals and
stop conditions. Risk adds evidence within the [verification tiers](#verification-tiers).
It never reduces the matrix, independent review, security or CI requirements.

- **Small** (typo, docs or isolated styling). For delivery use one PR and separate review with the applicable checks below. Check affected visuals and accessibility where relevant. Governing instructions still take full CI.
- **Normal** (feature slice). Add a focused end-to-end demonstration of the user flow, including meaningful failures. Group routine local checks in one run where practical.
- **Sensitive** (private uploads, authentication, permissions, migration or deployment). Include relevant flow checks and verify allowed and denied behavior, isolation, audit, failure recovery and applicable staging, backup and rollback evidence. Agree on target, actions, evidence and stops first. Group approvals only where the governing contract permits.

Every change requires documentation/link/budget checks, applicable formatting,
diff review, the [prepublication secret gate](10_DEVSECOPS_GUIDE.md#2-source-control-model),
and separate agent review. Report formatter exclusions honestly; a skipped file
is not a formatting pass.

| Change                                                                                           | Local verification before publication                                                                                     | Database/runtime evidence                                                                                                                                      |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documentation, guidance, or templates only                                                       | Documentation checks and manual review of changed rules, links, examples, and decision paths                              | No local reset or runtime run for prose alone; changed behavioral requirements must be assessed under the affected rows below                                  |
| Presentation/UI behavior                                                                         | `pnpm verify:app`, including affected component, state, accessibility-supporting and browser scenarios                    | Unchanged database behavior needs no duplicate local run; auth/permission/command changes also use the protected row                                           |
| Protected server/data behavior, authentication, authorization, migrations, RLS, Storage or audit | `pnpm verify:app` and affected handler/contract checks                                                                    | Complete database gate on a verified disposable target, plus feature-specific positive, negative-authorization, cross-school, replay/race and cleanup evidence |
| Tooling, dependencies, build, CI or test configuration                                           | Focused tool/regression checks and the application or database groups whose inputs or execution changed; both when shared | Exercise affected fixtures, configuration and environment behavior; review the gate itself rather than relying only on the tool's own success                  |

A local-only proof reports its actual scope, applicable local results, cleanup
and any missing publication evidence. It does not trigger publication or satisfy
a PR or release gate. For every row submitted for delivery, **the full PR CI route must pass on the final head**, including
Application quality, Local Supabase security, Stale-factors security and Required quality gate, except
for the strictly eligible [non-normative prose route](#non-normative-prose-ci).
Post-merge CI remains full on the merge commit. Local applicability does not
permit additional CI skips, a reused PR status or weaker coverage/security thresholds.
The workflow and commands are described in [DevSecOps](10_DEVSECOPS_GUIDE.md#3-pull-request-pipeline).

For database changes inspect affected migrations, grants, policies, views,
triggers, privileged functions and generated types. Verify scope, secrets and
cleanup for each affected environment.

When the local stack is occupied or its disposability is uncertain, preserve it
and use authorized isolated verification or the existing disposable CI job for
database/runtime evidence. Run safe applicable local checks first; record the
database evidence as pending until CI passes. Publication to obtain CI is not a
completed verification claim. Follow [database safety](10_DEVSECOPS_GUIDE.md#local-setup-and-database-safety);
unavailable required evidence blocks delivery, never justifies an unsafe reset.

### Non-normative prose CI

The PR-only exception initially permits spacing/reflow of existing plain
retrospective bullets in `16_CHANGE_LOG.md`, below `## Unreleased`, with exactly
the same words, punctuation, order and block boundaries. The introduction and
headings stay byte-identical. The classifier accepts a small grammar of past-tense
entries and two-space letter-led continuation lines; unfamiliar syntax takes
full CI. It cannot infer that arbitrary wording is harmless. Ordinary typo,
wording, evidence-link or acceptance-claim changes therefore still take full CI.

Only that exact tracked regular-file path may change. No added/deleted/renamed
file, mode change, code/inline example, link, HTML, table, nested list, hard break,
tab, control character or normative block can use this exception. Requirements,
governance/security instructions, application code, CI/configuration, dependencies,
migrations, mixed or ambiguous changes retain full verification. Markdown
extensions, labels and author assertions do not establish eligibility. Independent
review still checks meaning and scope; ambiguity requires full CI.

Fresh prose CI runs frozen installation, formatting, documentation/link/budget
checks, general secret scanning and classifier/gate regression tests. Summaries
report application/database groups as not executed, never as tested. The complete
comparison and both contents must establish eligibility; missing history or
invalid classification blocks the aggregate. Main pushes and manual runs always
use full CI. Changes to this policy, its classifier, tests or workflow must
themselves pass the existing full application/database checks; they cannot
validate themselves through the shortcut. No production or real-data acceptance
is changed.

### Evidence reuse

Record detailed evidence once with its original target, environment and result.
For each expensive check group, identify the relevant source, tests/fixtures,
contracts, lockfile/dependencies, tool versions, configuration and environment.
Reuse earlier local results only when a reviewed comparison establishes that
these inputs and the behavior under test are unchanged. Record the compared
targets, relevant diff and reason in the PR or traceability; do not relabel an old
run as a run on the new commit. If equivalence is uncertain, rerun the group.

A narrative or evidence-link edit alone does not invalidate unrelated application
or database results. A changed acceptance criterion, security rule, executable
example or configuration may do so even without a source-code edit. Always
rerun affected documentation/format/diff checks and the mandatory secret gate;
required final-head and post-merge CI are never replaced by reused local evidence.

### Verification tiers

Use three explicit tiers so failures do not create unnecessary full-matrix runs
or Founder/Product Owner prompts:

1. **Focused:** the smallest checks proving an implementation or correction.
2. **Feature:** all feature-specific unit, component, SQL/RLS, handler, runtime,
   tenant, replay/concurrency, accessibility-supporting, privacy, and secret
   evidence required by the approved specification.
3. **Final matrix:** the union of applicable local groups and required CI above
   once the review target is stable for delivery; identify which environment supplies each result.

During an approved local-delivery envelope, a failed check returns to focused
diagnosis and correction automatically. Run affected focused checks, then the
feature tier if needed, and one final applicable matrix after the implementation
stabilizes, using the evidence-reuse rule above. Ask the Founder/Product Owner for another decision only if
the failure reveals a material stop condition, requires scope or authority
expansion, or cannot be resolved safely inside the envelope.

## 10. Pilot quality metrics

- No critical defects and no unresolved exploitable high vulnerability
- Zero cross-tenant access and lost accepted records
- 100% significant workflow transitions audited
- ≥95% critical-task success before commercial release
- SUS ≥78
- ≥99% pilot availability excluding approved maintenance
- ≥80% reduction in incomplete/inconsistent required fields
- ≥30% reduction in median documentation-processing time
- ≥90% eligible assessments completed within 24 hours (subject to pilot agreement)

## 11. Responsibility

AI may generate tests and perform a separate agent review. For bounded local
changes, that review plus required automated verification is the default
technical and Git-publication gate; the implementation context must not be the
only reviewer of its own tests. An agent review is not qualified independent
human review and cannot grant formal regulated acceptance, merge, deployment,
real-data use, or production approval.

Human escalation is required when a material defect or specification conflict
cannot be corrected safely inside the bounded outcome; required evidence is
unavailable; an unsupported aviation-authoritative or operational-safety rule is
needed; or a regulated, legal, real-data, hosted, production,
penetration-test, or formal-compliance claim inherently requires a qualified
person. A local synthetic schema, migration, RLS, grant, role, membership,
tenant-authority, privileged-function, security, privacy, or
accessibility-supporting change does not trigger human review by category alone;
it must instead pass the applicable automated negative/tenant evidence and
separate-agent review.
