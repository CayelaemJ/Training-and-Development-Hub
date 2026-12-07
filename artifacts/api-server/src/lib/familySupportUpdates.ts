import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  notExists,
  or,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  academicCoursesTable as courses,
  courseEnrollmentsTable as enrolments,
  courseStaffAssignmentsTable as staff,
  db,
  familySupportRecipientsTable as recipients,
  familySupportUpdatesTable as updates,
  guardianRelationshipsTable as relationships,
  guardianVerificationEventsTable as verifications,
  learnerSupportTicketsTable as tickets,
  organizationMembersTable as members,
  supportRecommendationsTable as recommendations,
  verifiedEnrollmentsTable as verifiedEnrolments,
} from "@workspace/db";

type QueryDb = Pick<typeof db, "select">;
type Plan = {
  organizationId: number;
  ticketId: number;
  learnerId: string;
  courseId: number;
  academicYear: number;
};
const newer = alias(verifications, "newer_family_verification");

export function familyUpdatesEnabled(env: NodeJS.ProcessEnv = process.env) {
  return (
    env.CABO_GUARDIAN_SUPPORT_NOTICES_ENABLED === "true" &&
    env.ENABLE_LEARNER_SUCCESS_LOOP === "true" &&
    env.CABO_COUNTRY_PILOT_ENFORCEMENT === "true"
  );
}

function currentFamilyVerification(database: QueryDb) {
  return notExists(
    database
      .select({ id: newer.id })
      .from(newer)
      .where(
        and(
          or(
            eq(newer.organizationId, verifications.organizationId),
            eq(newer.decision, "revoked"),
          ),
          eq(newer.relationshipId, verifications.relationshipId),
          or(
            gt(newer.createdAt, verifications.createdAt),
            and(
              eq(newer.createdAt, verifications.createdAt),
              gt(newer.id, verifications.id),
            ),
          ),
        ),
      ),
  );
}

function activeSchoolEnrolment(
  database: QueryDb,
  org: number,
  learner: string | typeof tickets.learnerId,
  year: number,
) {
  return exists(
    database
      .select({ id: verifiedEnrolments.id })
      .from(verifiedEnrolments)
      .where(
        and(
          eq(verifiedEnrolments.organizationId, org),
          eq(verifiedEnrolments.learnerId, learner),
          eq(verifiedEnrolments.academicYear, year),
          eq(verifiedEnrolments.status, "active"),
        ),
      ),
  );
}

function currentClassLearner(
  database: QueryDb,
  org: number,
  course: number | typeof tickets.courseId,
  learner: string | typeof tickets.learnerId,
) {
  return exists(
    database
      .select({ id: enrolments.id })
      .from(enrolments)
      .innerJoin(
        members,
        and(
          eq(members.organizationId, org),
          eq(members.userId, enrolments.userId),
          eq(members.role, "learner"),
        ),
      )
      .where(
        and(eq(enrolments.courseId, course), eq(enrolments.userId, learner)),
      ),
  );
}

export async function familyPlan(
  database: QueryDb,
  org: number,
  ticket: number,
  actor: string,
  lock = false,
) {
  const assigned = database
    .select({ id: staff.courseId })
    .from(staff)
    .where(
      and(
        eq(staff.organizationId, org),
        eq(staff.courseId, tickets.courseId),
        eq(staff.staffId, actor),
      ),
    )
    .limit(1);
  const query = database
    .select({
      organizationId: tickets.organizationId,
      ticketId: tickets.id,
      learnerId: tickets.learnerId,
      courseId: tickets.courseId,
      academicYear: recommendations.academicYear,
    })
    .from(tickets)
    .innerJoin(
      recommendations,
      and(
        eq(recommendations.ticketId, tickets.id),
        eq(recommendations.organizationId, org),
        eq(recommendations.courseId, tickets.courseId),
        eq(recommendations.learnerId, tickets.learnerId),
        eq(recommendations.status, "accepted"),
      ),
    )
    .innerJoin(
      courses,
      and(eq(courses.id, tickets.courseId), eq(courses.organizationId, org)),
    )
    .innerJoin(
      members,
      and(eq(members.organizationId, org), eq(members.userId, actor)),
    )
    .where(
      and(
        eq(tickets.id, ticket),
        eq(tickets.organizationId, org),
        or(
          inArray(members.role, ["owner", "admin"]),
          and(
            inArray(members.role, ["teacher", "assessor"]),
            eq(tickets.assignedTo, actor),
            exists(lock ? assigned.for("share") : assigned),
          ),
        ),
      ),
    )
    .limit(1);
  const [plan] = await (lock
    ? query.for("update", { of: [tickets, members] })
    : query);
  return plan;
}

export async function verifiedFamilyRecipients(database: QueryDb, plan: Plan) {
  return database
    .select({
      relationshipId: relationships.id,
      verificationId: verifications.id,
    })
    .from(relationships)
    .innerJoin(
      verifications,
      and(
        eq(verifications.relationshipId, relationships.id),
        eq(verifications.organizationId, plan.organizationId),
        eq(verifications.decision, "verified"),
      ),
    )
    .where(
      and(
        eq(relationships.learnerId, plan.learnerId),
        eq(relationships.status, "verified"),
        currentFamilyVerification(database),
        activeSchoolEnrolment(
          database,
          plan.organizationId,
          plan.learnerId,
          plan.academicYear,
        ),
        currentClassLearner(
          database,
          plan.organizationId,
          plan.courseId,
          plan.learnerId,
        ),
      ),
    )
    .orderBy(asc(relationships.id))
    .for("share", { of: relationships });
}

export async function familyUpdatesForGuardian(
  guardian: string,
  organizationId: number,
  learner: string,
  year: number,
) {
  if (!familyUpdatesEnabled()) return [];
  return db
    .select({
      id: updates.id,
      message: updates.message,
      publishedAt: updates.publishedAt,
    })
    .from(updates)
    .innerJoin(
      tickets,
      and(
        eq(tickets.id, updates.ticketId),
        eq(tickets.organizationId, organizationId),
        eq(tickets.learnerId, learner),
      ),
    )
    .innerJoin(
      courses,
      and(
        eq(courses.id, tickets.courseId),
        eq(courses.organizationId, organizationId),
      ),
    )
    .innerJoin(recipients, eq(recipients.updateId, updates.id))
    .innerJoin(
      relationships,
      and(
        eq(relationships.id, recipients.relationshipId),
        eq(relationships.guardianId, guardian),
        eq(relationships.learnerId, learner),
        eq(relationships.status, "verified"),
      ),
    )
    .innerJoin(
      verifications,
      and(
        eq(verifications.id, recipients.verificationId),
        eq(verifications.organizationId, organizationId),
        eq(verifications.relationshipId, relationships.id),
        eq(verifications.decision, "verified"),
      ),
    )
    .where(
      and(
        eq(updates.organizationId, organizationId),
        eq(updates.academicYear, year),
        isNull(updates.withdrawnAt),
        currentFamilyVerification(db),
        activeSchoolEnrolment(db, organizationId, learner, year),
        currentClassLearner(db, organizationId, tickets.courseId, learner),
      ),
    )
    .orderBy(desc(updates.publishedAt), desc(updates.id))
    .limit(8);
}
