import test from "node:test";
import assert from "node:assert/strict";
import { aiProviderConfiguration, groqApiKey, groqOperationAllowed, groqPrivacyApproved } from "../lib/aiProviderPolicy.ts";

const now = Date.parse("2026-12-03T00:00:00Z");
const approval = {
  reference: "privacy-approval-test",
  expiresAt: "2099-01-01T00:00:00Z",
  dataProcessingAgreement: true,
  subprocessorsReviewed: true,
  crossBorderTransfersApproved: true,
  noTraining: true,
  zeroDataRetentionVerified: true,
};
const approved = (value = approval) => ({
  GROQ_API_KEY: " test-groq-key ",
  CABO_GROQ_PRIVACY_APPROVAL: JSON.stringify(value),
});

test("credentials alone do not activate Groq or another provider", () => {
  const defaults = { configured: false, preferredProvider: "none", developmentModel: "openai/gpt-oss-120b" };
  assert.deepEqual(aiProviderConfiguration({ OPENAI_API_KEY: "test-only" }), defaults);
  assert.deepEqual(aiProviderConfiguration({ GROQ_API_KEY: "test-only" }), defaults);
  assert.equal(groqApiKey({ GROQ_API_KEY: "test-only" }), null);
});

test("an approved deployment can configure Groq and choose a model", () => {
  assert.deepEqual(aiProviderConfiguration(approved()), {
    configured: true, preferredProvider: "groq", developmentModel: "openai/gpt-oss-120b",
  });
  assert.equal(groqApiKey(approved()), "test-groq-key");
  assert.equal(aiProviderConfiguration({ ...approved(), GROQ_EXAM_MODEL: "groq/active-model" }).developmentModel, "groq/active-model");
});

for (const field of ["dataProcessingAgreement", "subprocessorsReviewed", "crossBorderTransfersApproved", "noTraining", "zeroDataRetentionVerified"]) {
  test(`provider remains unavailable if ${field} lacks evidence`, () => {
    assert.equal(groqPrivacyApproved(approved({ ...approval, [field]: undefined }), now), false);
    assert.equal(groqPrivacyApproved(approved({ ...approval, [field]: "true" }), now), false);
  });
}

test("approval must be well formed, identified and unexpired", () => {
  for (const invalid of [null, [], {}, { ...approval, reference: "" }, { ...approval, expiresAt: "2099-02-30T00:00:00Z" }, { ...approval, expiresAt: "2026-12-03T00:00:00Z" }]) {
    assert.equal(groqPrivacyApproved(approved(invalid), now), false);
  }
  assert.equal(groqPrivacyApproved({ CABO_GROQ_PRIVACY_APPROVAL: " {" }, now), false);
  assert.equal(groqPrivacyApproved(approved({ ...approval, expiresAt: "2070-12-01T00:00:00.002Z" }), now), true);
});

for (const operation of ["development_plan", "written_exam", "quiz", "grading", "material_qa", "material_ocr", "learner_support", "passport_reflection", "ai_generation", "unregistered"]) {
  test(`provider never accepts private or unclassified ${operation} input`, () => {
    assert.equal(groqOperationAllowed(operation), false);
  });
}

test("the fixed synthetic probe can be enabled", () => {
  assert.equal(groqOperationAllowed("provider_smoke_test"), true);
});
