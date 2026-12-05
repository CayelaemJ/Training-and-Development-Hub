import { logger } from "./logger";
import { completeAIJson, hasAiProvider } from "./aiCompletion";
import { createAiHealthCheck } from "./aiHealth";

const checkAi = createAiHealthCheck({ complete: completeAIJson, configured: hasAiProvider });

/** Startup probe uses the same fixed synthetic input as the health endpoint. */
export async function groqSmokeTest(): Promise<void> {
  if ((process.env.CABO_ENVIRONMENT ?? process.env.RAILWAY_ENVIRONMENT_NAME) !== "testing" ||
      process.env.CABO_GROQ_SMOKE_TEST !== "true") return;
  const result = await checkAi();
  if (result.status === "healthy") {
    logger.info({ model: result.model }, "CABO AI health smoke passed");
  } else {
    logger.warn({ status: result.status }, "CABO AI health smoke unavailable");
  }
}
