# Weekend testing

Use fictional identities, two unrelated schools in each country and a disposable PostgreSQL database or the verified synthetic Render service. Use private configuration for session credentials and test accounts.

## Local checks

From the checkout root with Node 24 and pnpm 10.28.2:

```bash
pnpm install --frozen-lockfile
PORT=5000 BASE_PATH=/ pnpm run build
node --test --test-reporter=spec --test-reporter=junit \
  --test-reporter-destination=stdout --test-reporter-destination=/tmp/cabo-api.xml \
  artifacts/api-server/src/tests/*.test.mjs artifacts/api-server/src/lib/ragEvaluation.test.mjs \
  tests/*.test.mjs cloudflare/full-stack/gate.test.mjs scripts/security/scan-secrets.test.mjs
for suite in learner-support uploads passport demo-admissions organizations academic-records \
  school-operations guardian-progress passport-shares accountability-chat demo-scale ai-credits profile; do
  node "scripts/test-$suite.mjs" || exit 1
done
node scripts/security/scan-secrets.mjs
```

Install Playwright’s Chromium or set `CABO_CHROMIUM_PATH` to a compatible installed Chromium. Run `node scripts/run-learner-success-browser.mjs` separately with no flags, `--pwa`, `--admissions` and `--workspace`. These suites serve the built UI and mock API responses. Run actual authentication and role workflows on the disposable API separately.

For a built local API at loopback port 3042 with `CABO_PRIVACY_REQUESTS_ENABLED=true` and the migrated database name ending in `_synthetic`, set `DATABASE_URL` privately and run:

```bash
CABO_QA_SYNTHETIC_ONLY=true node scripts/qa/verify-privacy-requests-local.mjs
CABO_QA_SYNTHETIC_ONLY=true CABO_LOCAL_API_ORIGIN=http://127.0.0.1:3042 \
  node scripts/qa/localhost-performance.mjs
```

Budget per warm loopback run is p95 150 ms for liveness and 400 ms for database readiness, 40 successful requests on each route at concurrency 4. Record database-hosted API, route transitions on throttled mobile, payload size, queue failures and cold start separately. These numbers are local readiness budgets. Sustained load and concurrency beyond the script require an approved, isolated target and production-like seeded volume.

## Weekend acceptance

| Area | Rehearse with synthetic records | Evidence to record |
| --- | --- | --- |
| Identity, roles and tenancy | Browser sign-in and native PKCE; reassignment; guardian approval and revocation; school switch; MFA reauthentication; second unrelated school. | 401/403/404 boundaries, session expiry, no stale cards, app or server version. Use the guarded `scripts/qa/za-bw-synthetic-smoke.test.mjs` only with its configured QA endpoint and ephemeral credentials. |
| School workflows | Set dates, publish grades, review early-support evidence, assign practice, record a follow-up, transfer or revoke access, inspect attendance history and submit a report for issuance. Author and assign a written exam as a school manager, submit as an assigned learner, mark it as an assessor, and link and publish the grade. | Compare displayed values with seeded data. Missing and draft marks produce no recommendation. Simultaneous intervention review creates one ticket. Written work adds one audited grade, rejects stale or duplicate publication and feeds the learner report, guardian report and new formal report snapshot. |
| Families and safeguarding | Same guardian with two children, cross-school requests, report a message, independent moderation, revoke access while open, teacher replies. | Child change clears old information; report and case are recorded together; unauthorised people cannot see restricted records. |
| Privacy and aggregates | Member request and duplicate retry; owner review with fresh and stale MFA; former and unrelated member access; small cohorts and rare attendance outcomes. | A single request is recorded, review history matches, no personal details in logs, suppressed reports reveal no cells. Confirm the school’s separate fulfilment procedure. |
| Offline and reconnect | Turn off data mid-attendance update, reconnect while still open, repeat submission, switch user and sign out. Verify native drafts and retry separately. | No duplicate results, clear state on logout, explicit lost-draft behavior on close, little data on shared devices. |
| Curriculum and AI | Botswana and South Africa level/subject matches, multilingual queries, contradicting/withdrawn source, unapproved knowledge, out-of-domain and private content. | Save metrics, reference versions, passage citations and expected failure modes. Include educator review. Follow [RAG evaluation](RAG_EVALUATION.md). |
| Accessibility | With consent, test with a child aged 7–9, teenager, educator, guardian aged 65+ and users of keyboard, magnification, VoiceOver, TalkBack or NVDA. Ask them to find homework, request help and recover after an error. | Keyboard focus order and visibility, announcements, zoom to 200% and reflow at 320 px, 48 px primary targets, high contrast, reduced motion and task completion time. Run an automated WCAG scan on each distinct role page and record manual issues separately. |
| Data recovery | Restore a backup to an isolated database. Run all reviewed migrations twice, check row counts and synthetic relationships, test background restart, redelivery and dead letter handling. | Time to restore, latest recovered record time, checksum and queue outcomes. Keep original staging and production data unchanged. |

## Daily early-support rehearsal

Apply the ordered migrations to a disposable database. Turn on `ENABLE_LEARNER_SUCCESS_LOOP`, `CABO_COUNTRY_PILOT_ENFORCEMENT` and `CABO_SCHEDULED_SUPPORT_SCANS_ENABLED` for the rehearsal. Give the fictional school current country clearance and a dated academic period. In Learner Success, choose the class and year under Early support review and turn on daily checks as a school manager.

- Include learners with declining comparable published marks, incomplete records, draft marks, and marks in another school. Wait for the worker and verify that only eligible evidence appears. An authorised educator opens the alert and manually reviews it. Verify that learners and unassigned educators receive no alert for that class.
- Run two API replicas against the disposable database. Interrupt one halfway through a class with more than 50 learners and verify replay, saved position and duplicate prevention. Revoke clearance, end the academic period and turn the schedule off while clearance is paused. Existing recommendations must stay subject to the school clearance gate. Run `node scripts/test-learner-support.mjs` for the synthetic equivalent.
- With a synthetic private support ticket and historical issued report, confirm that a verified guardian sees grades and attendance. Check that the learner and their school still see support on authorised screens and that the original report integrity still verifies. Run `node scripts/test-academic-records.mjs` for the report privacy regressions.
- Turn on `CABO_GUARDIAN_SUPPORT_NOTICES_ENABLED` in the isolated rehearsal. Assign a support plan through educator review, then share a separate family message. Check the guardian dashboard and confirm it shows only the approved text. Add a new guardian after publication, revoke and reverify the original guardian, and withdraw the update from the staff workspace. Verify that none of these actions grants access to the older message. Rehearse a legitimate replacement after verification and confirm duplicate submissions create one update.

## Native build and device checks

On each native client, open a school-authored assignment with a synthetic learner account. Interrupt the response to a submission, confirm the answers remain on screen, then check the receipt or resubmit the same answers. Verify the educator sees one pending submission and the learner sees no mark until review. Reopen after marking and confirm each question's feedback. Test school switching, revoked group membership, large text and logout with unsent answers. Check a deadline shortly after local midnight in Gaborone and Johannesburg. Author and mark in the web workspace for this test.

- **Android**. Use the JDK and Android SDK pinned by `native-android-debug.yml` and the repository Gradle wrapper. From `native-apps/android`, run `./gradlew :app:testDebugUnitTest :app:lintRelease :app:assembleDebug` and run `./gradlew :app:connectedDebugAndroidTest` with an emulator. Use the signed release workflow for an APK/AAB.
- **iOS**. Use Xcode 26 and XcodeGen on macOS. From `native-apps/ios`, run `xcodegen generate`, then the simulator build and test commands in `.github/workflows/native-ios-verify.yml`. Validate Keychain, refresh, VoiceOver, Dynamic Type, sign-out and account switching on devices before signing.
- **Windows**. Run `dotnet test native-apps/windows/CABO.Native.Tests/CABO.Native.Tests.csproj -c Release`. On Windows run the MSBuild, installer smoke and signing instructions in `.github/workflows/native-windows-verify.yml` and `.github/workflows/windows-release.yml`. Verify DPAPI, device updates, uninstall and NVDA.
