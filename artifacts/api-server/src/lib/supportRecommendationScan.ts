import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import {
  academicAssessmentsTable as assessments,
  academicGradesTable as grades,
  academicPeriodsTable as periods,
  courseEnrollmentsTable as enrollments,
  db,
  educationFrameworkVersionsTable as frameworks,
  organizationMembersTable as members,
  supportRecommendationsTable as recommendations,
} from "@workspace/db";
import {
  assessmentSignals,
  comparableCategories,
  defaultSupportRules,
  evidenceWindow,
} from "./earlySupportSignals";

const learnerPage = 50;
type QueryDb = Pick<typeof db, "select">;

function courseRoster(organizationId: number, database: QueryDb) {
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
    );
}

export function courseLearners(
  organizationId: number,
  courseId: number | typeof recommendations.courseId,
  database: QueryDb = db,
) {
  return courseRoster(organizationId, database).where(
    eq(enrollments.courseId, courseId),
  );
}

export async function recentResults(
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

export async function scanSupportPage(
  database: Pick<typeof db, "select" | "insert">,
  {
    organizationId,
    courseId,
    academicYear,
  }: { organizationId: number; courseId: number; academicYear: number },
  after: string,
) {
  const page = await courseRoster(organizationId, database)
    .where(
      and(eq(enrollments.courseId, courseId), gt(enrollments.userId, after)),
    )
    .orderBy(asc(enrollments.userId))
    .limit(learnerPage + 1)
    .for("share");
  if (page.length === 0)
    return { learnersChecked: 0, added: 0, nextCursor: null };
  const [framework] = await database
    .select({ id: frameworks.id, settings: frameworks.settings })
    .from(frameworks)
    .where(eq(frameworks.organizationId, organizationId))
    .orderBy(desc(frameworks.id))
    .limit(1);
  const ids = page.slice(0, learnerPage).map(({ learnerId }) => learnerId);
  const grades = await recentResults(
    database,
    organizationId,
    courseId,
    academicYear,
    ids,
  );
  const signals = assessmentSignals(
    grades,
    framework?.settings.earlySupport ?? defaultSupportRules,
  );
  const saved = signals.length
    ? await database
        .insert(recommendations)
        .values(
          signals.map((signal) => ({
            ...signal,
            organizationId,
            courseId,
            academicYear,
            frameworkVersionId: framework?.id,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: recommendations.id })
    : [];
  return {
    learnersChecked: ids.length,
    added: saved.length,
    nextCursor: page.length > learnerPage ? ids.at(-1) : null,
  };
}
