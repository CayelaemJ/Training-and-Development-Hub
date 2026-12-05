import { and, desc, eq, exists, inArray, sql } from "drizzle-orm";
import {
  db, organizationMembersTable, managementRoleGrantsTable, institutionSetupTable,
  guardianRelationshipsTable, guardianVerificationEventsTable, verifiedEnrollmentsTable,
} from "@workspace/db";
import { isPlatformSuperadmin } from "./portalAccess";
import { regimeFor, type PrivacyRegime } from "./jurisdictionPolicy";
import type { MemberContext } from "./accountabilityPolicy";

/** Role and management grants of one account inside one school, read from the database. */
export async function memberContext(organizationId: number, userId: string): Promise<MemberContext> {
  const [member, grants] = await Promise.all([
    db.select({ role: organizationMembersTable.role }).from(organizationMembersTable)
      .where(and(eq(organizationMembersTable.organizationId, organizationId), eq(organizationMembersTable.userId, userId))).limit(1),
    db.select({ role: managementRoleGrantsTable.role }).from(managementRoleGrantsTable)
      .where(and(eq(managementRoleGrantsTable.organizationId, organizationId), eq(managementRoleGrantsTable.userId, userId))).limit(20),
  ]);
  return { userId, orgRole: member[0]?.role ?? null, grants: grants.map(g => g.role), superadmin: isPlatformSuperadmin(userId) };
}

/** Current guardian access requires a relationship, active enrolment and latest school decision. */
export function verifiedGuardianLearners(guardianId: string, organizationIds?: readonly number[]) {
  const latestDecision = db.select({ decision: guardianVerificationEventsTable.decision }).from(guardianVerificationEventsTable)
    .where(and(eq(guardianVerificationEventsTable.relationshipId, guardianRelationshipsTable.id),
      eq(guardianVerificationEventsTable.organizationId, verifiedEnrollmentsTable.organizationId)))
    .orderBy(desc(guardianVerificationEventsTable.createdAt), desc(guardianVerificationEventsTable.id)).limit(1);
  const authorizedEnrollment = db.select({ id: verifiedEnrollmentsTable.id }).from(verifiedEnrollmentsTable)
    .where(and(eq(verifiedEnrollmentsTable.learnerId, guardianRelationshipsTable.learnerId),
      eq(verifiedEnrollmentsTable.status, "active"),
      organizationIds === undefined ? undefined : inArray(verifiedEnrollmentsTable.organizationId, organizationIds),
      eq(sql<string>`(${latestDecision})`, "verified")));
  return db.select({ learnerId: guardianRelationshipsTable.learnerId })
    .from(guardianRelationshipsTable)
    .where(and(eq(guardianRelationshipsTable.guardianId, guardianId),
      eq(guardianRelationshipsTable.status, "verified"), exists(authorizedEnrollment)));
}

/** Whether the account is a school-verified guardian of a learner actively enrolled here. */
export async function isVerifiedGuardianAt(organizationId: number, guardianId: string, learnerId?: string): Promise<boolean> {
  const learners = verifiedGuardianLearners(guardianId, [organizationId]).as("verified_guardian_learners");
  const [authorized] = await db.select({ learnerId: learners.learnerId }).from(learners)
    .where(learnerId === undefined ? undefined : eq(learners.learnerId, learnerId)).limit(1);
  return Boolean(authorized);
}

/** The privacy regime that applies to one school, chosen from its recorded country. */
export async function regimeForOrganization(
  organizationId: number,
  executor: Pick<typeof db, "select"> = db,
): Promise<PrivacyRegime> {
  const [setup] = await executor.select({ countryCode: institutionSetupTable.countryCode }).from(institutionSetupTable)
    .where(eq(institutionSetupTable.organizationId, organizationId)).limit(1);
  return regimeFor(setup?.countryCode ?? null);
}
