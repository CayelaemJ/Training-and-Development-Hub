# CABO production sprint handover

This branch is a candidate for synthetic weekend testing. Production release approval remains open. Use the [completion matrix](COMPLETION_MATRIX.md) to see which parts of the original scope remain incomplete, and the [runbook](DEPLOYMENT_RUNBOOK.md) to rehearse an isolated release.

See [SOC 2 readiness](SOC2_READINESS.md) for proposed examination scope, engineering evidence and operating controls pending independent review.

## 6 December synthetic release candidate

- `cabo-synthetic-20261206-rc1` points to verified checkout `d7438ef5e23f50402996b3b15382911980ebcf58`. Its source tree matches PR head `baad9f1`. The [Verify training hub run](https://github.com/CayelaemJ/Training-and-Development-Hub/actions/runs/47499379853) holds the API and web candidate and its evidence archive. The archive is available through 12 December.
- Six GitHub workflows and three CircleCI checks passed on that head. Snyk remained in error after its private-test quota was exhausted. There is no independent PR approval on record.
- Both downloaded archives matched their published SHA-256 digests. All 76 build files, the frozen lockfile and all 30 reviewed migrations matched the CI manifest.
- A new private PostgreSQL 17.12 cluster received the baseline and the 30 reviewed migrations. A cleanly stopped cluster was archived and restored to a separate directory. The restored database returned all 30 migration ledger checksums and the synthetic school and privacy request. The downloaded candidate passed liveness, feature-aware readiness, byte-for-byte web entry and static asset checks, and anonymous access denial. The local cold backup through API checks took two seconds. This does not establish cloud recovery time, restore readiness for managed backups or production data isolation.
- Render's existing synthetic preview returned healthy and ready on its older deployed revision. The candidate tag did not change either Render service. The available deploy operation cannot select the candidate git commit on that preview. Live Render deployment, approvals and independent SOC 2 attestation remain open.

## Implemented on the sprint branch

- Current school membership and assignments govern safeguarding access. Staff and learner class messages are screened. A held staff message requires independent release. Reporting and safeguarding case creation persist together. Private photo access tracks approved image revisions and current guardian-school verification.
- Members can submit and track their own privacy rights requests. Review requires the school owner and fresh OIDC MFA evidence. Status changes preserve the reviewer and timeline. Actual rights fulfilment remains a school responsibility through its approved process.
- Published comparable assessments can produce class-scoped, explainable early-support recommendations. Staff review can create one assigned practice ticket with evidence and a follow-up, including under a retry or concurrent review.
- Existing school-assigned written exams accept a durable pending submission. The school's assessors and managers can publish an attributable result and the learner can view it. Pending work carries no numeric mark. An educator can explicitly publish the converted mark into a linked assessment. The mark then contributes to gradebook analytics and both learner and guardian reports, including the report endpoints used by native clients. New report snapshots pick up the mark through the existing approval workflow.
- Learners get an action-first home and paginated homework. Mobile navigation restores keyboard focus, while route splitting reduces upfront work. The attendance queue handles reconnects while the page is open and avoids persistent plaintext child data.
- Groq egress fails closed when deployment approvals are missing or expired. Only the fixed synthetic provider probe can be authorised. Local planning and owned-material passage search remain available. Versioned, licence-checked curriculum publication and scoped lexical search return verbatim passages and citations.
- Annual attendance reports aggregate distinct enrolled learners and suppress both attendance outcomes when a group is too small. External policymakers still need approved fixed, disclosure-controlled releases.
- Native changes protect session transitions, stored credentials and account-stale responses. Windows adds owned-material passage search. Android users with older stored sessions will need to sign in again because those records have no local expiry.
- The candidate incorporates the changes from draft PRs #225 and #235. Cloudflare uses the configured issuer and canonical origin and enforces in-container MFA and school clearance. CircleCI reports individual Node test outcomes.

## Evidence

| Scope | Evidence |
| --- | --- |
| Workspace toolchain | Node 24.22.3, pnpm 10.28.2 pinned frozen install. Compilation and build commands are in [Weekend testing](WEEKEND_TEST_PLAN.md). |
| PostgreSQL | Disposable PostgreSQL 17.12. Clean Drizzle-export bootstrap succeeded after fixing MLOps and notification foreign-key targets. All 28 reviewed migrations applied and passed checksum replay, including `20261203_support_recommendations`, `20261203_privacy_requests`, `20261203_curriculum_knowledge`, `20261203_educator_written_submissions`, `20261204_academic_written_grade_reviews` and `20261204_school_written_exam_authoring`. |
| Executable checks | Workspace build and typecheck passed. 470 Node tests passed, all 13 synthetic PostgreSQL/HTTP integration scripts passed, and four fixture-driven Chromium suites passed. Android debug APK assembled, instrumentation tests compiled, and 22 JVM tests passed. Windows platform-neutral tests passed 95/95. Nine Django unit tests and a Wrangler bundle dry run passed. Local workerd exited before healthy with a network-unreachable error. No known production dependency advisories after the scoped XML parser upgrade. The tracked-file scanner reported zero findings. A history-scan finding for a Windows dummy token was corrected and recorded as a single verified false positive. |
| Authenticated API | Built API and real PostgreSQL privacy smoke covered anonymous access, self-scoping, other schools, duplicate retry, owner MFA freshness and permitted state transitions. Fixture sessions stand in for OIDC claims. |
| Curriculum and AI | Eleven authority/source links are registered. Forty synthetic benchmark documents and 1,000 generated lexical retrieval questions produced Recall@5 100%, supporting citation validity 100% and zero wrong-country passages in the synthetic fixture. The compiled CLI also quarantined, published and withdrew one fictional document against real PostgreSQL. Authenticated search verified the citation and rejected mismatched school and country access. No official curriculum document was approved/indexed. No live model execution or model answer evaluation was performed. See [RAG evaluation](RAG_EVALUATION.md). |
| Performance | Forty successful loopback requests per endpoint at concurrency four. p95 16 ms for liveness and 14 ms for feature-aware PostgreSQL readiness in the production-mode rerun. This measures only the local readiness endpoints. |
| Deployment and independent approval | No deployment, production migration, live learner test, legal certification, store signing, remote OIDC verification or independent security assessment. The 470 total Node cases include existing coverage. The sprint did not add 250 new cases. See [Known blockers](KNOWN_BLOCKERS.md). |

## Daily early-support checks

School owners and administrators can opt a class and academic year in from Learner Success. CABO checks published comparable results during dated academic periods when the school holds current country clearance. A worker batch retains its position in the class and reuses the same evidence fingerprint as manual scans. Assigned educators and school managers receive an in-app review alert with a direct link to the scoped review queue. Educators still decide whether to assign practice.

The learner-support integration suite covers default-off configuration, opt-in permissions, country clearance revocation, academic calendar pauses, concurrent page claims and recovery after a synthetic database failure. Chromium exercised the alert, class selection, failed activation, successful retry and opt-out. The reviewed worker migration applied and replayed on a disposable PostgreSQL clone with 29 recorded migrations. Two compiled API replicas processed one opted-in class and returned one recommendation. The assigned educator received the alert, an unassigned educator did not receive it, and revocation blocked alert access. All 470 Node tests and 26 organization integration cases passed. Acceptance in an approved staging environment remains open.

## Guardian report privacy

Family report previews and new issued snapshots contain academic results and attendance. Learner and school-manager previews retain their existing private support view. Guardians viewing a previously issued report receive an academic-only view with a checksum for the displayed fields. The stored report, its digest and its integrity result remain intact. Synthetic academic integration tests verify the guardian scope, retained learner access, legacy integrity and the exclusion of private support from new snapshots.

Assigned educators and school managers can separately share, replace or withdraw a family update for a human-approved practice plan. The web guardian dashboard shows only the authorised message and its publication time. Each recipient is tied to a verified school decision recorded at publication and must retain current guardian, learner and school authority. Native display and external delivery remain open.

Both new migrations applied and replayed on a disposable PostgreSQL 17 clone with 30 ledger entries. The clean Drizzle export and the full 30-migration replay also passed on a fresh database. Integration tests now apply the emitted DDL order directly. Two compiled API instances exercised detection, educator approval, duplicate-safe guardian publication and withdrawal. This caught a JSONB key-order issue in the earlier evidence comparison and confirmed the corrected review path. The final check passed 471 Node tests, 29 academic integration cases, seven guardian progress cases, the learner-support integration suite and the Chromium workspace suite. Semgrep and the tracked-file secret scan reported zero findings.

## Changes and environment settings

Use `git log --oneline origin/main..HEAD` and `git diff --stat origin/main...HEAD` to inspect the logical commits and exact file changes. Code changes span the Express API, React UI, Drizzle and additive SQL, curriculum registry and synthetic data, native clients, CircleCI and the Cloudflare container. Feature flags are off by default where rollout or independent evidence is required.

## Written mark publication follow-up

Select the school in Academics, link a written assignment to its assessment, and mark a learner's submission in Organizations. Back in Academics, review the converted grade and enter an audit reason before publishing. The API checks current school and course authority, learner enrolment, group membership and the expected grade scale. A concurrent or previous grade is preserved. The academic integration suite verifies the reporting endpoints and the formal report snapshot using synthetic records.

CircleCI job 3369 passed Gitleaks and Trivy and reported one Semgrep finding for the exported Android offline launcher. The follow-up documents that specific required launch entry and checks the compiled demo APK for Internet permission, deep links and shortcuts. GitHub's six workflows passed on the previous sprint commit. Snyk's private-test quota remains an external service gate.

## School examination authoring

School owners and administrators can open Organizations, write questions and their private marking guide, save an exam to their school's library, and assign it to a learner group. The library retains access to the manager's existing material-backed exams. School-authored exams stay inside their school and never appear in personal AI exam routes. Learners open them under Written examinations. Their submissions use human marking and the existing gradebook approval path.

The additive migration applied and replayed on disposable PostgreSQL while retaining the legacy material-backed fixture. The synthetic Organizations suite covered role denial, country clearance, concurrent retried creation and assignment, cross-school denial and a completed learner submission and human review. The built API passed the school exam lifecycle against disposable PostgreSQL with country enforcement enabled and synthetic bearer sessions. The Chromium workspace suite exercised authoring and assignment. The previous CircleCI security rerun passed on `2037b7a`.

Android, iOS and Windows learner clients now use the scoped written-work endpoints for assigned exams. They show a receipt while a mark is pending, recover submission status after a lost response and display the educator's feedback. Answers remain in the active screen until submitted or discarded. On `c53ce1b`, Android passed 56 tests each on APIs 23 and 36, 22 JVM tests, the debug build and the unsigned release build. Both unsigned iOS builds and 23 simulator tests passed. Local deadline regressions passed on Android and iOS. The Windows platform-neutral suite passed 95 tests and the hosted release build and installer smoke passed. Native school authoring and marking are still pending.
