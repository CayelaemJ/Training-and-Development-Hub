import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";

export async function verifyEarlySupport(
  call: (
    user: string,
    path: string,
    body?: unknown,
  ) => Promise<{ status: number; data: any }>,
  engine: PGlite,
) {
  const migration = await readFile(
    process.cwd() + "/lib/db/migrations/20261203_support_recommendations.sql",
    "utf8",
  );
  await engine.exec(migration);
  await engine.exec(migration);
  await engine.exec(`
    CREATE TABLE academic_periods(id integer PRIMARY KEY, organization_id integer, year integer);
    ALTER TABLE academic_assessments ADD COLUMN period_id integer;
    ALTER TABLE academic_assessments ADD COLUMN due_at timestamptz;
    ALTER TABLE academic_assessments ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
    INSERT INTO academic_periods VALUES (10,1,2026),(11,1,2025),(12,2,2026);
    INSERT INTO users(id,first_name,last_name) VALUES
      ('low-child','Synthetic','Learner'),('partial-child','Partial','Learner'),
      ('stale-child','Stale','Learner'),('unassigned-staff','Unassigned','Staff');
    INSERT INTO organization_members(organization_id,user_id,role) VALUES
      (1,'low-child','learner'),(1,'partial-child','learner'),
      (1,'stale-child','learner'),(1,'unassigned-staff','teacher');
    INSERT INTO academic_enrollments(course_id,user_id)
      VALUES (1,'low-child'),(1,'partial-child'),(1,'stale-child');
    INSERT INTO academic_assessments(id,organization_id,course_id,category,max_marks,title,period_id,due_at) VALUES
      (10,1,1,'test',100,'Number patterns A',10,now()-interval '4 days'),
      (11,1,1,'test',50,'Number patterns B',10,now()-interval '3 days'),
      (12,1,1,'test',100,'Number patterns C',10,now()-interval '2 days'),
      (13,1,1,'test',100,'Number patterns D',10,now()-interval '1 day'),
      (14,1,1,'test',100,'Draft result',10,now()-interval '12 hours'),
      (15,1,1,'assignment',100,'Different kind of work',10,now()-interval '12 hours'),
      (16,1,1,'test',100,'Prior school year',11,now()-interval '10 hours'),
      (17,2,1,'test',100,'Separate school',12,now()-interval '10 hours');
    INSERT INTO academic_grades(id,assessment_id,learner_id,marks,status,updated_at) VALUES
      (10,10,'child-a',81,'published',now()-interval '4 days'),
      (11,11,'child-a',38,'published',now()-interval '3 days'),
      (12,12,'child-a',52,'published',now()-interval '2 days'),
      (13,13,'child-a',40,'published',now()-interval '1 day'),
      (14,14,'child-a',0,'draft',now()),
      (15,15,'child-a',0,'published',now()),
      (16,16,'child-a',0,'published',now()),
      (17,17,'child-a',0,'published',now()),
      (21,10,'low-child',52,'published',now()),
      (22,11,'low-child',26,'published',now()),
      (23,12,'low-child',52,'published',now()),
      (30,10,'partial-child',0,'published',now()),
      (31,11,'partial-child',0,'published',now()),
      (32,12,'partial-child',0,'draft',now()),
      (40,10,'stale-child',0,'published',now()),
      (41,11,'stale-child',0,'published',now()),
      (42,12,'stale-child',0,'published',now());
  `);
  const route = "/organizations/1/support/recommendations";
  const selection = { courseId: 1, academicYear: 2026 };
  const query = "?courseId=1&academicYear=2026";
  assert.equal((await call("", route + query)).status, 401);
  assert.equal((await call("child-a", route + query)).status, 403);
  assert.equal(
    (await call("unassigned-staff", route + "/scan", selection)).status,
    403,
  );
  assert.equal(
    (await call("teacher-b", route + "/scan", selection)).status,
    403,
  );
  assert.equal(
    (await call("head-a", route + "/scan", { ...selection, courseId: 2 }))
      .status,
    403,
  );
  assert.equal(
    (
      await call("teacher-a", route + "/scan", {
        ...selection,
        academicYear: 1949,
      })
    ).status,
    400,
  );

  const scan = await call("teacher-a", route + "/scan", selection);
  assert.equal(scan.status, 200, JSON.stringify(scan));
  assert.deepEqual(scan.data, {
    learnersChecked: 4,
    added: 3,
    nextCursor: null,
  });
  assert.equal(
    (await call("teacher-a", route + "/scan", selection)).data.added,
    0,
  );
  const queue = await call("teacher-a", route + query);
  assert.equal(queue.status, 200);
  assert.equal(queue.data.items.length, 3);
  const trend = queue.data.items.find((item: any) =>
    item.evidence.reasons.includes("declining_results"),
  );
  assert.deepEqual(trend.evidence.reasons, ["declining_results"]);
  assert.equal(trend.evidence.declinePoints, 32.5);
  assert.deepEqual(
    trend.evidence.results.map((item: any) => item.gradeId),
    [13, 12, 11, 10],
  );
  assert.equal(trend.evidence.results[2].percentage, 76);
  const low = queue.data.items.find(
    (item: any) => item.learnerFirstName === "Synthetic",
  );
  assert.deepEqual(low.evidence.reasons, ["repeated_low_results"]);
  assert.equal(low.evidence.rules.lowMarkPercent, 55);
  const stale = queue.data.items.find(
    (item: any) => item.learnerFirstName === "Stale",
  );

  const review = {
    decision: "accepted",
    reason: "Reviewed the common topic and checked comparability.",
    topic: "Number patterns",
    practice: "Complete three starter questions on number sequences.",
    reviewAt: new Date(Date.now() + 86400000).toISOString(),
  };
  const reviewPath = (id: number) => route + "/" + id + "/review";
  assert.equal(
    (await call("teacher-b", reviewPath(trend.id), review)).status,
    404,
  );
  assert.equal(
    (await call("child-a", reviewPath(trend.id), review)).status,
    404,
  );
  assert.equal(
    (await call("teacher-a", reviewPath(trend.id), { ...review, practice: "" }))
      .status,
    400,
  );
  await engine.exec("UPDATE academic_grades SET marks=80 WHERE id=42");
  assert.equal(
    (await call("teacher-a", reviewPath(stale.id), review)).status,
    409,
  );

  const concurrently = await Promise.all([
    call("teacher-a", reviewPath(trend.id), review),
    call("teacher-a", reviewPath(trend.id), review),
  ]);
  assert.deepEqual(concurrently.map(({ status }) => status).sort(), [200, 409]);
  const ticketId = concurrently.find(({ status }) => status === 200)?.data
    .ticketId;
  const ticket = (await call("child-a", "/organizations/1/support/" + ticketId))
    .data;
  assert.equal(ticket.ticket.concept, review.topic);
  assert.equal(ticket.origin, "educator_plan");
  assert.equal(ticket.ticket.assignedTo, "teacher-a");
  assert.equal(ticket.ticket.baselineGradeId, 13);
  assert.equal(ticket.ticket.reviewAt, review.reviewAt);
  assert.equal(
    ticket.history.find(({ kind }: any) => kind === "practice").body,
    review.practice,
  );
  assert.ok(!JSON.stringify(ticket).includes(review.reason));
  assert.equal(
    (await call("teacher-a", route + query + "&status=accepted")).data.items[0]
      .ticketId,
    ticketId,
  );
  const dismissal = await call("teacher-a", reviewPath(low.id), {
    decision: "dismissed",
    reason: "Learner already receives practice for this objective.",
  });
  assert.equal(dismissal.status, 200);
  assert.equal(dismissal.data.ticketId, null);
  assert.equal(
    (await call("teacher-a", route + query + "&status=dismissed")).data.items[0]
      .id,
    low.id,
  );
  const pending = await call("teacher-a", route + query);
  assert.deepEqual(
    pending.data.items.map(({ id }: any) => id),
    [stale.id],
  );
  await engine.exec("DELETE FROM academic_enrollments WHERE course_id=1 AND user_id='stale-child'");
  assert.deepEqual((await call("teacher-a", route + query)).data.items, []);
  assert.equal((await call("teacher-a", reviewPath(stale.id), review)).status, 409);
  console.log(
    "PASS: early-support migration replay, staff and school scope, published comparable evidence, configurable rules, duplicate scans, stale evidence, concurrent educator review, learner-visible practice, and private dismissal history.",
  );
}
