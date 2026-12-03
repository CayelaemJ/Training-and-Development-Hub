# CABO production sprint completion matrix

Baseline `94e1d841803eaaf76b2c8c2deeb4442631b42ba8` on `main`. Status describes the scope in this row. Release evidence and open checks are tracked in [Release readiness](RELEASE_READINESS.md) and [Known blockers](KNOWN_BLOCKERS.md).

| Phase | Area | Status at intake | Evidence and remaining work |
| --- | --- | --- | --- |
| 1 | React/Vite web, Express API, generated contracts, PostgreSQL/Drizzle | Partially implemented | `artifacts/training-platform`, `artifacts/api-server`, `lib/api-*`, `lib/db`. Existing databases use ordered, checksummed SQL. Clean test bootstrap and migration validation are separate checks. |
| 1 | Existing branches and PRs | Partially implemented | 212 remote branches including main. 184 remote refs have commits outside main by ancestry, which may include squash-merged work. Nine open PRs were returned by GitHub. See the integration decisions below. |
| 2 | Browser and native OIDC, organisation access, guardians, privileged MFA | Partially implemented | Existing identity, school membership, release-clearance and guardian checks. Verify revocation, stale grants, educator assignments and real MFA claims in isolated staging. |
| 2 | Consent, privacy, safeguarding, moderated class chat, notifications | Partially implemented | Existing consent and audit surfaces, country policies, scoped case/chat endpoints and outbox. End-to-end privacy request fulfilment and operating approvals require separate evidence. |
| 3 | School onboarding, learners, staff, guardians, admissions, timetables, attendance, homework, assessments, marking and feedback | Partially implemented | Existing Express routes and React/native surfaces. Full role-matrix acceptance remains open. |
| 3 | Tutor workflows, support, sports, resources, report issuance and learner record | Partially implemented | Existing role portals, support tickets, learning material and report routes. Check assignment-specific access, record transitions and recovery. |
| 4 | ZA/BW curriculum, competency signals and intervention lifecycle | Partially implemented | Education frameworks and Learner Success Loop. See [Curriculum coverage](CURRICULUM_COVERAGE.md) for source status. |
| 5 | Groq gateway, grounding, RAG ingestion, retrieval and evaluation | Partially implemented | Existing gateway, material search, R2 staging and lexical knowledge. Provider privacy and licensed corpus approval are separate external gates. |
| 6 | Role-specific home, accessibility, responsive web and offline support | Partially implemented | Existing role navigation and attendance outbox. Manual accessibility and shared-device testing remain necessary. |
| 7 | Kotlin Android, SwiftUI iOS and WinUI Windows | Partially implemented | Native apps and CI build definitions are present. Platform builds, signing and device results are tracked separately. |
| 8 | Render, Cloudflare, Postgres, R2, worker/queue, Redis and CI | Partially implemented | Deployment scripts and candidate configurations are present. Environment ownership, credentials and acceptance gates must be verified before deployment. |
| 8 | Data quality, institutional analytics and approved policymaker aggregates | Partially implemented | Existing education command, analytics and BI baselines. Production disclosure control and reporting dataset approval remain open. |
| 9 | Automated coverage and weekend testing | Partially implemented | Existing Node, PostgreSQL fixture, browser and native suites. See [Weekend testing](WEEKEND_TEST_PLAN.md) for verification commands. |

## Pull request integration decisions

| Open PR | Scope | Decision |
| --- | --- | --- |
| #235 | CircleCI JUnit reporting | Reviewed patch. Independent CircleCI result still required. |
| #234, #233, #232, #231, #230 | Major dependency updates | Keep isolated from the sprint's functional fixes. Each needs its own lockfile, compatibility and dependency-review run. |
| #229, #223 | Outreach and baseline documentation | Existing PRs remain separate from executable readiness checks and this sprint's exact evidence. |
| #225 | Cloudflare web/native sign-in | Review and validate the candidate locally. Cutover requires separate environment and governance evidence. |
