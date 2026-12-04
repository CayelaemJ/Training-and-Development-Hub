# Curriculum retrieval and AI evidence

## Implemented paths

- **Curriculum collection.** The operator CLI stages an extracted UTF-8 document, verifies its SHA-256 against the manifest, and indexes paragraph-aware chunks with source offsets. A document enters quarantine. Publication requires the same reviewed hash and evidence references for authenticity, licence and content review. Publication withdraws the previous version of the same source atomically. The operator can also withdraw the current version without deleting its history.
- **Curriculum reading.** Learner Success includes a reading tab. Its options are drawn from the approved school catalogue, and every result links to its citation. The flag disables discovery and search together.
- **Curriculum search.** With `CABO_CURRICULUM_KNOWLEDGE_ENABLED=true`, authenticated members can POST `{ "level": "...", "subject": "...", "language": "...", "question": "..." }` to `/api/organizations/:orgId/curriculum-knowledge/search`. The server checks membership, submitted institution country, current framework, curriculum version, level, subject, language, effective date, publication state and learner audience. It returns up to five verbatim passages with source URL, issuing authority, hash, version and offsets. An empty result reports insufficient material. Governance documents are excluded from learner retrieval.
- **Uploaded study materials.** Existing `/api/materials/:id/ask` searches a signed-in user's own material within CABO and returns verbatim sentences without a provider call or an AI credit charge. The result is labeled as matching passages.
- **Groq.** External requests go through the shared gateway. The only permitted operation sends a fixed synthetic health check. Assessment answers, study uploads, document images, learner profiles, development observations and passport reflections stay out of the provider. The development-plan and support-guidance routes use local templates. Upload-based quiz and exam generation, OCR, automated written marking and new passport AI reflections are unavailable in this configuration.

## Running the checks

From the repository root after dependency installation:

```sh
node --test --test-isolation=none artifacts/api-server/src/tests/{aiProviderPolicy,aiCircuitBreaker,aiHealth,caboVoice,materialExtractive}.test.mjs
node --test --test-isolation=none artifacts/api-server/src/tests/curriculumKnowledge.test.mjs
node --test artifacts/api-server/src/tests/{ragLexical,ragQualityEvaluation}.test.mjs
```

The current curriculum test applied the migration to a disposable PGlite database. The compiled CLI also staged, published and withdrew a separate synthetic document on PostgreSQL 17. The built API returned its verified citation for its school and rejected an unrelated school and a mismatched curriculum jurisdiction. The benchmark used 1,000 generated question variants across 40 English synthetic topic documents, two countries, four phase labels per country and five subject labels. Separate examples exercised Afrikaans and Setswana. The benchmark reported Recall@5 **100%**, verifiable citation spans **100%**, and **0 wrong-country results**. Regression checks denied a nonmember, excluded quarantined and governance material and verified publication, version replacement and withdrawal. The 34 targeted AI/privacy, voice and owner-material retrieval checks passed.

The topics and question templates are available for educator review. The benchmark measures keyword retrieval and citation provenance on authored fixture content. It uses repeated structures and short, single-document answers, so the scores do not establish expected performance on school documents, unseen questions or generated answers. No official document was ingested or indexed, no provider evaluation was run, and no provider account setting was independently verified. [Synthetic benchmark](../../data/rag/curriculum-synthetic.json) · [Source discovery registry](../../data/curriculum-source-registry.json)

## Operator workflow for a reviewed document

Use an isolated development or staging database. Apply the ordered migration and build the API first. Keep the public search flag off until approved sources are ready.

1. Discover the source through the official catalogue. Record the exact issuing authority, dated version, reuse licence and private approval references. Confirm that the file contains no learner or institution-confidential information.
2. Extract text and tables with a locally approved tool. Correct OCR errors against the original. Record the SHA-256 of the reviewed UTF-8 extract and retain the original with the review record. Acquisition, extraction and OCR for this collection are operator steps.
3. Create a manifest with `countryCode`, `curriculumCode`, `curriculumVersion`, `level`, `subject`, `topic`, `language`, `audience` (`learner` or `governance`), `sourceUrl`, `title`, `issuingAuthority`, `licence`, `effectiveOn` (ISO date), `documentVersion` and `documentSha256`. Use the configured institution level and version labels exactly.
4. Quarantine and have an authorised reviewer verify the exact text and hash. The separate review JSON contains `authenticity`, `licence`, `content` (evidence reference strings) and `documentSha256`. Run the command with the approved migration or content-operator database connection. The API exposes search only.

```sh
node artifacts/api-server/dist/scripts/curriculumKnowledge.mjs quarantine reviewed-manifest.json reviewed-extract.txt
node artifacts/api-server/dist/scripts/curriculumKnowledge.mjs publish DOCUMENT_ID review-evidence.json
node artifacts/api-server/dist/scripts/curriculumKnowledge.mjs withdraw DOCUMENT_ID
```

## Release gates

- An approved benchmark must reach Recall@5 of at least 90% and at least 95% valid supporting citations. Evaluate contradictory versions, sparse evidence, tables, learner reading levels, mathematical correctness and representative languages with educators.
- Require zero critical cross-tenant, personal-information, prompt-injection and wrong-jurisdiction failures in the separately defined release suites. The synthetic lexical suite alone cannot certify these gates. No model is used to interpret retrieved text in this slice.
- Scheduled source acquisition, automated OCR and updates, embedding/vector search, hybrid reranking and curriculum-specific generated answers are still pending. The learner reading tab provides approved excerpts and citations through lexical retrieval.
- Before recording provider approval, independently verify the actual Groq project, data-processing terms, subprocessors, cross-border transfers, no-training restrictions and Zero Data Retention. The gateway reads a runtime JSON `CABO_GROQ_PRIVACY_APPROVAL` with `reference`, `expiresAt` (UTC ISO timestamp), `dataProcessingAgreement`, `subprocessorsReviewed`, `crossBorderTransfersApproved`, `noTraining` and `zeroDataRetentionVerified`. The booleans must all be true and the approval unexpired. Keep underlying evidence in the approved governance system. [Groq data controls](https://console.groq.com/docs/your-data) · [Groq legal](https://console.groq.com/docs/legal)

School-assigned written work has a human-only submission and marking workflow. Private standalone attempts that depended on external AI grading show that marking is unavailable. Confidential documents and learner answers do not enter the Groq gateway.
