import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { AI_HEALTH_PAYLOAD, AI_HEALTH_PROMPT } from "../lib/aiHealth.ts";

test("the gateway blocks private inputs before provider initialization and uses only fixed probe data", async t => {
  const previous = {
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    CABO_GROQ_PRIVACY_APPROVAL: process.env.CABO_GROQ_PRIVACY_APPROVAL,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    delete globalThis.__caboProviderCalls;
  });
  globalThis.__caboProviderCalls = [];
  const stub = {
    openai: `
      export default class Provider {
        constructor() { globalThis.__caboProviderCalls.push({ kind: "init" }); }
        models = { list: async () => {
          globalThis.__caboProviderCalls.push({ kind: "models" });
          return { data: [{ id: "llama-3.1-8b-instant" }] };
        } };
        chat = { completions: { create: async request => {
          globalThis.__caboProviderCalls.push({ kind: "completion", messages: request.messages });
          return { choices: [{ message: { content: '{"ok":true,"sum":5}' } }] };
        } } };
      }`,
    "./logger": "export const logger = { info() {}, warn() {} };",
    "./aiObservability": "export const recordAiMetric = async () => {};",
  };
  const { outputFiles } = await build({
    entryPoints: [new URL("../lib/aiCompletion.ts", import.meta.url).pathname],
    bundle: true, platform: "node", format: "esm", write: false,
    plugins: [{
      name: "provider-policy-test-no-network",
      setup(builder) {
        builder.onResolve({ filter: /^(openai|\.\/(logger|aiObservability))$/ }, args =>
          ({ path: args.path, namespace: "test-stub" }));
        builder.onLoad({ filter: /.*/, namespace: "test-stub" }, args => ({ contents: stub[args.path] }));
      },
    }],
  });
  const { completeAIJson } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));
  process.env.GROQ_API_KEY = "synthetic-unit-test-key";
  delete process.env.CABO_GROQ_PRIVACY_APPROVAL;
  const payload = { confidentialText: "Synthetic learner information only" };
  const args = { system: "Synthetic caller-controlled instructions", payload, validate: value => value };
  await assert.rejects(() => completeAIJson({ ...args, operation: "provider_smoke_test" }), { name: "AiUnavailableError" });
  assert.deepEqual(globalThis.__caboProviderCalls, []);

  process.env.CABO_GROQ_PRIVACY_APPROVAL = JSON.stringify({
    reference: "synthetic-unit-test-approval",
    expiresAt: "2099-01-01T00:00:00Z",
    dataProcessingAgreement: true,
    subprocessorsReviewed: true,
    crossBorderTransfersApproved: true,
    noTraining: true,
    zeroDataRetentionVerified: true,
  });
  for (const operation of ["grading", "passport_reflection", "learner_support", "development_plan", "material_qa", "quiz", "written_exam"]) {
    await assert.rejects(() => completeAIJson({ ...args, operation }), { name: "AiUnavailableError" });
  }
  assert.deepEqual(globalThis.__caboProviderCalls, []);

  const result = await completeAIJson({ ...args, operation: "provider_smoke_test" });
  assert.deepEqual(result.value, { ok: true, sum: 5 });
  assert.deepEqual(globalThis.__caboProviderCalls, [
    { kind: "init" },
    { kind: "models" },
    { kind: "completion", messages: [
      { role: "system", content: AI_HEALTH_PROMPT },
      { role: "user", content: JSON.stringify(AI_HEALTH_PAYLOAD) },
    ] },
  ]);
});
