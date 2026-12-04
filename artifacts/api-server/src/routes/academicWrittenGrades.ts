import { examForAssignedSchool } from "../lib/schoolWrittenExams";
import { Router, type IRouter } from "express";
import { and, eq, exists, gt, inArray, isNotNull, notExists, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  academicAssessmentsTable as assessments,
  academicCoursesTable as courses,
  academicExamLinksTable as links,
  academicGradeEventsTable as events,
  academicGradesTable as grades,
  academicWrittenGradeReviewsTable as reviews,
  courseEnrollmentsTable as enrollments,
  courseStaffAssignmentsTable as staff,
  db,
  educatorWrittenSubmissionsTable as submissions,
  examAssignmentsTable as assignments,
  learnerGroupMembersTable as groupMembers,
  learnerGroupsTable as groups,
  organizationMembersTable as members,
  writtenExamsTable as exams,
} from "@workspace/db";

const router: IRouter = Router();
const id = z.coerce.number().int().min(1).max(2147483647);
const payload = z.strictObject({
  reason: z.string().trim().min(5).max(2000),
  expectedMarks: z.number().min(0),
  assessmentMax: z.number().positive(),
});
const mark = z.object({ awardedMarks: z.number().min(0), maxMarks: z.number().positive() });
const roles = ["owner", "admin", "teacher", "assessor"];
const pageSize = 20;
const base = "/organizations/:orgId/academic";

function actorMembership(org: number, actor: string) {
  return db.select({ id: members.userId }).from(members).where(and(
    eq(members.organizationId, org), eq(members.userId, actor), inArray(members.role, roles),
  ));
}

function currentWrittenGrades(executor: Pick<typeof db, "select">, org: number, actor: string, lock = false) {
  const assigned = executor.select({ id: staff.staffId }).from(staff).where(and(
    eq(staff.organizationId, org), eq(staff.courseId, assessments.courseId), eq(staff.staffId, actor),
  ));
  const reviewer = executor.select({ id: members.userId }).from(members).where(and(
    eq(members.organizationId, org), eq(members.userId, actor),
    or(inArray(members.role, ["owner", "admin"]),
      and(inArray(members.role, ["teacher", "assessor"]), exists(lock ? assigned.for("share") : assigned))),
  ));
  const learner = executor.select({ id: members.userId }).from(members)
    .innerJoin(groupMembers, and(eq(groupMembers.groupId, assignments.groupId), eq(groupMembers.userId, members.userId)))
    .innerJoin(enrollments, and(eq(enrollments.courseId, assessments.courseId), eq(enrollments.userId, members.userId)))
    .where(and(eq(members.organizationId, org), eq(members.userId, submissions.learnerId), eq(members.role, "learner")));
  return {
    rows: executor.select({
      id: submissions.id,
      linkId: links.id,
      assessmentId: assessments.id,
      title: assessments.title,
      learnerId: submissions.learnerId,
      assessmentMax: assessments.maxMarks,
      awardedMarks: sql<unknown>`${submissions.result}->'awardedMarks'`,
      maxMarks: sql<unknown>`${submissions.result}->'maxMarks'`,
      reviewedAt: submissions.reviewedAt,
    }).from(submissions)
      .innerJoin(assignments, and(eq(assignments.id, submissions.assignmentId), eq(assignments.organizationId, org)))
      .innerJoin(groups, and(eq(groups.id, assignments.groupId), eq(groups.organizationId, org)))
      .innerJoin(exams, and(eq(exams.id, assignments.examId), examForAssignedSchool(org)))
      .innerJoin(links, eq(links.assignmentId, assignments.id))
      .innerJoin(assessments, and(eq(assessments.id, links.assessmentId), eq(assessments.organizationId, org)))
      .innerJoin(courses, and(eq(courses.id, assessments.courseId), eq(courses.organizationId, org))),
    scope: and(isNotNull(submissions.result), isNotNull(submissions.reviewedBy), exists(lock ? reviewer.for("share") : reviewer), exists(lock ? learner.for("share") : learner)),
  };
}

function convertedMark(row: { awardedMarks: unknown; maxMarks: unknown; assessmentMax: number }) {
  const result = mark.safeParse(row);
  if (!result.success || result.data.awardedMarks > result.data.maxMarks || row.assessmentMax <= 0) return null;
  const { awardedMarks, maxMarks } = result.data;
  return { awardedMarks, maxMarks, proposedMarks: Math.min(row.assessmentMax, Math.round(100 * (awardedMarks / maxMarks) * row.assessmentMax) / 100) };
}

router.get(`${base}/pending-written-marks`, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!req.isAuthenticated()) { res.sendStatus(401); return; }
  const org = id.safeParse(req.params.orgId);
  const after = id.optional().safeParse(req.query.after);
  if (!org.success || !after.success) { res.sendStatus(400); return; }
  const actor = req.user.id;
  if (!(await actorMembership(org.data, actor).limit(1)).length) { res.sendStatus(403); return; }
  const { rows, scope } = currentWrittenGrades(db, org.data, actor);
  const priorReview = db.select({ id: reviews.submissionId }).from(reviews).where(eq(reviews.submissionId, submissions.id));
  const priorGrade = db.select({ id: grades.id }).from(grades).where(and(
    eq(grades.assessmentId, assessments.id), eq(grades.learnerId, submissions.learnerId),
  ));
  const items = await rows.where(and(scope, gt(submissions.id, after.data ?? 0), notExists(priorReview), notExists(priorGrade)))
    .orderBy(submissions.id).limit(pageSize + 1);
  res.json({
    items: items.slice(0, pageSize).flatMap(({ linkId: _link, ...item }) => {
      const converted = convertedMark(item);
      return converted ? [{ ...item, ...converted }] : [];
    }),
    next: items.length > pageSize ? items[pageSize - 1].id : null,
  });
});

router.post(`${base}/written-marks/:submissionId/publish`, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!req.isAuthenticated()) { res.sendStatus(401); return; }
  const org = id.safeParse(req.params.orgId);
  const submissionId = id.safeParse(req.params.submissionId);
  const input = payload.safeParse(req.body);
  if (!org.success || !submissionId.success || !input.success) {
    res.status(400).json({ error: "Enter a reason for publishing this mark." }); return;
  }
  const actor = req.user.id;
  if (!(await actorMembership(org.data, actor).limit(1)).length) { res.sendStatus(403); return; }

  const result = await db.transaction(async tx => {
    const { rows, scope } = currentWrittenGrades(tx, org.data, actor, true);
    // Lock the source, grade scale and assignment link until the audited write commits.
    const [row] = await rows.where(and(scope, eq(submissions.id, submissionId.data))).for("share").limit(1);
    if (!row) return { status: 404, body: { error: "Reviewed written mark is unavailable." } };
    const converted = convertedMark(row);
    if (!converted) return { status: 409, body: { error: "Check the written mark and assessment scale before publishing." } };
    if (converted.proposedMarks !== input.data.expectedMarks || row.assessmentMax !== input.data.assessmentMax) {
      return { status: 409, body: { error: "The mark or assessment scale changed. Refresh the page and review it again." } };
    }
    // Serialize against both other publishers and first-time gradebook entry.
    const [grade] = await tx.insert(grades).values({
      assessmentId: row.assessmentId, learnerId: row.learnerId, marks: converted.proposedMarks,
      status: "published", reviewedBy: actor,
    }).onConflictDoNothing({ target: [grades.assessmentId, grades.learnerId] })
      .returning({ id: grades.id, marks: grades.marks });
    if (!grade) return { status: 409, body: { error: "This assessment already has a grade for the learner. Use the gradebook to review it." } };
    await tx.insert(events).values({
      gradeId: grade.id, changedBy: actor, newMarks: grade.marks, newStatus: "published", reason: input.data.reason,
    });
    await tx.insert(reviews).values({ submissionId: row.id, gradeId: grade.id, linkId: row.linkId, reviewerId: actor });
    return { status: 201, body: { gradeId: grade.id, marks: grade.marks } };
  });
  res.status(result.status).json(result.body);
});

export default router;
