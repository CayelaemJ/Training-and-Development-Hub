import OpenAI from "openai";
import { logger } from "./logger";
import { createProviderScheduler, ProviderQuotaError } from "./providerQuota";
import { aiProviderConfiguration, groqApiKey, groqOperationAllowed } from "./aiProviderPolicy";
import { AI_HEALTH_PAYLOAD, AI_HEALTH_PROMPT, validHealthAnswer } from "./aiHealth";
import { recordAiMetric, type AiOperation } from "./aiObservability";
const providerSchedulers = { groq: createProviderScheduler() };

import { aiFailureAction } from "./aiRetryPolicy";
import { cooldownForStatus, providerCircuit } from "./aiCircuitBreaker";

type AiProvider = "groq";
type Provider = { name: AiProvider; client: OpenAI; models: string[] };

export class AiUnavailableError extends Error {
  constructor() {
    super("AI generation is temporarily unavailable. Please try again shortly; no work has been submitted.");
    this.name = "AiUnavailableError";
  }
}

export function hasAiProvider(operation: AiOperation = "provider_smoke_test"): boolean {
  return groqOperationAllowed(operation) && groqApiKey() !== null;
}

const groqModelCache: { expires: number; models: string[] | null } = { expires: 0, models: null };
const GROQ_BASE_URL = "https://api.groq.com/openai/v1";
const MODEL_NOT_CHAT = /whisper|tts|speech|audio|playai|guard|safeguard|transcri|embedding|vision/i;

function cleanModels(names: Array<string | undefined>, available?: string[] | null): string[] {
  const seen = new Set<string>();
  return names.filter((name): name is string => Boolean(name?.trim()))
    .map(name => name.trim())
    .filter(name => !MODEL_NOT_CHAT.test(name))
    .filter(name => !available || available.includes(name))
    .filter(name => { if (seen.has(name)) return false; seen.add(name); return true; });
}

async function groqModels(client: OpenAI): Promise<string[] | null> {
  if (Date.now() < groqModelCache.expires) return groqModelCache.models;
  try {
    const response = await client.models.list({timeout:5000});
    const models = response.data.map(model => model.id);
    groqModelCache.models = models;
    groqModelCache.expires = Date.now() + 5 * 60_000;
    return models;
  } catch (error) {
    // Remember the failure briefly so an outage does not add a lookup to every request.
    groqModelCache.models = null;
    groqModelCache.expires = Date.now() + 60_000;
    const code = error as { status?: number; code?: string };
    logger.warn({ provider: "groq", status: code.status ?? null, code: code.code ?? null }, "Groq model discovery unavailable");
    return null;
  }
}

async function configuredProviders(): Promise<Provider[]> {
  const providers: Provider[] = [];
  const apiKey = groqApiKey();
  if (apiKey) {
    const client = new OpenAI({ apiKey, baseURL: GROQ_BASE_URL, timeout: 25_000, maxRetries: 0 });
    const discovered = await groqModels(client);
    const candidates = cleanModels([
      aiProviderConfiguration().developmentModel,
      "qwen/qwen3.8-27b",
      "openai/gpt-oss-20b",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      ...(discovered ?? []),
    ], discovered);
    if (candidates.length) providers.push({ name: "groq", client, models: candidates.slice(0, 5) });
  }
  return providers;
}

function jsonFromAnswer(content: string): unknown {
  const trimmed = content.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, "").trim();
  try { return JSON.parse(trimmed) as unknown; } catch { /* Some providers wrap a JSON object in an explanation. */ }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Provider did not return JSON");
  return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
}

/** Uses Groq models only and validates every response before accepting it. */
export async function completeAIJson<T>(args: {
  system: string;
  payload: unknown;
  validate: (value: unknown) => T;
  maxCompletionTokens?: number;
  operation?: AiOperation;
}): Promise<{ value: T; modelId: string; inputTokens: number | null; outputTokens: number | null }> {
  const startedAt=Date.now();
  const operation=args.operation??"ai_generation";
  // Keep the authorization check before model discovery as well as inference.
  // The sole permitted request uses fixed code-owned input regardless of caller data.
  if (!hasAiProvider(operation)) throw new AiUnavailableError();
  const deadline=startedAt+15000;
  let quotaError: ProviderQuotaError | undefined;
  let lastModel="unresolved";
  const providers = await configuredProviders();
  if (!providers.length) {
    void recordAiMetric(operation,"groq",process.env.GROQ_EXAM_MODEL?.trim()||lastModel,"failure",startedAt);
    throw new AiUnavailableError();
  }
  providers: for (const provider of providers) {
    const cooling = providerCircuit.remainingMs(provider.name);
    if (cooling > 0) {
      // Fail fast while the provider is cooling down after a provider-wide failure.
      if (cooling >= 1000) quotaError ??= new ProviderQuotaError(cooling / 1000);
      continue;
    }
    for (const model of provider.models) {
      lastModel=model;
      for (const jsonMode of [true, false]) {
        const remaining=deadline-Date.now();
        if(remaining<=0)throw new AiUnavailableError();
        try {
          const response = await providerSchedulers[provider.name](() => provider.client.chat.completions.create({
            model,
            messages: [
              { role: "system", content: AI_HEALTH_PROMPT },
              { role: "user", content: JSON.stringify(AI_HEALTH_PAYLOAD) },
            ],
            ...(jsonMode ? { response_format: { type: "json_object" as const } } : {}),
            ...(provider.name === "groq" && model.startsWith("openai/gpt-oss-") ? { reasoning_effort: "low" as const } : {}),
            max_completion_tokens: 256,
          },{timeout:Math.min(25000,Math.max(1,deadline-Date.now())),signal:AbortSignal.timeout(Math.max(1,deadline-Date.now()))}), deadline);
          const body = response.choices[0]?.message?.content;
          if (!body) throw new Error("Empty completion");
          const payload = jsonFromAnswer(body);
          validHealthAnswer(payload);
          const parsed = args.validate(payload);
          logger.info({ provider: provider.name, model }, "CABO AI completion validated");
          const inputTokens=response.usage?.prompt_tokens??null;
          const outputTokens=response.usage?.completion_tokens??null;
          providerCircuit.reset(provider.name);
          void recordAiMetric(operation,provider.name,model,"success",startedAt,{inputTokens,outputTokens});
          return { value: parsed, modelId: model, inputTokens, outputTokens };
        } catch (error) {
          if (error instanceof ProviderQuotaError) {
            quotaError = error;
            providerCircuit.postpone(provider.name, error.retryAfterSeconds * 1000);
            continue providers;
          }
          const err = error as { status?: number; code?: string; name?: string };
          // Retrying without JSON mode is useful for models that do not implement response_format.
          logger.warn({ provider: provider.name, model, jsonMode, status: err.status ?? null, code: err.code ?? null, type: err.name ?? "Error" }, "CABO AI candidate did not return valid output");
          const action = aiFailureAction(err, jsonMode);
          if (action === "next-provider") {
            providerCircuit.postpone(provider.name, cooldownForStatus(err.status));
            continue providers;
          }
          if (action === "next-model") break;
        }
      }
    }
  }
  void recordAiMetric(operation,"groq",lastModel,"failure",startedAt);
  throw quotaError ?? new AiUnavailableError();
}
