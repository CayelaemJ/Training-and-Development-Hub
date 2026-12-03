import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { curriculumSearchInput, listCurriculumReadingOptions, searchCurriculumKnowledge } from "../lib/curriculumKnowledge";

const router: IRouter = Router();

const route = "/organizations/:orgId/curriculum-knowledge";
const schoolId = z.coerce.number().int().min(1).max(2147483647);

router.use(route, (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (process.env.CABO_CURRICULUM_KNOWLEDGE_ENABLED !== "true") { res.sendStatus(404); return; }
  if (!req.isAuthenticated()) { res.sendStatus(401); return; }
  next();
});

router.get(route, async (req, res) => {
  const school = schoolId.safeParse(req.params.orgId);
  if (!school.success) { res.sendStatus(400); return; }
  const reading = await listCurriculumReadingOptions(school.data, req.user!.id);
  if (!reading.allowed) { res.sendStatus(404); return; }
  res.json({ options: reading.options });
});

router.post(route + "/search", async (req, res) => {
  const org = schoolId.safeParse((req.params as Record<string, string>).orgId);
  const input = curriculumSearchInput.safeParse(req.body);
  if (!org.success || !input.success) {
    res.status(400).json({ error: "Provide a grade, subject, language and question." });
    return;
  }
  const result = await searchCurriculumKnowledge(org.data, req.user!.id, input.data);
  if (!result.allowed) {
    res.sendStatus(404);
    return;
  }
  res.json({
    source: "published_curriculum",
    passages: result.passages,
    message: result.passages.length ? "These are passages from approved sources." : "I found no matching passages in approved sources for this school curriculum.",
  });
});

export default router;
