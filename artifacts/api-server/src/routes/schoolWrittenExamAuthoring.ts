import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, exists, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, organizationMembersTable as members, writtenExamsTable as exams } from "@workspace/db";
import { examAssignableBy } from "../lib/schoolWrittenExams";

const router: IRouter = Router();
const route = "/organizations/:orgId/written-exam-library";
const id = z.coerce.number().int().min(1).max(2147483647);
const pageSize = 30;
const text = (min: number, max: number) => z.string().trim().min(min).max(max).refine(value => !value.includes("\u0000"));
const input = z.strictObject({
  requestKey: z.uuid(),
  title: text(3, 200),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]),
  questions: z.array(z.strictObject({
    prompt: text(5, 1000),
    type: z.enum(["short_answer", "long_answer", "scenario"]),
    maxMarks: z.number().int().min(1).max(25),
    rubric: text(3, 1000),
    referenceAnswer: text(3, 1000),
  })).min(1).max(15),
});
const managerRoles = ["owner", "admin"];
const fields = { id: exams.id, title: exams.title, schoolId: exams.organizationId };

function managers(executor: Pick<typeof db, "select">, school: number, actor: string) {
  return executor.select({ id: members.userId }).from(members).where(and(
    eq(members.organizationId, school), eq(members.userId, actor), inArray(members.role, managerRoles),
  ));
}

async function account(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  if (!req.isAuthenticated()) { res.sendStatus(401); return null; }
  const school = id.safeParse(req.params.orgId);
  if (!school.success) { res.sendStatus(400); return null; }
  const actor = req.user.id;
  if (!(await managers(db, school.data, actor).limit(1)).length) { res.sendStatus(403); return null; }
  return { school: school.data, actor };
}

router.get(route, async (req, res) => {
  const access = await account(req, res);
  if (!access) return;
  const { school, actor } = access;
  const before = id.optional().safeParse(req.query.before);
  if (!before.success) { res.sendStatus(400); return; }
  const items = await db.select(fields).from(exams).where(and(
    exists(managers(db, school, actor)), examAssignableBy(school, actor),
    before.data === undefined ? undefined : lt(exams.id, before.data),
  )).orderBy(desc(exams.id)).limit(pageSize + 1);
  res.json({ items: items.slice(0, pageSize), next: items.length > pageSize ? items[pageSize - 1].id : null });
});

router.post(route, async (req, res) => {
  const access = await account(req, res);
  if (!access) return;
  const { school, actor } = access;
  const draft = input.safeParse(req.body);
  if (!draft.success) {
    res.status(400).json({ error: "Enter a title and one to fifteen complete questions, including marks and a marking guide." });
    return;
  }
  const { requestKey, title, difficulty, questions } = draft.data;
  const writtenQuestions = questions.map(question => ({ ...question, sourceExcerpt: "" }));
  const result = await db.transaction(async tx => {
    if (!(await managers(tx, school, actor).limit(1).for("share")).length) {
      return { status: 403, body: { error: "School management permission is required." } };
    }
    const [created] = await tx.insert(exams).values({
      organizationId: school, userId: actor, authorRequestKey: requestKey,
      title, difficulty, questions: writtenQuestions, modelId: "educator_authored",
    }).onConflictDoNothing({ target: [exams.organizationId, exams.userId, exams.authorRequestKey] }).returning(fields);
    if (created) return { status: 201, body: created };
    // PostgreSQL compares the JSON value independently of object key order.
    const [same] = await tx.select(fields).from(exams).where(and(
      eq(exams.organizationId, school), eq(exams.userId, actor), eq(exams.authorRequestKey, requestKey),
      eq(exams.title, title), eq(exams.difficulty, difficulty),
      sql`${exams.questions} = ${JSON.stringify(writtenQuestions)}::jsonb`,
    )).limit(1);
    if (same) return { status: 200, body: same };
    return { status: 409, body: { error: "This save request was already used for a different examination." } };
  });
  res.status(result.status).json(result.body);
});

export default router;
