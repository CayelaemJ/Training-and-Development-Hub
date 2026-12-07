import { and, eq, isNull } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import {
  db,
  familySupportRecipientsTable as recipients,
  familySupportUpdatesTable as updates,
} from "@workspace/db";
import {
  familyPlan,
  familyUpdatesEnabled,
  verifiedFamilyRecipients,
} from "../lib/familySupportUpdates";
import { schoolDataClearance } from "../lib/schoolDataClearance";

const router: IRouter = Router({ mergeParams: true });
const id = z.coerce.number().int().min(1).max(2147483647);
const path = z.object({ orgId: id, ticketId: id });
const publish = z.strictObject({
  action: z.literal("publish"),
  requestKey: z.uuid(),
  message: z
    .string()
    .trim()
    .min(10)
    .max(500)
    .refine((value) => !value.includes("\u0000")),
});
const action = z.discriminatedUnion("action", [
  publish,
  z.strictObject({ action: z.literal("withdraw") }),
]);

router.get("/", async (req, res) => {
  if (!familyUpdatesEnabled()) {
    res.sendStatus(404);
    return;
  }
  const scope = path.safeParse(req.params);
  if (!scope.success) {
    res.sendStatus(400);
    return;
  }
  const { orgId, ticketId } = scope.data;
  if (!(await familyPlan(db, orgId, ticketId, req.user!.id))) {
    res.sendStatus(404);
    return;
  }
  const [current] = await db
    .select({ message: updates.message, publishedAt: updates.publishedAt })
    .from(updates)
    .where(
      and(
        eq(updates.organizationId, orgId),
        eq(updates.ticketId, ticketId),
        isNull(updates.withdrawnAt),
      ),
    )
    .limit(1);
  res.json({ current: current ?? null });
});

router.post("/", async (req, res) => {
  if (!familyUpdatesEnabled()) {
    res.sendStatus(404);
    return;
  }
  const scope = path.safeParse(req.params);
  const input = action.safeParse(req.body);
  if (!scope.success || !input.success) {
    res
      .status(400)
      .json({ error: "Enter a family update between 10 and 500 characters." });
    return;
  }
  const { orgId, ticketId } = scope.data;
  const command = input.data;
  const actor = req.user!.id;
  const outcome = await db.transaction(async (tx) => {
    const plan = await familyPlan(tx, orgId, ticketId, actor, true);
    if (!plan) return { status: 404 };
    const now = new Date();
    const active = and(
      eq(updates.organizationId, orgId),
      eq(updates.ticketId, ticketId),
      isNull(updates.withdrawnAt),
    );
    if (command.action === "withdraw") {
      await tx
        .update(updates)
        .set({ withdrawnAt: now, withdrawnBy: actor })
        .where(active);
      return { status: 204 };
    }
    if (!(await schoolDataClearance(tx, orgId, now, true)).allowed) {
      return {
        status: 409,
        error:
          "Your school needs current data processing clearance before sharing an update.",
      };
    }
    const [previous] = await tx
      .select({ message: updates.message, publishedBy: updates.publishedBy })
      .from(updates)
      .where(
        and(
          eq(updates.ticketId, ticketId),
          eq(updates.requestKey, command.requestKey),
        ),
      )
      .limit(1);
    if (previous) {
      return previous.message === command.message &&
        previous.publishedBy === actor
        ? { status: 204 }
        : {
            status: 409,
            error:
              "This save request has already been used for another update.",
          };
    }
    const targets = await verifiedFamilyRecipients(tx, plan);
    if (!targets.length)
      return {
        status: 409,
        error:
          "Your school has no currently verified guardians for this learner in this academic year.",
      };
    await tx
      .update(updates)
      .set({ withdrawnAt: now, withdrawnBy: actor })
      .where(active);
    const [{ id: updateId }] = await tx
      .insert(updates)
      .values({
        organizationId: orgId,
        ticketId,
        academicYear: plan.academicYear,
        message: command.message,
        requestKey: command.requestKey,
        publishedBy: actor,
        publishedAt: now,
      })
      .returning({ id: updates.id });
    await tx
      .insert(recipients)
      .values(targets.map((target) => ({ ...target, updateId })));
    return { status: 204 };
  });
  if (outcome.error) {
    res.status(outcome.status).json({ error: outcome.error });
    return;
  }
  res.sendStatus(outcome.status);
});

export default router;
