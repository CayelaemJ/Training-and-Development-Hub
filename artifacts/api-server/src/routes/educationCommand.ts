import { Router, type IRouter } from "express";
import { and, asc, count, countDistinct, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db, organizationsTable, organizationMembersTable, managementRoleGrantsTable,
  verifiedEnrollmentsTable, schoolAttendanceTable,
} from "@workspace/db";
import { isPlatformSuperadmin } from "../lib/portalAccess";
import { auditSuperadmin } from "../lib/platformAudit";
import {
  safeAggregate, canSeeSchoolRollup, configuredMinimumCohort, recordedAttendanceRate, OVERSIGHT_ROLES,
} from "../lib/commandCentrePolicy";

const router: IRouter = Router();
const query = z.strictObject({
  year: z.coerce.number().int().min(2000).max(2200),
  after: z.coerce.number().int().min(0).max(2147483647).default(0),
});
const PAGE_SIZE = 100;

router.get("/education-command/overview", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!req.isAuthenticated()) { res.sendStatus(401); return; }
  const parsed = query.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Choose a valid reporting year and page." }); return; }
  const threshold = configuredMinimumCohort(process.env.CABO_AGGREGATE_MIN_COHORT);
  if (threshold === null) { res.status(503).json({ error: "Reporting privacy settings are unavailable." }); return; }

  const { year, after } = parsed.data;
  const user = req.user.id;
  const superadmin = isPlatformSuperadmin(user);
  let authorizedIds: number[] = [];
  if (superadmin) {
    await auditSuperadmin(user, "education_command_read");
  } else {
    const [members, grants] = await Promise.all([
      db.select({ organizationId: organizationMembersTable.organizationId, role: organizationMembersTable.role })
        .from(organizationMembersTable).where(and(eq(organizationMembersTable.userId, user), gt(organizationMembersTable.organizationId, after))),
      db.selectDistinct({ organizationId: managementRoleGrantsTable.organizationId }).from(managementRoleGrantsTable)
        .where(and(eq(managementRoleGrantsTable.userId, user), gt(managementRoleGrantsTable.organizationId, after),
          inArray(managementRoleGrantsTable.role, OVERSIGHT_ROLES))),
    ]);
    const delegated = new Set(grants.map(grant => grant.organizationId));
    authorizedIds = members.filter(member =>
      canSeeSchoolRollup(member.role, delegated.has(member.organizationId) ? OVERSIGHT_ROLES : [], false))
      .map(member => member.organizationId);
  }

  const page = superadmin || authorizedIds.length
    ? await db.select({ id: organizationsTable.id, name: organizationsTable.name }).from(organizationsTable)
      .where(and(gt(organizationsTable.id, after), superadmin ? undefined : inArray(organizationsTable.id, authorizedIds)))
      .orderBy(asc(organizationsTable.id)).limit(PAGE_SIZE + 1)
    : [];
  const organizations = page.slice(0, PAGE_SIZE);
  const ids = organizations.map(org => org.id);
  const enrolled = db.selectDistinct({ organizationId: verifiedEnrollmentsTable.organizationId, learnerId: verifiedEnrollmentsTable.learnerId })
    .from(verifiedEnrollmentsTable).where(and(inArray(verifiedEnrollmentsTable.organizationId, ids),
      eq(verifiedEnrollmentsTable.academicYear, year), eq(verifiedEnrollmentsTable.status, "active")))
    .as("enrolled");
  const present = inArray(schoolAttendanceTable.status, ["present", "late"]);
  const [enrollmentTotals, attendanceTotals] = ids.length ? await Promise.all([
    db.select({ organizationId: enrolled.organizationId, learners: count() }).from(enrolled).groupBy(enrolled.organizationId),
    db.select({
      organizationId: schoolAttendanceTable.organizationId,
      recordedEntries: count(),
      presentEntries: count(sql`CASE WHEN ${present} THEN 1 END`),
      attendanceLearners: countDistinct(schoolAttendanceTable.learnerId),
      presentLearners: countDistinct(sql`CASE WHEN ${present} THEN ${schoolAttendanceTable.learnerId} END`),
      otherLearners: countDistinct(sql`CASE WHEN NOT (${present}) THEN ${schoolAttendanceTable.learnerId} END`),
    }).from(schoolAttendanceTable).innerJoin(enrolled, and(eq(enrolled.organizationId, schoolAttendanceTable.organizationId),
      eq(enrolled.learnerId, schoolAttendanceTable.learnerId)))
      .where(and(gte(schoolAttendanceTable.day, `${year}-01-01`), lt(schoolAttendanceTable.day, `${year + 1}-01-01`)))
      .groupBy(schoolAttendanceTable.organizationId),
  ]) : [[], []];
  const enrolledBySchool = new Map(enrollmentTotals.map(item => [item.organizationId, item.learners]));
  const attendanceBySchool = new Map(attendanceTotals.map(item => [item.organizationId, item]));
  const schools = organizations.map(org => {
    const population = enrolledBySchool.get(org.id) ?? 0;
    const learnerCount = safeAggregate(population, threshold);
    const rate = recordedAttendanceRate(population, attendanceBySchool.get(org.id), threshold);
    return {
      ...org,
      learnerCount,
      attendanceRate: rate,
      recordedAttendanceRate: rate,
      privacySuppressed: learnerCount === null || rate === null,
    };
  });

  res.json({
    year,
    generatedAt: new Date().toISOString(),
    authorization: "current_institution_membership_and_reporting_authority",
    minimumCohort: threshold,
    institutions: schools.length,
    schools,
    nextAfter: page.length > PAGE_SIZE ? schools.at(-1)?.id ?? null : null,
    metricDefinitions: {
      attendanceRate: {
        aliasOf: "recordedAttendanceRate",
        meaning: "Present or late records divided by all attendance records for the institution’s active enrolment cohort",
        grain: "institution and calendar year",
        denominator: "Recorded attendance entries only",
        limitation: "Expected learner-days and recording completeness are unavailable. Each outcome group must include enough distinct learners.",
      },
    },
    nationalVerified: false,
    officialDbEData: false,
  });
});
export default router;
