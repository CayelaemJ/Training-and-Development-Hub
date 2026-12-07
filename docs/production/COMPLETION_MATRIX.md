# CABO production sprint completion matrix

Baseline `94e1d841803eaaf76b2c8c2deeb4442631b42ba8` on `main`. Status describes the scope in this row. Release evidence and open checks are tracked in [Release readiness](RELEASE_READINESS.md) and [Known blockers](KNOWN_BLOCKERS.md).

| Phase | Area | Current status | Evidence and remaining work |
| --- | --- | --- | --- |
| 1 | React/Vite web, Express API, generated contracts, PostgreSQL/Drizzle | Partially implemented | `artifacts/training-platform`, `artifacts/api-server`, `lib/api-*`, `lib/db`. Corrected uniqueness declarations required by composite foreign keys. Fresh bootstrap and synthetic snapshot upgrade ran on disposable PostgreSQL 17. All 30 reviewed SQL migrations passed replay on the clean schema. A restored production-like upgrade remains unverified. |
| 1 | Existing branches and PRs | Partially implemented | 212 remote branches including main. 184 remote refs have commits outside main by ancestry, which may include squash-merged work. Confirmed nine open PRs, two draft, with GitHub reporting all nine mergeable when queried. Mergeability does not establish passing checks or release approval. See the integration decisions below. |
| 2 | Browser and native OIDC, organisation access, guardians, privileged MFA | Partially implemented | Existing identity, school membership, release-clearance and guardian checks. Verify revocation, stale grants, educator assignments and real MFA claims in isolated staging. |
| 2 | Consent, privacy, safeguarding, moderated class chat, notifications | Partially implemented | Revoked stale school case and guardian photo access, made case reporting transactional, and added member privacy requests with owner MFA review. Real fulfilment and operating approvals require separate evidence. |
| 3 | School onboarding, learners, staff, guardians, admissions, timetables, attendance, homework, assessments, marking and feedback | Partially implemented | Added authorised paginated homework and visible due dates. Assigned written exams accept pending submissions and allow an authorised assessor to mark inside CABO. Authorised educators can publish linked marks to the gradebook. School managers can author and assign new written exams on the web. Android, iOS and Windows now include learner submission and feedback flows. Native school authoring and assessor marking remain open. |
| 3 | Tutor workflows, support, sports, resources, report issuance and learner record | Partially implemented | Existing role portals, support tickets, learning material and report routes. Check assignment-specific access, record transitions and recovery. |
| 4 | ZA/BW curriculum, competency signals and intervention lifecycle | Partially implemented | School managers can opt a class into daily checks during dated academic periods. Current school clearance gates the worker and pending results feed the authorised educator review workspace. Schools can explicitly publish, replace or withdraw a separate family update for an educator-approved plan. Guardian progress displays these messages on web, Android, iOS and Windows. Full competency mapping, device acceptance, external family notice delivery and live scheduling acceptance remain open. See [Curriculum coverage](CURRICULUM_COVERAGE.md). |
| 5 | Groq gateway, grounding, RAG ingestion, retrieval and evaluation | Partially implemented | Implemented and tested fail-closed provider policy, local passage search and approved-version lexical retrieval with cited passages. Official corpus publication, hybrid retrieval and live provider checks remain open. |
| 6 | Role-specific home, accessibility, responsive web and offline support | Partially implemented | Added action-first home, keyboard and mobile navigation, route lazy loading and memory-only attendance drafts. Manual accessibility and shared-device testing remain necessary. |
| 7 | Kotlin Android, SwiftUI iOS and WinUI Windows | Partially implemented | All three native apps use the scoped learner written-work API for submission, receipts and feedback. Session isolation was updated and Windows adds local material search. Platform builds, public signing and device results are tracked separately. |
| 8 | Render, Cloudflare, Postgres, R2, worker/queue, Redis and CI | Partially implemented | Connected Cloudflare configuration passes tests and runtime controls are present. Isolated Render startup uses every reviewed migration. Live cutover, queues, alerting and restore remain release gates. |
| 8 | Release traceability and SOC 2 | Partially implemented | GitHub Verify produces versioned build and migration checksums after successful tests. Independent approvals, production operating evidence and the CPA examination remain open. See [SOC 2 readiness](SOC2_READINESS.md). |
| 8 | Data quality, institutional analytics and approved policymaker aggregates | Partially implemented | Annual attendance now counts distinct learners and withholds small cohorts and rare outcomes. Fixed policymaker datasets and repeated-filter disclosure review remain open. |
| 9 | Automated coverage and weekend testing | Partially implemented | Existing Node, PostgreSQL fixture, browser and native suites. See [Weekend testing](WEEKEND_TEST_PLAN.md) for verification commands. |

## Pull request integration decisions

| Open PR | Scope | Decision |
| --- | --- | --- |
| #235 | CircleCI JUnit reporting | Integrated JUnit reporting on this branch. Independent CircleCI result still required. |
| #234, #233, #232, #231, #230 | Major dependency updates | Keep isolated from the sprint's functional fixes. Each needs its own lockfile, compatibility and dependency-review run. |
| #229, #223 | Outreach and baseline documentation | Existing PRs remain separate from executable readiness checks and this sprint's exact evidence. |
| #225 | Cloudflare web/native sign-in | Integrated and tested the candidate locally, and enforced in-container MFA and school-data clearance. Cutover requires separate environment and governance evidence. |

## Verified and gated slices

| Slice | Status | Evidence |
| --- | --- | --- |
| Clean PostgreSQL schema and reviewed migration/checksum loop | Implemented and functional | PostgreSQL 17 clean bootstrap and replay completed. |
| Member privacy request intake and review status | Implemented and functional | Built API, real PostgreSQL, synthetic scoped sessions, owner MFA evidence and duplicate concurrent intake tested. |
| Groq data handling approval and official RAG corpus | Blocked by an external dependency | Provider evidence and per-document source and redistribution approval are pending. |
| Signed native artifacts | Blocked by an external dependency | Signing identities, native target runners and physical-device exercises are pending. |
| Official curricular phase/subject content and staff/guardian operating procedures | Partially implemented | Registry and versioned data path are present. Approvals and representative reviewed content are pending. |
