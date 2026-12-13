# AI-Assisted Development Guide

## Operating model

FlyEye uses contract-first vertical slices. For one user outcome, implement only the required data, protected server behavior, frontend, authorization, audit, tests, observability, and documentation.

Use the [requested endpoint](../../AGENTS.md#delivery-workflow). A question or local experiment stays within that boundary. For delivery, proceed through planning, implementation, verification, review and publication in one run where possible. Apply [hard stops](../../AGENTS.md#hard-stops) only to affected steps. Keep earlier approvals within their original targets and limits.

## Required context

Follow the [task route](README.md#task-routing) for all affected concerns. Inspect the applicable instructions and the workflow actually present in the selected checkout.

## Planning and tracking

For PR delivery, reuse or create one issue per outcome in the [FlyEye Delivery project](https://github.com/users/killroyZULU/projects/1), linking the PR with `Closes #<issue>`. Use dependencies for real blockers. Issues link canonical contracts and evidence; they do not duplicate requirements or become another status authority.

Before changes, declare outcome/scope, acceptance criteria, exclusions, assumptions, risks, affected files, dependencies, stopping conditions and the completion boundary. Use the existing feature contract for discovery/design. A bounded correction records only changed behavior, assumptions, risks and verification; do not repeat feature planning or create another specification without a material contract change. Record a multi-session plan and next action in the delivery issue or local task handoff. Fix in-scope findings directly. Separate new outcomes.

### Integration checkpoint

Before starting another delivery slice, refresh `main` and inspect open PRs, their bases, dependencies, linked issues, review findings, and CI. Identify which are in progress, blocked, ready for a merge decision, or intentionally deferred. Open discovery and audit issues alone do not block unrelated delivery.

Keep one active implementation by default where files, contracts or environments overlap. Safe read-only work may proceed. Finish corrections and review, then surface the merge decision. Explicit direction to defer or proceed permits another slice. Record the disposition in the PR. Green CI or a request for the next task grants no merge authority.

Start or continue a task branch from verified current `main` unless directed to stack. Preserve unrelated work.

Use stacked or parallel delivery only when explicitly directed. For a stack, record each parent PR, base branch, merge order, and eventual `main` target in the PR descriptions. Do not build on an unmerged prerequisite without that direction. For parallel work, identify overlapping files or contracts and the integration order. Recheck these relationships as branches change.

## Feature workflow

### 1. Discover and specify

Identify the user outcome, scope, non-goals, assumptions, verified and unresolved rules, workflow/state, data changes, permissions, tenant boundary, privacy classification, abuse cases, audit events, edge cases, migration risk, tests, and affected files.

Use existing requirement and decision IDs. A material architecture change requires an ADR. Unsupported aviation or legal authority remains unresolved.

### 2. Design the vertical slice

Choose the smallest design that satisfies the approved outcome and existing architecture. Show database/RLS, protected-function, frontend, test, documentation, rollback/forward-fix, and observability impact. Prefer existing patterns and dependencies.

### 3. Implement

Use versioned SQL migrations, generated database types, existing Edge Function patterns, shared schemas, and synthetic fixtures. Cover loading, empty, error, unauthorized, conflict and success states where applicable. Ordinary browser roles receive only explicitly approved low-risk operations under tested RLS.

For a new dependency, record its purpose, maintenance, vulnerability posture, license, operational or bundle impact, and why an existing dependency is insufficient.

### 4. Verify

Use [QA applicability, tiers and evidence reuse](11_QA_TEST_PLAN.md#verification-applicability)
to select the matrix and record the environment supplying each result. Use
[DevSecOps setup and database safety](10_DEVSECOPS_GUIDE.md#local-setup-and-database-safety)
before executing commands. A missing local database result may be supplied by
disposable CI under that policy; it cannot be marked passed before execution.

### 5. Review

A separate agent reviews the stable diff for scope, requirements, security, tenancy, privacy, aviation assumptions, authority, audit, migration safety, test gaps, accessibility, dependency risk, and documentation quality. Correct in-scope findings and reverify affected behavior.

Agent review is technical evidence, not qualified independent human review or risk acceptance. Qualified people remain necessary for legal, aviation, real-data, production, penetration-test, or formal-compliance claims that inherently require their judgment or evidence.

### 6. Publish

For PR delivery, apply the [prepublication checks](10_DEVSECOPS_GUIDE.md#2-source-control-model). Inspect the complete diff and worktree, stage only scoped files, commit, push the task branch, open a review-ready pull request linked to the bounded issue, and follow required CI through green. Publication ends at the merge decision unless merge authorization is already explicit.

The handoff reports what changed, checks/review, branch/commit/PR and push state, changed/untracked files, limitations and the next owner decision. Distinguish review-ready publication from integration and separate release/real-data acceptance.

### 7. Integrate when authorized

Before each authorized merge, verify the current head and base, final diff, resolved blocking review findings, mergeability, and required CI for the resulting integration. Resolve drift and reverify affected behavior before merging. Follow any specified merge order and stop the sequence on failure.

After each merge, verify the resulting `main` commit and required post-merge CI before merging the next PR or starting dependent work. Retarget stacked children as needed, reconcile them with updated `main`, and obtain fresh checks and review for changed integration behavior. Verify linked issue closure only when its acceptance criteria are fulfilled; an intermediate stack merge or partial umbrella fix does not close the overall outcome.

Update stale canonical status, confirm the final remote state, and refresh a clean local `main` without disturbing unrelated work. Report any remaining PRs and their disposition. Branch deletion and release remain outside integration authorization under `AGENTS.md`.

## Documentation behavior

Follow [Documentation Standard](DOCUMENTATION_STANDARD.md). Make the smallest canonical update. Active disposition belongs in the issue/PR; Current State links it and records completed integration when next touched. Keep transient review/merge status out of specifications.

## Status reporting

Default to the outcome, evidence gained, remaining blocker if any, and next action. Report other features only on request or when they materially block the task. A progress update requests no permission.

Weighted reporting is optional for multi-stage work with a stable endpoint. Define milestones, weights totaling 100% and acceptance conditions up front. Credit only completed evidence, reopen invalidated milestones and retain the denominator unless the owner changes scope. Report the changed plan before continuing. Integration credit requires passing post-merge checks. Task completion implies no release readiness.

## Policy adoption

After authorized merge and passing exact-main checks, record the immutable policy SHA, integration run and short change summary in the policy PR. Track active FlyEye development chats by task and worktree there or in the handoff. Wait for a safe checkpoint in any write or hosted operation. Contact chats only with owner authorization. Dormant chats adopt on resumption.

Before new implementation, read the applicable AGENTS hierarchy and task route at that SHA. Acknowledge in the task or PR with repository/worktree, branch/head, policy SHA/run, files read, actual branch workflow version, scope, overlap, conflicts, retained and invalidated evidence, unchanged permissions and any blocker. Preserve goals and evidence limits. Reading grants no branch sync, reset, rebase, merge, deployment, scope expansion or check waiver. Use normal authorized Git policy for reconciliation before dependent work.

Finish rollout when every active chat acknowledges or is explicitly deferred with reason. If a rule is missed or conflicts, halt rollout. If authorized, revert only the policy change through normal review and verification. Have adopters acknowledge the restored policy SHA and passing integration run.

## Implementation order

The sequence lives in [Product Roadmap](14_PRODUCT_ROADMAP.md); current work and
blockers live in [Current State](CURRENT_STATE.md) and linked issues. Do not
maintain a second ordered backlog in this guide.

## Prohibited patterns

- Whole-application or whole-module generation without a bounded contract
- Frontend-only authorization or authoritative validation
- AI-invented aviation, aircraft, legal, privacy, or operational rules
- LLM-based authoritative calculations or approvals
- Production/customer data in development or prompts
- Manual undocumented production database changes
- Service-role credentials in browser code
- Massive unrelated refactors inside a feature
- Microservices, Kubernetes, native applications, or new platforms without evidence and an ADR
- AI self-approval of merge, deployment, production, or regulated risk
- Documentation that repeats global rules or stores a conversation history
