import { Router, type IRouter } from "express";
import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { z } from "zod/v4";
import {
  academicPeriodsTable as periods,
  db,
  organizationMembersTable as members,
  supportScanSchedulesTable as schedules,
} from "@workspace/db";
import {
  activeSupportPeriod,
  scheduledSupportEnabled,
  supportScheduleScope,
} from "../lib/scheduledSupportScans";
import { schoolDataClearance } from "../lib/schoolDataClearance";

const positive = z.coerce.number().int().min(1).max(2147483647);
const selection = z.strictObject({
  courseId: positive,
  academicYear: z.coerce.number().int().min(2000).max(2200),
});
const change = z.strictObject({
  courseId: z.number().int().min(1).max(2147483647),
  academicYear: z.number().int().min(2000).max(2200),
  enabled: z.boolean(),
});

function manager(
  database: Pick<typeof db, "select">,
  org: number,
  actor: string,
) {
  return database
    .select({ id: members.userId })
    .from(members)
    .where(
      and(
        eq(members.organizationId, org),
        eq(members.userId, actor),
        inArray(members.role, ["owner", "admin"]),
      ),
    )
    .limit(1);
}

export function supportScanScheduleRouter(
  authorized: (org: number, course: number, user: string) => Promise<boolean>,
): IRouter {
  const router: IRouter = Router({ mergeParams: true });

  router.get<{ orgId: string }>("/", async (req, res) => {
    const org = positive.safeParse(req.params.orgId);
    const selected = selection.safeParse(req.query);
    if (!org.success || !selected.success) {
      res.sendStatus(400);
      return;
    }
    const scope = { ...selected.data, organizationId: org.data };
    const actor = req.user!.id;
    if (!(await authorized(org.data, scope.courseId, actor))) {
      res.sendStatus(403);
      return;
    }
    if (!scheduledSupportEnabled()) {
      res.json({ available: false });
      return;
    }

    const [[schedule], [administrativeRole]] = await Promise.all([
      db
        .select({
          enabled: schedules.enabled,
          lastCompletedAt: schedules.lastCompletedAt,
          lastFailureAt: schedules.lastFailureAt,
        })
        .from(schedules)
        .where(supportScheduleScope(scope))
        .limit(1),
      manager(db, org.data, actor),
    ]);
    const now = new Date();
    const [clearance, [activePeriod]] = schedule?.enabled
      ? await Promise.all([
          schoolDataClearance(db, org.data, now),
          activeSupportPeriod(db, org.data, scope.academicYear, now).limit(1),
        ])
      : [null, []];
    res.json({
      available: true,
      canManage: Boolean(administrativeRole),
      enabled: schedule?.enabled ?? false,
      clearanceReady: clearance?.allowed ?? false,
      calendarActive: Boolean(activePeriod),
      lastCompletedAt: schedule?.lastCompletedAt ?? null,
      retrying: Boolean(schedule?.lastFailureAt),
    });
  });

  router.post<{ orgId: string }>("/", async (req, res) => {
    const org = positive.safeParse(req.params.orgId);
    const input = change.safeParse(req.body);
    if (!org.success || !input.success) {
      res.sendStatus(400);
      return;
    }
    if (!scheduledSupportEnabled()) {
      res.sendStatus(404);
      return;
    }
    const { enabled, courseId, academicYear } = input.data;
    const actor = req.user!.id;
    if (!(await authorized(org.data, courseId, actor))) {
      res.sendStatus(403);
      return;
    }
    const scope = { organizationId: org.data, courseId, academicYear };
    const now = new Date();
    const outcome = await db.transaction(async (tx) => {
      if (!(await manager(tx, org.data, actor).for("share")).length)
        return { status: 403 };
      if (enabled) {
        if (!(await schoolDataClearance(tx, org.data, now, true)).allowed) {
          return {
            status: 409,
            error:
              "Your school needs current data processing clearance before enabling daily checks.",
          };
        }
        const [period] = await tx
          .select({ id: periods.id })
          .from(periods)
          .where(
            and(
              eq(periods.organizationId, org.data),
              eq(periods.year, academicYear),
              gte(periods.endsAt, now),
              lte(periods.beginsAt, periods.endsAt),
            ),
          )
          .limit(1);
        if (!period)
          return {
            status: 409,
            error:
              "Add an active or upcoming academic period with start and end dates for this school year.",
          };
        await tx
          .insert(schedules)
          .values({
            ...scope,
            enabled,
            updatedBy: actor,
            updatedAt: now,
            nextRunAt: now,
          })
          .onConflictDoUpdate({
            target: [
              schedules.organizationId,
              schedules.courseId,
              schedules.academicYear,
            ],
            set: {
              enabled,
              learnerCursor: "",
              nextRunAt: now,
              lastFailureAt: null,
              updatedBy: actor,
              updatedAt: now,
            },
            setWhere: ne(schedules.enabled, true),
          });
      } else {
        await tx
          .update(schedules)
          .set({
            enabled,
            learnerCursor: "",
            lastFailureAt: null,
            updatedBy: actor,
            updatedAt: now,
          })
          .where(and(supportScheduleScope(scope), eq(schedules.enabled, true)));
      }
      return { status: 204 };
    });
    if (outcome.error) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.sendStatus(outcome.status);
  });

  return router;
}
