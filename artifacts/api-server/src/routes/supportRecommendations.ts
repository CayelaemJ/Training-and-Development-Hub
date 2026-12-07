import { Router, type IRouter } from "express";
import { and, asc, desc, eq, exists, gt, inArray, or } from "drizzle-orm";
import { z } from "zod/v4";
import {
  academicCoursesTable as courses,
  courseStaffAssignmentsTable as assignments,
  db,
  learnerSupportEventsTable as events,
  learnerSupportTicketsTable as tickets,
  organizationMembersTable as members,
  supportRecommendationsTable as recommendations,
  usersTable as users,
} from "@workspace/db";
import { assessmentSignals, matchesEvidence } from "../lib/earlySupportSignals";
import {
  courseLearners,
  recentResults,
  scanSupportPage,
} from "../lib/supportRecommendationScan";
import { supportScanScheduleRouter } from "./supportScanSchedule";
import { scheduledSupportEnabled } from "../lib/scheduledSupportScans";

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
const queuePage = 25;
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

  router.use("/schedule", supportScanScheduleRouter(authorized));

  router.get<{ orgId: string }>("/alert", async (req, res) => {
    const org = positive.safeParse(req.params.orgId);
    if (!org.success) {
      res.sendStatus(400);
      return;
    }
    if (!scheduledSupportEnabled()) {
      res.sendStatus(404);
      return;
    }
    const actor = req.user!.id;
    const assigned = db
      .select({ id: assignments.courseId })
      .from(assignments)
      .where(
        and(
          eq(assignments.organizationId, org.data),
          eq(assignments.courseId, recommendations.courseId),
          eq(assignments.staffId, actor),
        ),
      );
    const reviewers = db
      .select({ id: members.userId })
      .from(members)
      .where(
        and(
          eq(members.organizationId, org.data),
          eq(members.userId, actor),
          or(
            inArray(members.role, ["owner", "admin"]),
            and(
              inArray(members.role, ["teacher", "assessor"]),
              exists(assigned),
            ),
          ),
        ),
      );
    const [pending] = await db
      .select({
        courseId: recommendations.courseId,
        academicYear: recommendations.academicYear,
      })
      .from(recommendations)
      .innerJoin(
        courses,
        and(
          eq(courses.id, recommendations.courseId),
          eq(courses.organizationId, org.data),
        ),
      )
      .where(
        and(
          eq(recommendations.organizationId, org.data),
          eq(recommendations.status, "pending"),
          exists(reviewers),
          inArray(
            recommendations.learnerId,
            courseLearners(org.data, recommendations.courseId),
          ),
        ),
      )
      .orderBy(desc(recommendations.id))
      .limit(1);
    res.json({ pending: pending ?? null });
  });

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
    const result = await db.transaction((tx) =>
      scanSupportPage(
        tx,
        {
          organizationId: org.data,
          courseId,
          academicYear,
        },
        after,
      ),
    );
    res.json(result);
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
            (signal) =>
              signal.category === row.category &&
              matchesEvidence(signal, row.fingerprint),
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
