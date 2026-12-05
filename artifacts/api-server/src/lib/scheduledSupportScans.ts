import { and, asc, eq, exists, gte, lte, sql } from "drizzle-orm";
import {
  academicPeriodsTable as periods,
  db,
  supportScanSchedulesTable as schedules,
} from "@workspace/db";
import { logger } from "./logger";
import { schoolDataClearance } from "./schoolDataClearance";
import { scanSupportPage } from "./supportRecommendationScan";

export type SupportScanScope = {
  organizationId: number;
  courseId: number;
  academicYear: number;
};

export function scheduledSupportEnabled(env: NodeJS.ProcessEnv = process.env) {
  return (
    env.ENABLE_LEARNER_SUCCESS_LOOP === "true" &&
    env.CABO_SCHEDULED_SUPPORT_SCANS_ENABLED === "true" &&
    env.CABO_COUNTRY_PILOT_ENFORCEMENT === "true"
  );
}

export function supportScheduleScope({
  organizationId,
  courseId,
  academicYear,
}: SupportScanScope) {
  return and(
    eq(schedules.organizationId, organizationId),
    eq(schedules.courseId, courseId),
    eq(schedules.academicYear, academicYear),
  );
}

export function activeSupportPeriod(
  database: Pick<typeof db, "select">,
  organizationId: number | typeof schedules.organizationId,
  academicYear: number | typeof schedules.academicYear,
  now: Date,
) {
  return database
    .select({ id: periods.id })
    .from(periods)
    .where(
      and(
        eq(periods.organizationId, organizationId),
        eq(periods.year, academicYear),
        lte(periods.beginsAt, now),
        gte(periods.endsAt, now),
      ),
    );
}

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const later = (now: Date, delta: number) => new Date(now.getTime() + delta);

/** The row lock, recommendation writes and cursor update commit together. */
export async function runScheduledSupportPage(
  now = new Date(),
  env: NodeJS.ProcessEnv = process.env,
) {
  if (!scheduledSupportEnabled(env)) return "disabled";
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local statement_timeout = '5s'`);
    const [schedule] = await tx
      .select()
      .from(schedules)
      .where(
        and(
          eq(schedules.enabled, true),
          lte(schedules.nextRunAt, now),
          exists(
            activeSupportPeriod(
              tx,
              schedules.organizationId,
              schedules.academicYear,
              now,
            ),
          ),
        ),
      )
      .orderBy(
        asc(schedules.nextRunAt),
        asc(schedules.organizationId),
        asc(schedules.courseId),
        asc(schedules.academicYear),
      )
      .limit(1)
      .for("update", { of: schedules, skipLocked: true });
    if (!schedule) return "idle";
    const scope = supportScheduleScope(schedule);

    try {
      return await tx.transaction(async (page) => {
        const clearance = await schoolDataClearance(
          page,
          schedule.organizationId,
          now,
          true,
        );
        if (!clearance.allowed) {
          await page
            .update(schedules)
            .set({ learnerCursor: "", nextRunAt: later(now, hour) })
            .where(scope);
          return "deferred";
        }
        const result = await scanSupportPage(
          page,
          schedule,
          schedule.learnerCursor,
        );
        const completed = result.nextCursor == null;
        await page
          .update(schedules)
          .set({
            learnerCursor: result.nextCursor ?? "",
            nextRunAt: later(now, completed ? day : minute),
            lastCompletedAt: completed ? now : schedule.lastCompletedAt,
            lastFailureAt: null,
          })
          .where(scope);
        return "scanned";
      });
    } catch (error) {
      // Roll back the page, retain its cursor and allow other classes to proceed.
      await tx
        .update(schedules)
        .set({ lastFailureAt: now, nextRunAt: later(now, 5 * minute) })
        .where(scope);
      logger.warn(
        { errorType: error instanceof Error ? error.name : "unknown" },
        "scheduled support scan page failed",
      );
      return "failed";
    }
  });
}

let timer: NodeJS.Timeout | undefined;
let running = false;

export function startScheduledSupportScans(
  env: NodeJS.ProcessEnv = process.env,
) {
  if (timer || !scheduledSupportEnabled(env)) return;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      // Each tick checks at most eight classes or pages of 50 learners.
      for (let page = 0; page < 8; page++) {
        const status = await runScheduledSupportPage(new Date(), env);
        if (status === "idle" || status === "disabled") break;
      }
    } catch (error) {
      logger.warn(
        { errorType: error instanceof Error ? error.name : "unknown" },
        "scheduled support scan batch failed",
      );
    } finally {
      running = false;
    }
  }, minute);
  timer.unref();
}

export function stopScheduledSupportScans() {
  if (timer) clearInterval(timer);
  timer = undefined;
}
