# FEAT-009 Traceability

## Evidence boundary

The [contract](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md) preserves source v0.1 IDs.
The [local S1 evidence](#s1-local-applicability-and-access) covers metadata and access.
The full AC criteria and hosted acceptance remain open. Record later evidence under
[QA evidence policy](../11_QA_TEST_PLAN.md#9-test-evidence).

## Acceptance and planned evidence

These rows track complete criteria. Partial slice results appear below.

| Criterion | Contract mapping                                                                                                                                                                                                                          | Slice and required assertions                                                                                                                                                    | Result  |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| AC01      | [CR01](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr01-shared-person-and-applicability), [CR02](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr02-mother-license), [CR03](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr03-dates-and-category-fields) | S1/S2: trainee has four categories; instructor adds optional FI/GI; dual applicability shares credentials and requires NTC/ELP; not-yet-obtained is not approval                 | Pending |
| AC02      | [CR02](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr02-mother-license), [CR11](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr11-history)                                                                                                         | S3: SPL-to-PPL approval leaves one current mother license and preserves prior approval/changes                                                                                   | Pending |
| AC03      | [CR03](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr03-dates-and-category-fields), [CR18](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr18-server-validation)                                                                                    | S2/S4: ELP/no-expiry round-trip; reject blank expiry without selection and issue-after-expiry; approved no-expiry has no warnings                                                | Pending |
| AC04      | [CR05](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr05-evidence-backed-submissions), [CR19](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr19-private-evidence)                                                                                   | S2: initial/replacement PDF and front/back images; reject missing, unsupported, oversized, failed or unprocessed evidence; hosted synthetic upload/access                        | Pending |
| AC05      | [CR06](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr06-pending-uniqueness), [CR07](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr07-current-versus-pending)                                                                                      | S2/S3: concurrent pending uniqueness, withdrawal/replacement, current approval preserved during pending/rejected/withdrawn; initial pending has no current approval              | Pending |
| AC06      | [CR08](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr08-designated-decisions), [CR09](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr09-rejection)                                                                                                 | S3: Admin decision denial; designated same-school other-owner approval/rejection; self-approval and self-rejection denied; no reviewer leaves pending                            | Pending |
| AC07      | [CR09](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr09-rejection)                                                                                                                                                                            | S3: blank rejection fails, reason reaches owner, approval needs no reason, corrected evidence starts new submission                                                              | Pending |
| AC08      | [CR04](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr04-access-scope), [CR21](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr21-current-authority)                                                                                                 | S1–S3: unrelated owner/instructor list/read/write/preview/download denial; cross-school admin search/ID/URL/notification denial                                                  | Pending |
| AC09      | [CR10](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr10-atomic-approval), [CR20](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr20-concurrency-and-retry), [CR21](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr21-current-authority)                  | S3: two reviewers, withdrawal/replacement/revocation races, stale screen, same-key replay and changed-payload conflict; one decision/current version; no duplicate audit/notices | Pending |
| AC10      | [CR11](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr11-history)                                                                                                                                                                              | S2/S3: all transitions attributable; scoped owner/admin history; mandatory-audit failure leaves no partial transition                                                            | Pending |
| AC11      | [CR12](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr12-my-credentials), [CR13](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr13-personnel-credentials)                                                                                           | S1–S4: navigation, queue, filters, comparison/evidence, keyboard and text labels; expiry versus submission status; loading/error/empty/denied/conflict/success                   | Pending |
| AC12      | [CR14](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr14-scheduled-reminders), [CR15](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr15-late-approval-and-renewal)                                                                                  | S4: Manila 31/30/16/15/1/0/expired boundaries, midnight/device zone, no-expiry, late/expired approval, outage/new-recipient catch-up, overlap dedupe, renewal cancellation       | Pending |
| AC13      | [CR16](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr16-review-notifications), [CR17](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr17-delivery-outcome)                                                                                          | S3/S4: eligible approvers/owner, both synthetic channels, failure/uncertainty/retry exhaustion, no rollback or lost in-app event, revoked recipient suppression                  | Pending |
| AC14      | [CR19](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr19-private-evidence), [CR22](FEAT-009_PERSONAL_CREDENTIAL_TRACKER.md#cr22-approved-record-boundary)                                                                                      | S2/S5: current authorization for direct/file-link fetch, safe email, stable historical approved reference, pending exclusion; no speculative flight integration                  | Pending |

## S1 local applicability and access

Local branch `feat/FEAT-009-applicability-access`, based on `1728064`, exercises
CR01, CR04 and the S1 parts of CR12, CR13 and CR21 (AC01, AC08 and AC11).

- [Rollback-only SQL](../../../supabase/tests/feat_009_credential_access_test.sql) exercised the [migration](../../../supabase/migrations/20261121000100_feat_009_credential_access.sql) in isolated PostgreSQL 17 with two synthetic schools. Owner, Admin, HoT and CFI reads, applicability changes, current authority checks and audit rollback passed. Other-owner, cross-school, ordinary-role and stale-write cases were denied.
- [Protected handler](../../../supabase/functions/member-administration/handler.test.ts) and [credential panels](../../../src/features/credentials/CredentialPanel.test.tsx) cover the request boundary, category differences, unassigned members and permission-filtered controls.
- [Local browser demo and checks](../10_DEVSECOPS_GUIDE.md#local-browser-demo). The [credential-owner and credential-personnel journeys](../../../scripts/run-e2e.mjs) sign in with synthetic responses and open the two empty views on desktop and mobile. SQL authorization is verified separately. On a migrated local school, an Admin uses **Personnel Credentials** to set applicability; the same member opens **My Credentials** to see the resulting requirements.

## S2 owner withdrawal

[The browser submission](https://github.com/killroyZULU/FlyEye/actions/runs/45126459036) and [one-PNG reconciliation](https://github.com/killroyZULU/FlyEye/actions/runs/45127941772) cover the initial synthetic mother-license path. The [withdrawal proof](../../../scripts/fixtures/credential-withdrawal-proof.mjs) covers the owner transition, retained approval and evidence, atomic audit, replay and stale-target denial for AC05, AC08, AC09 and AC10. The [owner-view tests](../../../src/features/credentials/OwnerWithdrawal.test.tsx) cover the AC11 withdrawal action and result. [Withdrawal checkpoint](https://github.com/killroyZULU/FlyEye/actions/runs/45135108155) passed on the runner-local stack. Later category proofs extend this evidence. Reviewer races and full history remain later-slice checks.

## S2 owner replacement

The [focused replacement proof](../../../scripts/fixtures/credential-replacement-proof.mjs) exercises AC04/05/08/09/10/11 for one synthetic mother-license PNG. It covers browser submission and lost-acknowledgement reconciliation, the exact predecessor and audit pair, retained evidence, stale and competing commands, and audit rollback. Other file types, reviewer decisions and hosted acceptance require separate evidence.

## S2 ELP submission

The [ELP checkpoint](../../../scripts/fixtures/credential-elp-proof.mjs) exercises AC03/04/05 for a synthetic owner submitting a dated Level 6 record alongside a pending mother license. It covers fresh metadata readback, same-key changed-level conflict and private evidence access. The [migration assertions](../../../scripts/fixtures/credential-elp-migration.sql) cover category-specific fields, allowed levels and explicit no-expiry storage. The [ELP lifecycle checkpoint](../../../scripts/fixtures/credential-elp-lifecycle-proof.mjs) covers exact-target withdrawal and replacement, attributable events, private historical evidence, replay, audit rollback and preservation of both categories’ approved records. The [trainee ELP declaration checkpoint](../../../scripts/fixtures/credential-elp-declaration-proof.mjs) exercises AC01 and AC10 for declaration without a file or version, owner readback, idempotent audit, and the effect of adding instructor applicability. It checks subsequent submission and precedence of pending and approved ELP. Approved expiry warnings require separate evidence.

## S2 NTC submission and completeness

[Run 45306195316](https://github.com/killroyZULU/FlyEye/actions/runs/45306195316) stopped at image acquisition. [Run 45782821860](https://github.com/killroyZULU/FlyEye/actions/runs/45782821860) passed the [NTC Chromium/database proof](../../../scripts/fixtures/credential-ntc-proof.mjs) at `96e2fb6`. For AC01/03/04/05/10 it verified trainee declaration, instructor/dual requirements, submission and refresh, replay, private PNG digest and rendering, scope denial, access audit, and preservation of approval, expiry and unrelated records. The email sink was empty and final inventory matched baseline.

The local [rollback-only NTC transition test](../../../supabase/tests/feat_009_ntc_transitions_test.sql) passed on in-memory PostgreSQL 17.5 with synthetic Auth, Storage and membership fixtures. It exercised the migrated owner command for exact-target withdrawal, atomic replacement, replay and audit failure. Withdrawal restored a trainee's saved declaration when no approval remained. An existing approval retained its expiry and took precedence. Instructor and dual applicability still required NTC without an approval. The transition UI and handler have focused local coverage. [Run 45815326162, attempt 1](https://github.com/killroyZULU/FlyEye/actions/runs/45815326162) at [c3f29a642a7803c35df9a7158e010106105676e9](https://github.com/killroyZULU/FlyEye/commit/c3f29a642a7803c35df9a7158e010106105676e9) verified exact withdrawal of the trainee’s sole pending NTC, a full Chromium reload, fresh MFA sign-in, and readback of the saved declaration. It stopped at an assertion in the competing-replacement stage. The listener closed, teardown passed and final inventory matched baseline. The run did not establish the winner, audit pair, losing-upload removal or preservation of approval through withdrawal. The local receipt regression reproduced a mismatch on the handler’s session deadline field and passed with the corrected fixture. [Run 45816935309](https://github.com/killroyZULU/FlyEye/actions/runs/45816935309) passed on [aaaf27ea846f0a5dfc724cd4e8193ba88c976abc](https://github.com/killroyZULU/FlyEye/commit/aaaf27ea846f0a5dfc724cd4e8193ba88c976abc). Chromium confirmed the saved declaration after withdrawal and reload, then the unchanged approval and expiry after withdrawal alongside an approval. Two competing requests using the owner's browser session produced one pending successor, the exact audit pair and no losing upload. The email sink was empty, teardown passed and final inventory matched baseline.

## S2 required medical certificate

For AC01/03/04/05/10, local component and handler checks cover date-only submission, explicit expiry choice and rejection of clinical fields. The [rollback-only medical proof](../../../supabase/tests/feat_009_medical_submission_test.sql) exercised the migrated owner command for trainee, instructor and dual applicability, including scope/MFA denial, duplicate prevention and approved-row preservation. A local owner gateway and handler check against in-memory PostgreSQL 17.5 read back the pending dates and exact synthetic preview bytes, with one submission event and one access event. Auth and Storage transport were simulated. [Run 45819695464](https://github.com/killroyZULU/FlyEye/actions/runs/45819695464) at `b542a4e` verified pending dates after reload and MFA sign-in, private PNG rendering and digest, wrong-membership denial, unchanged approval and expiry, and attributable submission and access events. Teardown restored the runner inventory.

For AC05/09/10, local component and handler tests exercise medical withdrawal and replacement. The rollback-only medical proof on in-memory PostgreSQL 17.5 verified exact pending targets, replay and conflict handling, unchanged approval and expiry, retained evidence binding, and atomic rollback on withdrawal or successor audit failure. A local Chromium run with the migrated command, simulated Auth and in-memory Storage verified the required/missing state after withdrawal, two prepared replacements with one successor and one audit pair, removal of the losing object, and unchanged approval and expiry.

For AC01/04/05/08/09/10, the [optional-license database proof](../../../supabase/tests/feat_009_optional_evidence_test.sql) verified FI/GI write eligibility, retained pending work and history after removal of instructor applicability, unchanged approval and expiry, complete ordered evidence, scope denial, and owner replacement/withdrawal of the retained pending version. The [browser proof](../../../scripts/fixtures/credential-instructor-evidence-proof.mjs) exercised JPEG/PNG front/back readback and PDF download with exact byte digests. Synthetic processing verifies the distributed sample digests or reconstructs the generated PDF, JPEG or PNG and compares every byte. Boundary tests exercised 10,000,000 bytes per file, 200 pages and 40 megapixels, plus altered and over-limit inputs.

[Run 46091594894](https://github.com/killroyZULU/FlyEye/actions/runs/46091594894) at `8e13da3` passed the medical lifecycle on pinned Auth and Storage, then stopped at an unspecified instructor assertion. The initial mail sink was empty. Teardown restored the runner inventory. The final sink check was never reached.

On local Chromium with PostgreSQL 17.5 (PGlite) and simulated Auth and Storage, FI submission succeeded before the listener rejected the third document at the instructor refresh. With two individually verified reloads, the pending FI record survived refresh, both private images rendered with matching digests, and the GI PDF downloaded with the expected digest and private attachment headers. Removing instructor applicability preserved the pending row and event history. The database, browser and listener closed. The local proof used simulated providers.

[Run 46212417093](https://github.com/killroyZULU/FlyEye/actions/runs/46212417093) at `3572b1f` stopped while acquiring the pinned Storage image (unknown category, exit 1). The stack and browser never started, so this revision has no pinned-provider instructor or final email-sink result. Final container, volume and network inventory matched the baseline.

[Run 46212710232](https://github.com/killroyZULU/FlyEye/actions/runs/46212710232) at `1b08298` acquired pinned Storage, passed the medical lifecycle and reached the FI refresh. Password sign-in, MFA and the metadata HTTP 200 passed. The fixture then required trainee applicability after setting the owner to dual applicability. It stopped at the metadata assertion without recording the response fields. FI preview, GI download and the final sink check were unreached. Teardown restored the runner baseline.

Local Chromium with the migrated workspace RPC, synthetic session and simulated Storage accepted the exact dual-applicability metadata on FI refresh. Both private images and the GI attachment matched their digests. Removing instructor applicability preserved the pending row and event history. The [access tests](../../../supabase/tests/feat_009_credential_access_test.sql) exercised missing, idle and absolute windows and post-audit rollback. [Handler tests](../../../supabase/functions/credential-owner/handler.test.ts) withheld file bytes at deadline. The [declaration replay tests](../../../supabase/tests/feat_009_ntc_transitions_test.sql) returned the original acknowledgement after ELP or NTC became pending or approved, preserving the effective record and audit. The SQL checks ran on in-memory PostgreSQL with synthetic prerequisites. Hosted AC04 remains open.

## S2 owner acceptance checkpoint

[Run 46214096542, attempt 1](https://github.com/killroyZULU/FlyEye/actions/runs/46214096542) passed on `d4b936f975e1dc36ef8389291c919a1511da39db` with pinned runner-local Auth and Storage. Medical withdrawal and competing replacements preserved the approval and expiry, produced one pending successor and left no losing object. After refresh and MFA sign-in, both FI image slots rendered with their expected dimensions and digests. Removing instructor applicability preserved the exact pending row and its ordered audit history. The protected GI attachment matched the PDF digest. The final mail sink was empty, the listener closed and the container, volume and network inventories matched baseline.

| Criteria         | Owner-slice evidence                                                                                                                                                                                                      | Outstanding boundary                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC01, AC03       | Six supported categories filtered by applicability, declarations, explicit expiry choices, Manila date and category-field validation. CR20 declaration replay after submission/approval was checked in rollback-only SQL. | Approved expiry warnings belong to S4.                                                                                                                  |
| AC04, AC14       | Synthetic file validation, version binding, private image preview/PDF download and expiry denials. The owner flow uses authenticated fetches.                                                                             | Accepted staging must verify synthetic upload, authorized fetch and denial. Safe mail links and historical approved references have later-slice checks. |
| AC05, AC09, AC10 | Exact-target withdrawal and atomic replacement, current approval preservation, one pending successor, conflict/replay handling and audit rollback.                                                                        | Staff decisions, reviewer races and history views belong to S3.                                                                                         |
| AC08, AC11       | Owner and school authorization, scoped metadata, missing/pending/current owner views and protected evidence access.                                                                                                       | Personnel comparison and filtering, review decisions and expiry cues belong to S3/S4.                                                                   |

AC02, AC06, AC07, AC12 and AC13 require later approval or notification workflows. The checkpoint covers the owner slice; the required full PR and post-merge checks remain separate. The [hosted baseline](FEAT-003_SYNTHETIC_STAGING_BASELINE.md#first-checkpoint-acceptance) must be accepted before hosted AC04. The local synthetic runtime and development-only browser gateway need a reviewed exact-target staging configuration before that check can run.

## S3 read-only comparison

Partial [AC08 and AC11](#acceptance-and-planned-evidence) on synthetic data:

- [Comparison](../../../src/features/credentials/ReviewerComparison.test.tsx) covered changed fields, first submissions, reviewer controls and preview cleanup. [Desktop and mobile Edge](../../../scripts/lib/credential-review-browser.mjs) exercised keyboard access, decoding and denial with simulated responses.
- [Handler tests](../../../supabase/functions/credential-owner/review.test.ts) simulated Auth, RPC and Storage. Denial avoided download. Revocation, mismatch and expiry withheld evidence.
- [Rollback-only SQL](../../../supabase/tests/feat_009_credential_access_test.sql) covers comparison and queue access. See [#247](https://github.com/killroyZULU/FlyEye/issues/247) and [#249](https://github.com/killroyZULU/FlyEye/issues/249) for disposable CI results.

## S3 reviewer queue

Partial [AC08 and AC11](#acceptance-and-planned-evidence). [Queue tests](../../../src/features/credentials/ReviewerQueue.test.tsx) covered both reviewer roles, combined filters, paging, stale responses and clearing on denial or expiry. Keyboard search in the [synthetic demo](../10_DEVSECOPS_GUIDE.md#local-browser-demo) opened the matching instructor’s comparison. Handler denials returned no rows or evidence. Decisions, history, notifications, date filters and hosted acceptance remain open.

## Shared session verification plan

The [selected policy](../08_SECURITY_REQUIREMENTS.md#selected-session-policy)
requires separate implementation/evidence. These are planned test families, not
test names, passes or an approved implementation design. Each is pending.

| Family | Required evidence                                                                             |
| ------ | --------------------------------------------------------------------------------------------- |
| SE-01  | Session/authentication binding, old/missing state and forged actor/school fail closed         |
| SE-02  | Server clock immediately before, exactly at and after both deadlines                          |
| SE-03  | Approved activity types versus refresh/polling/focus/mouse movement/download                  |
| SE-04  | Duplicate, reordered, concurrent, delayed and fabricated activity cannot resurrect expiry     |
| SE-05  | Active use/token refresh cannot extend maximum lifetime                                       |
| SE-06  | Both five-minute warnings, earliest deadline, keyboard/screen reader, no focus theft or grace |
| SE-07  | Shared-session tabs, lost messages and no token/draft broadcast                               |
| SE-08  | Independent sessions retain independent activity, renewal and timeout                         |
| SE-09  | Sleep/offline/reconnect/device-clock change/back-forward cache revalidation                   |
| SE-10  | Student AAL1 metadata, evidence MFA, privileged assurance and no separate credential timer    |
| SE-11  | Factor removal/replacement, stale AAL2 and refresh after expiry                               |
| SE-12  | Complete protected Edge/SQL/RPC/Storage path inventory with no expiry bypass                  |
| SE-13  | Membership/role revocation, self-review and rollback-only/separate-school denials             |
| SE-14  | Expiry/revocation during observed waits and audit failure; complete state comparison          |
| SE-15  | Same-user memory-only recovery; account/school switch, denial, reload and tab isolation       |
| SE-16  | Lost reply before/after commit, outcome reconciliation and no automatic replay                |
| SE-17  | Interrupted upload, pre-issued links, preview cleanup and controlled orphan handling          |
| SE-18  | Provider/state/audit outage, rate limits, migration/interruption and owned-fixture cleanup    |

Preserve existing shorter role-assignment/status-change recent-password contracts
and account-recovery behavior. A protected-action harness does not verify an
unimplemented credential workflow. Hosted baseline evidence is separately
defined by [STG acceptance](FEAT-003_SYNTHETIC_STAGING_BASELINE.md#first-checkpoint-acceptance).

## S0 verification record

S0 changes requirements and plans only. Its local checks cover document structure,
links, formatting, exact diff, secret prevention and manual contract comparison.
Separate technical review and fresh full-route final-head PR CI are required.
Execution results belong in [issue #208](https://github.com/killroyZULU/FlyEye/issues/208)
and its linked PR; no pending check is credited here.

Earlier local evidence may be reused only after the reviewed comparison required
by [QA reuse](../11_QA_TEST_PLAN.md#evidence-reuse). Existing CI is evidence for
its own revision, not the new policy or hosted target. Preserve the original
environment and limitations when linking results.
