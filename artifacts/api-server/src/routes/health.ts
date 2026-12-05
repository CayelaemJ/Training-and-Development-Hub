import { pool } from "@workspace/db";
import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { checkRedisReadiness } from "../lib/redisReadiness";
import { completeAIJson, hasAiProvider } from "../lib/aiCompletion";
import { createAiHealthCheck } from "../lib/aiHealth";
import { scheduledSupportEnabled } from "../lib/scheduledSupportScans";
import { familyUpdatesEnabled } from "../lib/familySupportUpdates";

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

// One real, synthetic AI call, cached for 10 minutes and shared by concurrent
// callers, so this public endpoint cannot be used to run up AI usage.
export const checkAi = createAiHealthCheck({ complete: completeAIJson, configured: hasAiProvider });
router.get("/healthz/ai", async (_req, res) => {
  const result = await checkAi();
  res.setHeader("Cache-Control", "no-store");
  res.status(result.status === "healthy" ? 200 : 503).json(result);
});

router.get("/learning-tools/capabilities", (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!req.isAuthenticated()) {
    res.sendStatus(401);
    return;
  }
  res.json({
    quizGeneration: hasAiProvider("quiz"),
    writtenExamGeneration: hasAiProvider("written_exam"),
    writtenMarking: hasAiProvider("grading"),
  });
});

router.get("/readyz", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const tables = ["educator_written_submissions", "academic_written_grade_reviews", "written_exams_school_request_unique"];
    if (process.env.ENABLE_LEARNER_SUCCESS_LOOP === "true") {
      tables.push("learner_support_tickets", "education_framework_versions", "support_recommendations");
    }
    if (scheduledSupportEnabled()) tables.push("support_scan_schedules", "support_scan_schedules_due_idx", "institution_data_clearances");
    if (familyUpdatesEnabled()) tables.push("family_support_updates", "family_support_recipients", "family_support_update_active_unique", "institution_data_clearances");
    if (process.env.CABO_PRIVACY_REQUESTS_ENABLED === "true") tables.push("privacy_requests");
    if (process.env.CABO_CURRICULUM_KNOWLEDGE_ENABLED === "true") {
      tables.push("curriculum_knowledge_documents", "curriculum_knowledge_chunks");
    }
    const result = await Promise.race([
      pool.query<{ migrated: boolean }>(
        "SELECT bool_and(to_regclass(table_name) IS NOT NULL) AS migrated FROM unnest($1::text[]) AS table_name",
        [tables],
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Readiness timeout")), 1500);
      }),
    ]);
    if (result.rows[0]?.migrated !== true) {
      res.status(503).json({ status: "migration_required" });
      return;
    }
    if (process.env.CABO_REDIS_READINESS_CHECK === "true" &&
        !(await checkRedisReadiness())) {
      res.status(503).json({status:"dependency_unavailable"});
      return;
    }
    res.json({ status: "ready" });
  } catch {
    res.status(503).json({ status: "dependency_unavailable" });
  } finally {
    if (timer) clearTimeout(timer);
  }
});
export default router;
