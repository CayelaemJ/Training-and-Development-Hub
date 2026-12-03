# Environment, Deployment and Test Plan

> **CABO platform context:** CABO Learning Hub is a [Connected Education and Lifelong Development Platform](PLATFORM_IDENTITY.md). This document covers a specific technical/workflow area; its existence does not certify release readiness, country-specific compliance or official institutional integration. Follow [delivery evidence](PHASES_1_TO_4_DELIVERY_REGISTER.md) for verified status and [messaging rules](GO_TO_MARKET_MESSAGING.md) for external claims.


## Prerequisites

Node 24, pnpm, PostgreSQL, working session authentication and normal application deployment environment. The Groq gateway permits a fixed synthetic connection check only after the deployment records a current, independently verified privacy approval. [AI and retrieval release gates](production/RAG_EVALUATION.md)

## Development

1. `pnpm install --frozen-lockfile`
2. Inspect Drizzle changes in `lib/db/src/schema/potential.ts`.
3. Apply reviewed schema changes against an isolated development PostgreSQL instance. The repository's `pnpm --filter @workspace/db run push` is for development only; prefer explicit reviewed migrations for production.
4. `pnpm run typecheck`
5. `PORT=5000 BASE_PATH=/ pnpm run build`
6. Launch API and frontend using README commands.
7. Sign in with multiple user accounts and two separate organizations.

## Configuration

`DATABASE_URL`: PostgreSQL connection; `GROQ_API_KEY` and `CABO_GROQ_PRIVACY_APPROVAL`: optional credentials and evidence for the synthetic check; optional `GROQ_EXAM_MODEL`: preferred active Groq chat model; `PORT` and `BASE_PATH`: build and preview tools. `ENABLE_EMPLOYER_ACCESS_PILOT` defaults to off. **Do not enable for public production** until all safeguards in PRIVACY_AND_CONSENT.md pass.

## Required tests

- Private profile read/update and separate-user denial.
- Evidence creation, deletion and subject isolation.
- Org admin publishes opportunities; learner or stranger denied creation.
- Pilot-disabled employer access and profile reads must return 503.
- When explicitly testing in an isolated adult-consent environment: pending request, denial, approval, expiry and revocation; employer org mismatch forbidden.
- Consent status transitions must not be overwritten by an unrelated actor.
- Excluded fields (school grades, academic records and private reflections) must never appear in employer disclosure.
- Cross-company request IDs must return no profile.
- Existing written exams, organisation management, academics and CABO logo remain functional.
- Log sanitisation, rate-limiting and request throttling before rollout.

## Release plan

Implement in a feature branch; require CI success, human review, database migration rehearsal, backup and rollback, test environment E2E validation and privacy sign-off before production merge/deploy. CI typecheck/build passing is not evidence that these security tests ran.

## Rollback

Disable `ENABLE_EMPLOYER_ACCESS_PILOT` immediately if any disclosure issue is detected. Keep an auditable deployment rollback. Do not drop tables containing user data without approved export/retention analysis.

## Cloudflare full-stack deployment

The full-stack candidate in [wrangler.cabo-full-stack.jsonc](../wrangler.cabo-full-stack.jsonc) packages the existing Express API and web client in a Cloudflare Container. The static Pages deployment does not provide the API.

Configure `CABO_LEARNING_HOST` with the assigned HTTPS hostname. Set `CABO_LEARNING_DATABASE_URL` through Cloudflare secrets, and configure `CABO_LEARNING_OIDC_ISSUER_URL` and `CABO_LEARNING_OIDC_CLIENT_ID` for the identity provider registered to that hostname. Register `https://<hostname>/api/callback` and the applicable logout redirect with the provider before verifying browser and device sign-in. The Worker injects the canonical browser origin into Express and enables native PKCE only after the OIDC origin verification flag is set.

Keep the production backend disabled until the configured hostname, identity, data access, and existing cutover gates have been verified. In an isolated environment with synthetic data, validate `/api/healthz`, `/api/readyz`, browser sign-in, the Android/iOS/Windows native callback and token exchange, and a shared synthetic record visible to the expected roles. Rebuild connected native clients for the verified API hostname. Existing offline demo builds use local fixtures. The candidate container can sleep after inactivity, so measure cold start and configure capacity against the demo availability and budget requirements before cutover.
