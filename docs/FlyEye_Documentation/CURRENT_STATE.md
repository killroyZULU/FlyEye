# Current State

Snapshot checked 2026-12-12. Use [open issues](https://github.com/killroyZULU/FlyEye/issues) for current work.

- **Merged** through [#238](https://github.com/killroyZULU/FlyEye/pull/238) at [2c14efe2](https://github.com/killroyZULU/FlyEye/commit/2c14efe2cb8e91ff1f2ed99015115b72cd909c4b).
- **Verified on main** by [full push CI, attempt 2](https://github.com/killroyZULU/FlyEye/actions/runs/47368687574/attempts/2) on that commit.
- **Hosted staging** awaits [baseline acceptance](features/FEAT-003_SYNTHETIC_STAGING_BASELINE.md#first-checkpoint-acceptance). [Readiness evidence](features/FEAT-003_STAGING_TRACEABILITY.md#staging-readiness-evidence) covers a different gate. Credential AC04 remains open.
- **Release** has no [production or real-data approval](17_PRODUCT_AND_GOVERNANCE_DECISIONS.md#hosting-and-environments).

## Delivered foundation

Merged foundations include [login and RBAC](features/FEAT-001_TRACEABILITY.md), [recovery](features/FEAT-002_TRACEABILITY.md), [admin and MFA](features/FEAT-003_TRACEABILITY.md), [invitations](features/FEAT-004_TRACEABILITY.md), [profiles](features/FEAT-005_TRACEABILITY.md), [single-school isolation](features/FEAT-005_SINGLE_SCHOOL_DEPLOYMENT_TRACEABILITY.md) and [role assignment](features/FEAT-006_TRACEABILITY.md). See each record for evidence limits. Provider behavior, factor recovery/replacement and formal accessibility acceptance remain separate.

## Current product boundary

Development uses synthetic data under [security requirements](08_SECURITY_REQUIREMENTS.md). [Visual design](DESIGN.md) remains a working direction. No dispatch authority, qualified regulated review, pilot readiness or customer acceptance follows from integration.

## Structural reinforcement checkpoint

[Issue #39](https://github.com/killroyZULU/FlyEye/issues/39) owns the remaining audit
coverage and findings. Passing automated checks does not complete manual review.

[R5 inventory](features/FEAT-007_REGISTRY_IMPLICIT_WAIT_TRACEABILITY.md#r5-source-inventory), [SQL inspection limits](features/FEAT-007_TRACEABILITY.md#sql-inspection-boundary), aircraft-read investigation and R6–R8 remain distinct from [merged guidance](https://github.com/killroyZULU/FlyEye/pull/207). Earlier provider failures and the historical FEAT-004 cause remain unresolved. See the [previous checkpoint](https://github.com/killroyZULU/FlyEye/blob/2c14efe2cb8e91ff1f2ed99015115b72cd909c4b/docs/FlyEye_Documentation/CURRENT_STATE.md#structural-reinforcement-checkpoint) for historical corrections and runs.

## Aircraft and dashboard integration

[Aircraft records and documents](features/FEAT-007_TRACEABILITY.md#final-integration-evidence) and the [authenticated dashboard](features/FEAT-008_TRACEABILITY.md#reconciliation-verification) are integrated. See [screen delivery evidence](features/FEAT-008_TRACEABILITY.md#deferred-screen-delivery-evidence). [Add/Edit #197](https://github.com/killroyZULU/FlyEye/pull/197) is separate. [Discovery #22](https://github.com/killroyZULU/FlyEye/issues/22) needs qualified school workflow evidence.

## Credential planning

- [Delivery plan](features/FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#delivery-slices) and [acceptance rows](features/FEAT-009_TRACEABILITY.md#acceptance-and-planned-evidence) define the boundaries.
- S1 [#228](https://github.com/killroyZULU/FlyEye/pull/228) merged with [passing push CI](https://github.com/killroyZULU/FlyEye/actions/runs/45028002105). S2 [#230](https://github.com/killroyZULU/FlyEye/pull/230) merged with [owner evidence](features/FEAT-009_TRACEABILITY.md#s2-owner-acceptance-checkpoint). Its [merge run](https://github.com/killroyZULU/FlyEye/actions/runs/46415248830) failed in the runtime matrix. The later verified main above contains both slices.
- [Staging reconciliation #232](https://github.com/killroyZULU/FlyEye/pull/232) and [first-run support #236](https://github.com/killroyZULU/FlyEye/pull/236) are merged. [Hosted AC04 #229](https://github.com/killroyZULU/FlyEye/issues/229) still needs an accepted baseline, separately reviewed and authorized credential-owner staging path, synthetic upload, authorized retrieval and denial to another user. S3 reviewer decisions and S4 expiry and delivery are separate work.

## Open decisions requiring external evidence

- Current regulatory sources, approved school workflows, and retention requirements
- Pilot school agreement, named sponsor, baseline metrics, and authorized source artifacts
- Aviation-approved permission and separation-of-duties matrix
- Minor-student authority/consent, safeguarding, access, retention, correction, and rights procedures
- Production hosting, Supabase region/plan, email delivery, domain, recovery commitments, and cost
- Customer export, deletion, and end-of-contract procedures
- Weather/NOTAM provider, licensing, provenance, and freshness rules

See `17_PRODUCT_AND_GOVERNANCE_DECISIONS.md` for active decisions and `14_PRODUCT_ROADMAP.md` for planned sequence.
