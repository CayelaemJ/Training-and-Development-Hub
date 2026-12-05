import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";

export async function verifyFamilySupportUpdates(
  engine: PGlite,
  call: (
    account: string,
    path: string,
    opts?: { method?: string; body?: unknown },
  ) => Promise<{ status: number; data: any }>,
  check: (name: string, test: () => Promise<void>) => Promise<void>,
) {
  const migration = await readFile(
    "lib/db/migrations/20261205_family_support_updates.sql",
    "utf8",
  );
  await engine.exec(migration);
  await engine.exec(migration);
  await engine.exec(`
    INSERT INTO institution_setup(organization_id,country_code,institution_type,province,district,curriculum,academic_year,status,updated_by)
      VALUES(1,'ZA','school','Synthetic','Synthetic','CAPS',2026,'submitted','owner-1');
    INSERT INTO institution_data_clearances(organization_id,country_code,state,evidence_reference,transfer_state,
      transfer_assessment_reference,authorised_by,approved_at,expires_at)
      VALUES(1,'ZA','approved','synthetic-review','no_transfer','synthetic-transfer','owner-1',now()-interval '1 day',now()+interval '1 day');
  `);
  const [{ id: ticketId }] = (
    await engine.query<{ id: number }>(`
    INSERT INTO learner_support_tickets(organization_id,course_id,learner_id,concept,question,attempted,status,assigned_to,request_key)
      VALUES(1,1,'learner-1','Synthetic staff-only concept','Synthetic learner question','Synthetic private history','in_progress','teacher-1','educator-support:fixture') RETURNING id;
  `)
  ).rows;
  await engine.query(
    `
    INSERT INTO support_recommendations(organization_id,course_id,learner_id,academic_year,category,fingerprint,evidence,
      ticket_id,reviewer_id,review_reason,status,reviewed_at)
      VALUES(1,1,'learner-1',2026,'test','family-fixture','{}',$1,'teacher-1','Synthetic private decision','accepted',now());
  `,
    [ticketId],
  );
  const route = `/organizations/1/support/${ticketId}/family-update`;
  const progress = "/guardian/progress/learner-1?organizationId=1&year=2026";
  const body = {
    action: "publish",
    requestKey: randomUUID(),
    message: "Try two examples with equal parts at home this week.",
  };
  const send = (actor: string, update: unknown = body) =>
    call(actor, route, { body: update });
  process.env.ENABLE_LEARNER_SUCCESS_LOOP = "true";
  process.env.CABO_COUNTRY_PILOT_ENFORCEMENT = "true";
  try {
    await check(
      "family updates default off and require current school and support-plan authority",
      async () => {
        const children = await call("g-ok", "/guardian/verified-children");
        assert.equal(children.status, 200);
        assert.equal(
          children.data.some(
            (child: { learnerId: string }) => child.learnerId === "learner-1",
          ),
          true,
        );
        assert.equal((await call("g-ok", "/guardian/children")).status, 409);
        assert.deepEqual(
          (await call("g-other", "/guardian/verified-children")).data,
          [],
        );
        assert.equal((await send("teacher-1")).status, 404);
        assert.equal(
          (await call("g-ok", progress)).data.familyUpdates,
          undefined,
        );
        process.env.CABO_GUARDIAN_SUPPORT_NOTICES_ENABLED = "true";
        assert.deepEqual((await call("g-ok", progress)).data.familyUpdates, []);
        assert.equal((await send("", body)).status, 401);
        for (const actor of ["learner-1", "teacher-1b", "g-ok", "owner-2"])
          assert.equal((await send(actor)).status, 404);
        assert.equal(
          (await send("teacher-1", { ...body, message: "   short  " })).status,
          400,
        );
        assert.equal(
          (await send("teacher-1", { ...body, message: "Private\u0000string" }))
            .status,
          400,
        );
        const privateTicket = (
          await engine.query<{ id: number }>(
            "SELECT id FROM learner_support_tickets WHERE request_key='report-privacy-fixture'",
          )
        ).rows[0].id;
        assert.equal(
          (
            await call(
              "owner-1",
              `/organizations/1/support/${privateTicket}/family-update`,
              { body },
            )
          ).status,
          404,
        );
      },
    );

    await check(
      "only the approved message reaches guardians verified at publication",
      async () => {
        const repeated = await Promise.all([
          send("teacher-1"),
          send("teacher-1"),
        ]);
        assert.deepEqual(
          repeated.map((result) => result.status),
          [204, 204],
        );
        assert.equal(
          (
            await send("teacher-1", {
              ...body,
              message: "A different update that reused the key.",
            })
          ).status,
          409,
        );
        const [{ n }] = (
          await engine.query<{ n: number }>(
            "SELECT count(*)::integer n FROM family_support_updates WHERE ticket_id=$1",
            [ticketId],
          )
        ).rows;
        assert.equal(n, 1);
        const shared = (await call("g-ok", progress)).data.familyUpdates;
        assert.equal(shared.length, 1);
        assert.equal(shared[0].message, body.message);
        assert.deepEqual(Object.keys(shared[0]).sort(), [
          "id",
          "message",
          "publishedAt",
        ]);
        assert.doesNotMatch(
          JSON.stringify(shared),
          /staff-only|Synthetic private|Synthetic learner question/,
        );
        assert.equal((await call("g-other", progress)).status, 403);
        assert.equal((await call("g-revoked", progress)).status, 403);
        await engine.exec(`UPDATE guardian_relationships SET status='verified' WHERE id=2;
        INSERT INTO guardian_verification_events(relationship_id,organization_id,reviewed_by,decision) VALUES(2,1,'owner-1','verified');`);
        assert.deepEqual(
          (await call("g-pending", progress)).data.familyUpdates,
          [],
        );
      },
    );

    await check(
      "verification changes and school withdrawal end access without deleting the update history",
      async () => {
        await engine.exec(`INSERT INTO guardian_verification_events(relationship_id,organization_id,reviewed_by,decision)
          VALUES(1,2,'owner-2','revoked'),(1,2,'owner-2','verified');`);
        assert.deepEqual((await call("g-ok", progress)).data.familyUpdates, []);
        await engine.exec(
          "INSERT INTO guardian_verification_events(relationship_id,organization_id,reviewed_by,decision) VALUES(1,1,'owner-1','revoked')",
        );
        assert.equal((await call("g-ok", progress)).status, 403);
        await engine.exec(
          "INSERT INTO guardian_verification_events(relationship_id,organization_id,reviewed_by,decision) VALUES(1,1,'owner-1','verified')",
        );
        assert.deepEqual((await call("g-ok", progress)).data.familyUpdates, []);
        const replacement = {
          ...body,
          requestKey: randomUUID(),
          message:
            "Ask your child to explain how they found equivalent fractions.",
        };
        assert.equal((await send("owner-1", replacement)).status, 204);
        assert.equal(
          (await call("g-ok", progress)).data.familyUpdates[0].message,
          replacement.message,
        );
        assert.equal(
          (await call("g-pending", progress)).data.familyUpdates[0].message,
          replacement.message,
        );
        assert.equal(
          (await send("owner-1", { action: "withdraw" })).status,
          204,
        );
        assert.equal(
          (await send("teacher-1")).status,
          204,
          "a lost-response retry must not republish an old update",
        );
        assert.deepEqual((await call("g-ok", progress)).data.familyUpdates, []);
        const history = (
          await engine.query<{ withdrawn_at: Date | null }>(
            "SELECT withdrawn_at FROM family_support_updates WHERE ticket_id=$1",
            [ticketId],
          )
        ).rows;
        assert.equal(history.length, 2);
        assert.ok(history.every((entry) => entry.withdrawn_at));
        await engine.exec(
          "UPDATE institution_data_clearances SET state='revoked' WHERE organization_id=1",
        );
        assert.deepEqual(
          (await call("g-ok", "/guardian/verified-children")).data,
          [],
        );
        assert.equal((await call("g-ok", progress)).status, 409);
        assert.equal(
          (await send("teacher-1", { ...body, requestKey: randomUUID() }))
            .status,
          409,
        );
      },
    );
  } finally {
    delete process.env.ENABLE_LEARNER_SUCCESS_LOOP;
    delete process.env.CABO_COUNTRY_PILOT_ENFORCEMENT;
    delete process.env.CABO_GUARDIAN_SUPPORT_NOTICES_ENABLED;
  }
}
