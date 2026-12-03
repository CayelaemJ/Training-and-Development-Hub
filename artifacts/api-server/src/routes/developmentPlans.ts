import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { draftPlanTemplate } from "../lib/planFallback";

const router: IRouter = Router();
const item = z.object({
  area: z.enum(["academic", "sport", "creative", "leadership", "extracurricular"]),
  activity: z.string().trim().min(2).max(100),
  currentLevel: z.string().trim().max(280),
  strengths: z.string().trim().max(450),
  focus: z.string().trim().max(450),
});
const input = z.object({
  goal: z.string().trim().min(5).max(500),
  periodWeeks: z.number().int().min(2).max(12).default(6),
  observations: z.array(item).min(1).max(8),
});
router.post("/development-plans/draft", async (req, res) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Login required" });
    return;
  }

  res.setHeader("Cache-Control", "private, no-store");
  const parsed = input.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a valid goal and observations" });
    return;
  }

  res.json({
    plan: draftPlanTemplate(parsed.data),
    status: "draft",
    verified: false,
    generatedAt: new Date().toISOString(),
    source: "deterministic_template",
    providerAvailable: false,
  });
});

export default router;
