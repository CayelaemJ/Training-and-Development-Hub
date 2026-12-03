// Which data-protection rules apply. The regime of each school comes from its
// recorded country; the caller's device time zone is used only to suggest a
// country where none is recorded, and never relaxes protection.
import { Router, type IRouter, type Request } from "express";
import { and, desc, eq, exists, inArray, lt } from "drizzle-orm";
import { db, organizationMembersTable, organizationsTable, institutionSetupTable, privacyRequestsTable, usersTable } from "@workspace/db";
import { REGIMES, UNSET_REGIME, describeRegime, regimeFor, suggestCountry } from "../lib/jurisdictionPolicy";

import { getSession, getSessionId } from "../lib/auth";
import { isRecentVerifiedMfa } from "../lib/mfaAssurance";
import { priorPrivacyStatus, privacyId, privacyRequestInput, privacyReviewInput } from "../lib/privacyRequestsPolicy";

const router: IRouter = Router();

router.get("/privacy/regimes", (req, res) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in required" }); return; }
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.json({ regimes: [describeRegime(REGIMES.ZA), describeRegime(REGIMES.BW), describeRegime(UNSET_REGIME)] });
});

router.get("/privacy/regimes/me", async (req, res) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in required" }); return; }
  res.setHeader("Cache-Control", "private, no-store");
  const memberships = await db.select({ organizationId: organizationMembersTable.organizationId, role: organizationMembersTable.role })
    .from(organizationMembersTable).where(eq(organizationMembersTable.userId, req.user!.id)).limit(50);
  const ids = memberships.map(m => m.organizationId);
  const [orgs, setups] = ids.length ? await Promise.all([
    db.select({ id: organizationsTable.id, name: organizationsTable.name, ownerId: organizationsTable.ownerId }).from(organizationsTable).where(inArray(organizationsTable.id, ids)),
    db.select({ organizationId: institutionSetupTable.organizationId, countryCode: institutionSetupTable.countryCode }).from(institutionSetupTable).where(inArray(institutionSetupTable.organizationId, ids)),
  ]) : [[], []];
  const country = new Map(setups.map(s => [s.organizationId, s.countryCode]));
  const suggested = suggestCountry(req.get("x-cabo-timezone"));
  res.json({
    requestsEnabled: process.env.CABO_PRIVACY_REQUESTS_ENABLED === "true",
    suggestedCountry: suggested,
    suggestionNote: suggested ? "Suggested from this device's time zone. A school's recorded country always decides which rules apply." : null,
    schools: orgs.map(o => {
      const code = country.get(o.id) ?? null;
      return { organizationId: o.id, name: o.name, countryRecorded: code === "ZA" || code === "BW", managesRequests: o.ownerId === req.user!.id, regime: describeRegime(regimeFor(code)) };
    }),
  });
});

const requests = privacyRequestsTable;
const summary = {
  id: requests.id,
  kind: requests.kind,
  countryCode: requests.countryCode,
  status: requests.status,
  submittedAt: requests.submittedAt,
  reviewedAt: requests.reviewedAt,
  closedAt: requests.closedAt,
};

router.use("/privacy/requests", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Sign in required" }); return; }
  if (process.env.CABO_PRIVACY_REQUESTS_ENABLED !== "true") {
    res.status(503).json({ error: "Contact your school to make a privacy request." });
    return;
  }
  next();
});

function schoolOwnership(organizationId: number, userId: string) {
  return and(eq(organizationsTable.id, organizationId), eq(organizationsTable.ownerId, userId));
}

async function hasRecentMfa(req: Request) {
  const id = getSessionId(req);
  const session = id ? await getSession(id) : null;
  return session?.user.id === req.user?.id && isRecentVerifiedMfa(session?.trusted_mfa);
}

router.get("/privacy/requests/:schoolId", async (req, res) => {
  const schoolId = privacyId(req.params.schoolId);
  const before = req.query.before === undefined ? undefined : privacyId(req.query.before);
  if (!schoolId || before === null) { res.status(400).json({ error: "Invalid school or page." }); return; }

  const rows = await db.select(summary).from(requests).where(and(
    eq(requests.organizationId, schoolId),
    eq(requests.requesterId, req.user!.id),
    before === undefined ? undefined : lt(requests.id, before),
  )).orderBy(desc(requests.id)).limit(26);
  res.json({ requests: rows.slice(0, 25), next: rows.length > 25 ? rows[24].id : null });
});

router.post("/privacy/requests/:schoolId", async (req, res) => {
  const schoolId = privacyId(req.params.schoolId);
  const input = privacyRequestInput.safeParse(req.body);
  if (!schoolId || !input.success) { res.status(400).json({ error: "Choose a school and a request type." }); return; }

  const userId = req.user!.id;
  const result = await db.transaction(async tx => {
    // Lock the current membership while opening the request to order it with revocation.
    const [membership] = await tx.select({ country: institutionSetupTable.countryCode })
      .from(organizationMembersTable)
      .leftJoin(institutionSetupTable, eq(institutionSetupTable.organizationId, organizationMembersTable.organizationId))
      .where(and(eq(organizationMembersTable.organizationId, schoolId), eq(organizationMembersTable.userId, userId)))
      .for("share", { of: organizationMembersTable });
    if (!membership) return null;

    const [created] = await tx.insert(requests).values({
      organizationId: schoolId,
      requesterId: userId,
      kind: input.data.kind,
      countryCode: regimeFor(membership.country).code,
    }).onConflictDoNothing().returning(summary);
    if (created) return { request: created, created: true };

    const [open] = await tx.select(summary).from(requests).where(and(
      eq(requests.organizationId, schoolId), eq(requests.requesterId, userId),
      eq(requests.kind, input.data.kind), inArray(requests.status, ["submitted", "reviewing"]),
    )).limit(1);
    return { request: open, created: false };
  });
  if (result?.request) { res.status(result.created ? 201 : 200).json(result.request); return; }
  if (result) { res.status(409).json({ error: "Your previous request just changed. Please try again." }); return; }
  res.status(404).json({ error: "This school is unavailable to your account." });
});

router.get("/privacy/requests/:schoolId/review", async (req, res) => {
  const schoolId = privacyId(req.params.schoolId);
  const before = req.query.before === undefined ? undefined : privacyId(req.query.before);
  if (!schoolId || before === null) { res.status(400).json({ error: "Invalid school or page." }); return; }
  const owner = schoolOwnership(schoolId, req.user!.id);
  const [school] = await db.select({ id: organizationsTable.id }).from(organizationsTable).where(owner).limit(1);
  if (!school) { res.status(404).json({ error: "This review queue is unavailable." }); return; }
  if (!await hasRecentMfa(req)) { res.status(403).json({ error: "Sign in again with multifactor authentication to review requests." }); return; }

  const rows = await db.select({ ...summary, requesterId: requests.requesterId, firstName: usersTable.firstName, lastName: usersTable.lastName })
    .from(requests).innerJoin(usersTable, eq(usersTable.id, requests.requesterId))
    .where(and(eq(requests.organizationId, schoolId),
      exists(db.select({ id: organizationsTable.id }).from(organizationsTable).where(owner)),
      before === undefined ? undefined : lt(requests.id, before)))
    .orderBy(desc(requests.id)).limit(26);
  res.json({ requests: rows.slice(0, 25), next: rows.length > 25 ? rows[24].id : null });
});

router.post("/privacy/requests/:schoolId/review/:requestId", async (req, res) => {
  const schoolId = privacyId(req.params.schoolId);
  const requestId = privacyId(req.params.requestId);
  const input = privacyReviewInput.safeParse(req.body);
  if (!schoolId || !requestId || !input.success) { res.status(400).json({ error: "Invalid review action." }); return; }

  const actor = req.user!.id;
  const owner = schoolOwnership(schoolId, actor);
  const [school] = await db.select({ id: organizationsTable.id }).from(organizationsTable).where(owner).limit(1);
  if (!school) { res.status(404).json({ error: "This review queue is unavailable." }); return; }
  if (!await hasRecentMfa(req)) { res.status(403).json({ error: "Sign in again with multifactor authentication to review requests." }); return; }

  const { action } = input.data;
  const audit = action === "reviewing"
    ? { reviewedAt: new Date(), reviewedBy: actor }
    : { closedAt: new Date(), closedBy: actor };
  const [updated] = await db.update(requests).set({ status: action, ...audit }).where(and(
    eq(requests.id, requestId),
    eq(requests.organizationId, schoolId),
    eq(requests.status, priorPrivacyStatus(action)),
    exists(db.select({ id: organizationsTable.id }).from(organizationsTable).where(owner)),
  )).returning(summary);

  if (updated) { res.json(updated); return; }
  res.status(409).json({ error: "This request could not be changed. Refresh the queue and try again." });
});

export default router;
