import { examForAssignedSchool } from "../lib/schoolWrittenExams";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, eq, exists, gt, inArray, isNull } from "drizzle-orm";
import { z } from "zod/v4";
import {
  assignmentSubmissionsTable as legacySubmissions,
  db,
  educatorWrittenSubmissionsTable as submissions,
  examAssignmentsTable as assignments,
  learnerGroupMembersTable as groupMembers,
  learnerGroupsTable as groups,
  organizationMembersTable as schoolMembers,
  usersTable as users,
  writtenExamsTable as exams,
} from "@workspace/db";

const router: IRouter = Router();
const id = z.coerce.number().int().positive().max(2147483647);
const cursor = id.optional();
const pageSize = 20;
const persistedText = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine((value) => !value.includes("\u0000"));
const answersInput = z
  .object({
    answers: z.array(persistedText(1, 6000)).min(1).max(15),
  })
  .strict()
  .refine((input) => Buffer.byteLength(JSON.stringify(input)) < 80_000);
const marksInput = z
  .object({
    marks: z
      .array(
        z
          .object({
            awardedMarks: z.number().min(0).multipleOf(0.01),
            feedback: persistedText(2, 2000),
          })
          .strict(),
      )
      .min(1)
      .max(15),
  })
  .strict();
const questionNumbers = z
  .array(
    z.object({
      prompt: z.string().min(1),
      maxMarks: z.number().int().min(1).max(25),
    }),
  )
  .min(1)
  .max(15);
type QueryDb = Pick<typeof db, "select">;

function actor(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  if (!req.isAuthenticated()) {
    res.sendStatus(401);
    return null;
  }
  return req.user.id;
}

// The learner must still belong both to the school's roster and the assigned group.
function learnerAssignments(
  database: QueryDb,
  organizationId: number,
  userId: string,
) {
  return database
    .select({
      id: assignments.id,
      title: exams.title,
      dueAt: assignments.dueAt,
      questions: exams.questions,
    })
    .from(assignments)
    .innerJoin(
      groups,
      and(
        eq(groups.id, assignments.groupId),
        eq(groups.organizationId, organizationId),
      ),
    )
    .innerJoin(
      groupMembers,
      and(eq(groupMembers.groupId, groups.id), eq(groupMembers.userId, userId)),
    )
    .innerJoin(
      schoolMembers,
      and(
        eq(schoolMembers.organizationId, organizationId),
        eq(schoolMembers.userId, userId),
        eq(schoolMembers.role, "learner"),
      ),
    )
    .innerJoin(exams, and(eq(exams.id, assignments.examId), examForAssignedSchool(assignments.organizationId)));
}

function learnerReceipt(
  submission: Pick<
    typeof submissions.$inferSelect,
    "submittedAt" | "reviewedAt" | "result"
  >,
) {
  return {
    submittedAt: submission.submittedAt,
    reviewedAt: submission.reviewedAt,
    result: submission.result,
  };
}

// School managers grant the institution's assessor role explicitly.
function reviewerMembership(organizationId: number, userId: string) {
  return db
    .select({ userId: schoolMembers.userId })
    .from(schoolMembers)
    .where(
      and(
        eq(schoolMembers.organizationId, organizationId),
        eq(schoolMembers.userId, userId),
        inArray(schoolMembers.role, ["owner", "admin", "assessor"]),
      ),
    );
}

async function isReviewer(organizationId: number, userId: string) {
  const [member] = await reviewerMembership(organizationId, userId);
  return Boolean(member);
}

router.get("/organizations/:orgId/written-work", async (req, res) => {
  const learner = actor(req, res);
  if (!learner) return;
  const org = id.safeParse(req.params.orgId),
    after = cursor.safeParse(req.query.after);
  if (!org.success || !after.success) {
    res.sendStatus(400);
    return;
  }
  const work = learnerAssignments(db, org.data, learner)
    .where(
      and(
        eq(assignments.organizationId, org.data),
        gt(assignments.id, after.data ?? 0),
      ),
    )
    .as("assigned_work");
  const rows = await db
    .select({
      id: work.id,
      title: work.title,
      dueAt: work.dueAt,
      submittedAt: submissions.submittedAt,
      reviewedAt: submissions.reviewedAt,
    })
    .from(work)
    .leftJoin(
      submissions,
      and(
        eq(submissions.assignmentId, work.id),
        eq(submissions.learnerId, learner),
      ),
    )
    .orderBy(asc(work.id))
    .limit(pageSize + 1);
  res.json({
    items: rows.slice(0, pageSize),
    next: rows.length > pageSize ? rows[pageSize - 1].id : null,
  });
});

router.get(
  "/organizations/:orgId/written-work/:assignmentId",
  async (req, res) => {
    const learner = actor(req, res);
    if (!learner) return;
    const org = id.safeParse(req.params.orgId),
      assignment = id.safeParse(req.params.assignmentId);
    if (!org.success || !assignment.success) {
      res.sendStatus(400);
      return;
    }
    const [work] = await learnerAssignments(db, org.data, learner)
      .where(
        and(
          eq(assignments.organizationId, org.data),
          eq(assignments.id, assignment.data),
        ),
      )
      .limit(1);
    if (!work) {
      res.sendStatus(404);
      return;
    }
    const questions = questionNumbers.safeParse(work.questions);
    if (!questions.success) {
      res
        .status(409)
        .json({
          error: "Ask your school to check this assessment's questions.",
        });
      return;
    }
    const [[submission], [legacy]] = await Promise.all([
      db
        .select()
        .from(submissions)
        .where(
          and(
            eq(submissions.assignmentId, assignment.data),
            eq(submissions.learnerId, learner),
          ),
        )
        .limit(1),
      db
        .select({ id: legacySubmissions.id })
        .from(legacySubmissions)
        .where(
          and(
            eq(legacySubmissions.assignmentId, assignment.data),
            eq(legacySubmissions.userId, learner),
          ),
        )
        .limit(1),
    ]);
    res.json({
      id: work.id,
      title: work.title,
      dueAt: work.dueAt,
      questions: questions.data,
      receipt: submission ? learnerReceipt(submission) : null,
      previouslySubmitted: Boolean(legacy),
    });
  },
);

router.post(
  "/organizations/:orgId/written-work/:assignmentId",
  async (req, res) => {
    const learner = actor(req, res);
    if (!learner) return;
    const org = id.safeParse(req.params.orgId),
      assignment = id.safeParse(req.params.assignmentId);
    const input = answersInput.safeParse(req.body);
    if (!org.success || !assignment.success || !input.success) {
      res
        .status(400)
        .json({
          error: "Enter one answer per question, up to 6,000 characters each.",
        });
      return;
    }
    const answers = input.data.answers;
    const response = await db.transaction(async (tx) => {
      // Match the same assignment row throughout validation and durable submission.
      const [work] = await learnerAssignments(tx, org.data, learner)
        .where(
          and(
            eq(assignments.organizationId, org.data),
            eq(assignments.id, assignment.data),
          ),
        )
        .for("share", { of: assignments })
        .limit(1);
      if (!work)
        return {
          status: 404,
          body: { error: "Written work not available to this account." },
        };
      const previous = async () => {
        const [row] = await tx
          .select()
          .from(submissions)
          .where(
            and(
              eq(submissions.assignmentId, work.id),
              eq(submissions.learnerId, learner),
            ),
          )
          .limit(1);
        if (!row) return null;
        if (JSON.stringify(row.answers) !== JSON.stringify(answers))
          return {
            status: 409,
            body: {
              error:
                "You already submitted different answers for this assessment.",
            },
          };
        return { status: 200, body: learnerReceipt(row) };
      };
      const existing = await previous();
      if (existing) return existing;
      const [legacy] = await tx
        .select({ id: legacySubmissions.id })
        .from(legacySubmissions)
        .where(
          and(
            eq(legacySubmissions.assignmentId, work.id),
            eq(legacySubmissions.userId, learner),
          ),
        )
        .limit(1);
      if (legacy || (work.dueAt && work.dueAt.getTime() <= Date.now()))
        return {
          status: 409,
          body: {
            error: legacy
              ? "You already submitted this assessment."
              : "The deadline for this assessment has passed.",
          },
        };
      const questions = questionNumbers.safeParse(work.questions);
      if (!questions.success || answers.length !== questions.data.length)
        return {
          status: 400,
          body: { error: "Enter one answer for each question." },
        };
      const [row] = await tx
        .insert(submissions)
        .values({ assignmentId: work.id, learnerId: learner, answers })
        .onConflictDoNothing()
        .returning();
      return row
        ? { status: 201, body: learnerReceipt(row) }
        : ((await previous()) ?? {
            status: 409,
            body: {
              error: "This assessment changed. Reload it before retrying.",
            },
          });
    });
    res.status(response.status).json(response.body);
  },
);

function currentRoster() {
  return exists(
    db
      .select({ id: schoolMembers.userId })
      .from(schoolMembers)
      .innerJoin(
        groupMembers,
        and(
          eq(groupMembers.groupId, assignments.groupId),
          eq(groupMembers.userId, schoolMembers.userId),
        ),
      )
      .where(
        and(
          eq(schoolMembers.organizationId, assignments.organizationId),
          eq(schoolMembers.userId, submissions.learnerId),
          eq(schoolMembers.role, "learner"),
        ),
      ),
  );
}

router.get("/organizations/:orgId/written-submissions", async (req, res) => {
  const reviewer = actor(req, res);
  if (!reviewer) return;
  const org = id.safeParse(req.params.orgId),
    after = cursor.safeParse(req.query.after);
  if (!org.success || !after.success) {
    res.sendStatus(400);
    return;
  }
  if (!(await isReviewer(org.data, reviewer))) {
    res.sendStatus(403);
    return;
  }
  const rows = await db
    .select({
      id: submissions.id,
      title: exams.title,
      submittedAt: submissions.submittedAt,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(submissions)
    .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
    .innerJoin(
      groups,
      and(
        eq(groups.id, assignments.groupId),
        eq(groups.organizationId, org.data),
      ),
    )
    .innerJoin(exams, and(eq(exams.id, assignments.examId), examForAssignedSchool(assignments.organizationId)))
    .innerJoin(users, eq(users.id, submissions.learnerId))
    .where(
      and(
        eq(assignments.organizationId, org.data),
        isNull(submissions.result),
        gt(submissions.id, after.data ?? 0),
        currentRoster(),
      ),
    )
    .orderBy(asc(submissions.id))
    .limit(pageSize + 1);
  res.json({
    items: rows.slice(0, pageSize),
    next: rows.length > pageSize ? rows[pageSize - 1].id : null,
  });
});

function reviewerSubmission(organizationId: number, submissionId: number) {
  return db
    .select({
      submission: submissions,
      title: exams.title,
      questions: exams.questions,
    })
    .from(submissions)
    .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
    .innerJoin(
      groups,
      and(
        eq(groups.id, assignments.groupId),
        eq(groups.organizationId, organizationId),
      ),
    )
    .innerJoin(exams, and(eq(exams.id, assignments.examId), examForAssignedSchool(assignments.organizationId)))
    .where(
      and(
        eq(assignments.organizationId, organizationId),
        eq(submissions.id, submissionId),
        currentRoster(),
      ),
    )
    .limit(1);
}

router.get(
  "/organizations/:orgId/written-submissions/:submissionId",
  async (req, res) => {
    const reviewer = actor(req, res);
    if (!reviewer) return;
    const org = id.safeParse(req.params.orgId),
      idResult = id.safeParse(req.params.submissionId);
    if (!org.success || !idResult.success) {
      res.sendStatus(400);
      return;
    }
    if (!(await isReviewer(org.data, reviewer))) {
      res.sendStatus(403);
      return;
    }
    const [detail] = await reviewerSubmission(org.data, idResult.data);
    if (!detail) {
      res.sendStatus(404);
      return;
    }
    res.json({
      title: detail.title,
      questions: detail.questions,
      answers: detail.submission.answers,
      ...learnerReceipt(detail.submission),
    });
  },
);

router.post(
  "/organizations/:orgId/written-submissions/:submissionId/review",
  async (req, res) => {
    const reviewer = actor(req, res);
    if (!reviewer) return;
    const org = id.safeParse(req.params.orgId),
      submission = id.safeParse(req.params.submissionId);
    const input = marksInput.safeParse(req.body);
    if (!org.success || !submission.success || !input.success) {
      res
        .status(400)
        .json({ error: "Enter a mark and feedback for every question." });
      return;
    }
    if (!(await isReviewer(org.data, reviewer))) {
      res.sendStatus(403);
      return;
    }
    const [detail] = await reviewerSubmission(org.data, submission.data);
    if (!detail) {
      res.sendStatus(404);
      return;
    }
    const questions = questionNumbers.safeParse(detail.questions);
    if (
      !questions.success ||
      input.data.marks.length !== questions.data.length ||
      input.data.marks.some(
        (mark, index) => mark.awardedMarks > questions.data[index].maxMarks,
      )
    ) {
      res
        .status(400)
        .json({
          error:
            "Award a mark between zero and the question's maximum for each question.",
        });
      return;
    }
    const marks = input.data.marks.map((mark, index) => ({
      ...mark,
      maxMarks: questions.data[index].maxMarks,
    }));
    const awardedMarks =
      Math.round(
        marks.reduce((sum, mark) => sum + mark.awardedMarks, 0) * 100,
      ) / 100;
    const maxMarks = marks.reduce((sum, mark) => sum + mark.maxMarks, 0);
    const result = {
      marks,
      awardedMarks,
      maxMarks,
      percentage: Math.round((1000 * awardedMarks) / maxMarks) / 10,
    };
    const currentAssignment = db
      .select({ id: assignments.id })
      .from(assignments)
      .innerJoin(
        groups,
        and(
          eq(groups.id, assignments.groupId),
          eq(groups.organizationId, org.data),
        ),
      )
      .where(
        and(
          eq(assignments.id, submissions.assignmentId),
          eq(assignments.organizationId, org.data),
          currentRoster(),
        ),
      );
    const [updated] = await db
      .update(submissions)
      .set({ result, reviewedAt: new Date(), reviewedBy: reviewer })
      .where(
        and(
          eq(submissions.id, detail.submission.id),
          eq(submissions.assignmentId, detail.submission.assignmentId),
          exists(reviewerMembership(org.data, reviewer)),
          exists(currentAssignment),
          isNull(submissions.result),
        ),
      )
      .returning();
    if (!updated) {
      res
        .status(409)
        .json({
          error:
            "This assessment was already marked or your access changed. Refresh the queue.",
        });
      return;
    }
    res.json(learnerReceipt(updated));
  },
);

export default router;
