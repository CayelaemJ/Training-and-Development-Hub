import { Router, type IRouter } from "express";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  academicAssessmentsTable as assessments,
  academicCoursesTable as courses,
  academicGradesTable as grades,
  academicPeriodsTable as periods,
  courseEnrollmentsTable as enrollments,
  db,
  educationFrameworkVersionsTable as frameworks,
  learnerSupportEventsTable as events,
  learnerSupportTicketsTable as tickets,
  organizationMembersTable as members,
  supportRecommendationsTable as recommendations,
  usersTable as users,
} from "@workspace/db";
import {
  assessmentSignals,
  comparableCategories,
  defaultSupportRules,
  evidenceWindow,
} from "../lib/earlySupportSignals";

const positive = z.coerce.number().int().positive().max(2147483647);
const selection = z.object({
  courseId: positive,
  academicYear: z.coerce.number().int().min(2000).max(2200),
});
const scanInput = selection
  .extend({ after: z.string().max(255).default("") })
  .strict();
const queueInput = selection
  .extend({
    after: z.coerce.number().int().min(0).max(2147483647).default(0),
    status: z.enum(["pending", "accepted", "dismissed"]).default("pending"),
  })
  .strict();
const reviewInput = z.discriminatedUnion("decision", [
  z
    .object({
      decision: z.literal("accepted"),
      reason: z.string().trim().min(10).max(1000),
      topic: z.string().trim().min(2).max(160),
      practice: z.string().trim().min(5).max(4000),
      reviewAt: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      decision: z.literal("dismissed"),
      reason: z.string().trim().min(10).max(1000),
    })
    .strict(),
]);
const learnerPage = 50;
const queuePage = 25;
type QueryDb = Pick<typeof db, "select">;

function courseLearners(
  organizationId: number,
  courseId: number,
  database: QueryDb = db,
) {
  return database
    .select({ learnerId: enrollments.userId })
    .from(enrollments)
    .innerJoin(
      members,
      and(
        eq(members.userId, enrollments.userId),
        eq(members.organizationId, organizationId),
        eq(members.role, "learner"),
      ),
    )
    .where(eq(enrollments.courseId, courseId));
}

async function recentResults(
  database: QueryDb,
  organizationId: number,
  courseId: number,
  year: number,
  learnerIds: string[],
) {
  const assessedAt = sql`coalesce(${assessments.dueAt}, ${assessments.createdAt})`;
  const ranked = database
    .select({
      learnerId: grades.learnerId,
      gradeId: grades.id,
      title: assessments.title,
      category: assessments.category,
      marks: grades.marks,
      maxMarks: assessments.maxMarks,
      assessedAt: assessedAt.mapWith(assessments.createdAt).as("assessed_at"),
      rank: sql<number>`row_number() over (
      partition by ${grades.learnerId}, ${assessments.category}
      order by ${assessedAt} desc, ${grades.id} desc
    )`.as("recent_rank"),
    })
    .from(grades)
    .innerJoin(assessments, eq(grades.assessmentId, assessments.id))
    .innerJoin(
      periods,
      and(
        eq(assessments.periodId, periods.id),
        eq(periods.organizationId, organizationId),
        eq(periods.year, year),
      ),
    )
    .where(
      and(
        eq(assessments.organizationId, organizationId),
        eq(assessments.courseId, courseId),
        eq(grades.status, "published"),
        inArray(grades.learnerId, learnerIds),
        inArray(assessments.category, comparableCategories),
        sql`${assessments.maxMarks} > 0 and ${assessments.maxMarks} < 'Infinity'::real
          and ${grades.marks} between 0 and ${assessments.maxMarks} and ${assessedAt} <= now()`,
      ),
    )
    .as("ranked_results");

  return database
    .select()
    .from(ranked)
    .where(sql`${ranked.rank} <= ${evidenceWindow}`);
}

// Mounted inside the authenticated, feature-gated school support workflow.
export function supportRecommendationsRouter(
  courseStaff: (org: number, course: number, user: string) => Promise<boolean>,
): IRouter {
  const router: IRouter = Router({ mergeParams: true });

  async function authorized(
    organizationId: number,
    courseId: number,
    userId: string,
  ) {
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(
        and(
          eq(courses.id, courseId),
          eq(courses.organizationId, organizationId),
        ),
      );
    return Boolean(
      course && (await courseStaff(organizationId, courseId, userId)),
    );
  }

  router.get<{ orgId: string }>("/", async (req, res) => {
    const org = positive.safeParse(req.params.orgId);
    const input = queueInput.safeParse(req.query);
    if (!org.success || !input.success) {
      res.status(400).json({ error: "Select a class and academic year." });
      return;
    }
    const { courseId, academicYear, status, after } = input.data;
    if (!(await authorized(org.data, courseId, req.user!.id))) {
      res.sendStatus(403);
      return;
    }
    const rows = await db
      .select({
        id: recommendations.id,
        learnerFirstName: users.firstName,
        learnerLastName: users.lastName,
        category: recommendations.category,
        evidence: recommendations.evidence,
        createdAt: recommendations.createdAt,
        reviewedAt: recommendations.reviewedAt,
        reviewReason: recommendations.reviewReason,
        ticketId: recommendations.ticketId,
      })
      .from(recommendations)
      .innerJoin(users, eq(users.id, recommendations.learnerId))
      .where(
        and(
          eq(recommendations.organizationId, org.data),
          eq(recommendations.courseId, courseId),
          eq(recommendations.academicYear, academicYear),
          eq(recommendations.status, status),
          gt(recommendations.id, after),
          inArray(
            recommendations.learnerId,
            courseLearners(org.data, courseId),
          ),
        ),
      )
      .orderBy(asc(recommendations.id))
      .limit(queuePage + 1);
    res.json({
      items: rows.slice(0, queuePage),
      nextCursor: rows.length > queuePage ? rows[queuePage - 1].id : null,
    });
  });

  router.post<{ orgId: string }>("/scan", async (req, res) => {
    const org = positive.safeParse(req.params.orgId);
    const input = scanInput.safeParse(req.body);
    if (!org.success || !input.success) {
      res.status(400).json({ error: "Select a class and academic year." });
      return;
    }
    const { courseId, academicYear, after } = input.data;
    if (!(await authorized(org.data, courseId, req.user!.id))) {
      res.sendStatus(403);
      return;
    }
    const learners = courseLearners(org.data, courseId).as("course_learners");
    const [page, [framework]] = await Promise.all([
      db
        .selectDistinct()
        .from(learners)
        .where(gt(learners.learnerId, after))
        .orderBy(asc(learners.learnerId))
        .limit(learnerPage + 1),
      db
        .select({ id: frameworks.id, settings: frameworks.settings })
        .from(frameworks)
        .where(eq(frameworks.organizationId, org.data))
        .orderBy(desc(frameworks.id))
        .limit(1),
    ]);
    const ids = page.slice(0, learnerPage).map(({ learnerId }) => learnerId);
    const grades = ids.length
      ? await recentResults(db, org.data, courseId, academicYear, ids)
      : [];
    const signals = assessmentSignals(
      grades,
      framework?.settings.earlySupport ?? defaultSupportRules,
    );
    const saved = signals.length
      ? await db
          .insert(recommendations)
          .values(
            signals.map((signal) => ({
              ...signal,
              organizationId: org.data,
              courseId,
              academicYear,
              frameworkVersionId: framework?.id,
            })),
          )
          .onConflictDoNothing()
          .returning({ id: recommendations.id })
      : [];
    res.json({
      learnersChecked: ids.length,
      added: saved.length,
      nextCursor: page.length > learnerPage ? ids.at(-1) : null,
    });
  });

  router.post<{ orgId: string; recommendationId: string }>(
    "/:recommendationId/review",
    async (req, res) => {
      const org = positive.safeParse(req.params.orgId);
      const id = positive.safeParse(req.params.recommendationId);
      const review = reviewInput.safeParse(req.body);
      if (!org.success || !id.success || !review.success) {
        res.status(400).json({
          error:
            "Enter a review reason and complete the support plan when assigning practice.",
        });
        return;
      }
      const decision = review.data;
      if (
        decision.decision === "accepted" &&
        new Date(decision.reviewAt) <= new Date()
      ) {
        res.status(400).json({ error: "Choose a future review date." });
        return;
      }
      const reviewer = req.user!.id;
      const [existing] = await db
        .select({ courseId: recommendations.courseId })
        .from(recommendations)
        .where(
          and(
            eq(recommendations.id, id.data),
            eq(recommendations.organizationId, org.data),
          ),
        );
      if (
        !existing ||
        !(await authorized(org.data, existing.courseId, reviewer))
      ) {
        res.sendStatus(404);
        return;
      }

      const result = await db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(recommendations)
          .where(
            and(
              eq(recommendations.id, id.data),
              eq(recommendations.organizationId, org.data),
              eq(recommendations.status, "pending"),
              inArray(
                recommendations.learnerId,
                courseLearners(org.data, existing.courseId, tx),
              ),
            ),
          )
          .for("update");
        if (!row)
          return {
            error:
              "The recommendation was already reviewed or is no longer available.",
          };

        let ticketId: number | null = null;
        if (decision.decision === "accepted") {
          const grades = await recentResults(
            tx,
            org.data,
            row.courseId,
            row.academicYear,
            [row.learnerId],
          );
          const stillSupported = assessmentSignals(
            grades,
            row.evidence.rules,
          ).some(
            ({ category, fingerprint }) =>
              category === row.category && fingerprint === row.fingerprint,
          );
          if (!stillSupported)
            return {
              error:
                "Assessment results changed. Dismiss this recommendation and check results again.",
            };

          const [ticket] = await tx
            .insert(tickets)
            .values({
              organizationId: org.data,
              courseId: row.courseId,
              frameworkVersionId: row.frameworkVersionId,
              learnerId: row.learnerId,
              concept: decision.topic,
              question: "Your educator has planned extra practice.",
              attempted:
                "Use the practice steps below and ask your educator if you need help.",
              status: "in_progress",
              assignedTo: reviewer,
              requestKey: "educator-support:" + row.id,
              baselineGradeId: row.evidence.results[0].gradeId,
              reviewAt: new Date(decision.reviewAt),
            })
            .returning({ id: tickets.id });
          ticketId = ticket.id;
          await tx.insert(events).values([
            {
              ticketId,
              actorId: reviewer,
              kind: "created",
              body: "Educator reviewed and assigned a support plan.",
            },
            {
              ticketId,
              actorId: reviewer,
              kind: "practice",
              body: decision.practice,
              metadata: { reviewAt: decision.reviewAt },
            },
          ]);
        }
        await tx
          .update(recommendations)
          .set({
            status: decision.decision,
            reviewerId: reviewer,
            reviewReason: decision.reason,
            reviewedAt: new Date(),
            ticketId,
          })
          .where(
            and(
              eq(recommendations.id, row.id),
              eq(recommendations.organizationId, org.data),
            ),
          );
        return { ticketId };
      });
      if ("error" in result) {
        res.status(409).json({ error: result.error });
        return;
      }
      res.json(result);
    },
  );

  return router;
}
