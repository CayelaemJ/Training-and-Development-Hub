# Deployment and rollback

Render remains the existing API and web origin. The Cloudflare container is a gated candidate. The Cloudflare Django worker has a separate authenticated service role and a separate release path. Reserve production changes for an approved release.

## Rehearse the candidate

1. Confirm the candidate commit, scoped database role, isolated database, allowed origins, OIDC callback registrations and signed client API origin. Keep signing, database and provider credentials in the service’s own secret store. Save the [CI release manifest](SOC2_READINESS.md#release-evidence) for this checkout and record the actual provider deployment ID and commit alongside it.
2. Build with `bash scripts/render-build.sh`. Build once and test the same artifact. `scripts/render-native-test-start.sh` permits an initial schema push only after the isolated database guard sees an empty database. On subsequent runs it requires the exact isolation marker. It runs all reviewed migrations through `scripts/render-start.sh`.
3. For an existing database, record the source DB revision and verify a backup or snapshot restore on an isolated clone. Configure `APPLY_REVIEWED_MIGRATIONS=true` during a coordinated deployment or run the ordered list once from the release bundle. `lib/db/scripts/migrate-learner-support.mjs` checks each checksum in an advisory-locked transaction. Diagnose any failed migration before starting the updated API. Treat a checksum mismatch as drift and preserve the applied file.
4. For a fresh disposable local PostgreSQL database, export the Drizzle baseline with `pnpm --filter @workspace/db exec drizzle-kit export --dialect postgresql --schema ./src/schema/index.ts --sql > /tmp/cabo-baseline.sql`. Apply the file to the empty disposable database. Run every non-comment entry in `lib/db/migrations/ORDER` with the reviewed runner. Run the same list again to verify replay. This verifies the clean bootstrap path. A restored staging snapshot exercises upgrade behavior.
5. Check `/api/healthz`, `/api/readyz`, real OIDC sign-in and callback per client, test role boundaries, feature rollouts and worker permissions. The isolated privacy feature is `CABO_PRIVACY_REQUESTS_ENABLED=true`. Use [Weekend testing](WEEKEND_TEST_PLAN.md).
6. For Cloudflare, verify the canonical hostname, database secret, `CABO_LEARNING_OIDC_CLIENT_ID`, `CABO_LEARNING_OIDC_ISSUER_URL`, provider MFA claims, tenant isolation and child-data governance. The candidate forces backend MFA and country-level release enforcement after cutover. For queues and object storage, use the documented staged R2, QStash and notification-outbox paths. Test retry, duplicate delivery, dead letters and alert notification with synthetic jobs. See [Infrastructure operations](../INFRA_OPERATIONS_RUNBOOK.md).
7. Confirm service alert delivery, DB pool configuration, graceful drain, backup ownership and cost alerts against the environment’s approved resources. Redis readiness and shared limiting are required before running multiple API replicas. Set no provider approval unless independently verified. See [RAG and AI operation](RAG_EVALUATION.md).

The successful **Verify training hub** run publishes `cabo-web-api-candidate` for seven days. It contains the built API and web outputs from the verified checkout. Check out the manifest SHA in an empty worktree, verify the archives, install the frozen workspace dependencies and extract the candidate into the worktree's **`artifacts/`** directory. The ZIP paths start with `api-server/` and `training-platform/`. Keep the DB and identity configuration in the isolated environment. This archive has no deploy credentials, database or signed native installers.

```sh
python3 scripts/qa/verify-release-candidate.py /path/to/candidate-checkout \
  /path/to/cabo-release-evidence.zip /path/to/cabo-web-api-candidate.zip
unzip /path/to/cabo-web-api-candidate.zip -d /path/to/candidate-checkout/artifacts
```

## Hosted synthetic candidate

The [RC1 preview](https://cabo-learning-hub-synthetic-rc1.onrender.com) is the free Frankfurt service `cabo-learning-hub-synthetic-rc1`. Its branch is pinned to the verified checkout and auto-deploy is off. It refuses an injected database connection and starts PostgreSQL on a private Unix socket. The baseline and reviewed migrations initialise a fresh database. Only fictional fixtures and test sign-ins are enabled. Restarting the preview clears the database, including any changes made while testing. Use Render's Suspend action on this service when the review ends.

To run the hosted smoke check, provide the test password in a private file containing the password alone. Keep it outside the repository.

```sh
CABO_QA_SYNTHETIC_ONLY=true CABO_QA_TEST_PASSWORD_FILE=/path/to/private-password-file \
  node scripts/qa/check-cabo-synthetic-release.mjs
```

The test creates and revokes two synthetic sessions. It confirms their membership lists stay separate and that an institution without clearance remains gated. The preview does not provide any live school clearance or managed database recovery evidence.

## Daily early-support checks

Apply `20261205_scheduled_support_scans` before enabling `CABO_SCHEDULED_SUPPORT_SCANS_ENABLED=true`. The worker also requires `ENABLE_LEARNER_SUCCESS_LOOP=true` and `CABO_COUNTRY_PILOT_ENFORCEMENT=true` because automated recommendations use the country clearance gate. Each school manager separately opts a class and academic year in after a term has been dated and clearance approved. A worker tick runs each minute and processes at most eight pages of 50 learners. A complete class is eligible again after 24 hours. An interrupted page resumes from its stored position.

Disable `CABO_SCHEDULED_SUPPORT_SCANS_ENABLED` to stop the worker on all replicas during rollback. Keep school clearance enforcement active for recommendation reads and preserve the schedule and recommendation rows. School managers can turn off individual schedules while clearance is paused. Manual scans and educator review use the existing Learner Success workflow.

## Family updates

Apply `20261205_family_support_updates` before enabling `CABO_GUARDIAN_SUPPORT_NOTICES_ENABLED=true` together with the existing learner support and country enforcement switches. The institution must authorise this specific guardian disclosure before live rollout. Use Learner Success to share a purpose-written message for a reviewed plan. Verified recipients open their child's progress on the web or in the updated Android, iOS or Windows client. Rehearse publication, replacement, withdrawal and guardian access revocation using a cleared fictional school and two fictional accounts. Refresh the child's progress after each change. When rolling back, disable the family update switch and preserve the stored audit and recipient rows. Keep a report API version that filters private support from historical guardian views.

## Rollback

Disable the relevant feature or block candidate routing first. Restore the prior verified build using the approved host’s rollback action and recheck liveness and readiness. The additive tables retain submitted privacy and educational-review records. Leave their data in place and evaluate service compatibility before changing the schema. A full snapshot restore can lose newer records and requires explicit approval, incident ownership and a tested recovery plan.

Once a school-authored exam exists, keep an API build that enforces school-scoped exam reads and assignment during rollback. A client rollback can use that API. If the API needs replacement, keep the written-exam routes unavailable until a compatible build is verified. Preserve authoring, submission and gradebook rows.
