import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";

export async function verifyEducatorWrittenWork(
  call: (
    user: string,
    path: string,
    opts?: { body?: unknown },
  ) => Promise<{ status: number; data: any }>,
  engine: PGlite,
  check: (name: string, fn: () => Promise<void>) => Promise<void>,
) {
  await engine.exec(`
    INSERT INTO institution_setup VALUES (1,'ZA','submitted'),(2,'BW','submitted');
    INSERT INTO institution_data_clearances(organization_id,country_code,state,evidence_reference,transfer_state,
      transfer_assessment_reference,authorised_by,approved_at,expires_at) VALUES
      (1,'ZA','approved','synthetic-evidence-a','no_transfer','synthetic-transfer-a','owner-a',now()-interval '1 day',now()+interval '1 day');
    INSERT INTO users(id,first_name,last_name) VALUES
      ('marking-assessor','Synthetic','Assessor'),('another-learner','Another','Learner');
    INSERT INTO organization_members(organization_id,user_id,role) VALUES
      (1,'marking-assessor','assessor'),(1,'another-learner','learner');
    INSERT INTO learner_group_members VALUES (1,'another-learner');
    INSERT INTO written_exams(id,user_id,material_id,title,difficulty,questions,model_id) VALUES
      (100,'owner-a',1,'Written fractions','medium','[{"prompt":"Explain the method","maxMarks":10,"rubric":"Synthetic assessor rubric","referenceAnswer":"Synthetic reference answer"}]','synthetic'),
      (101,'owner-a',1,'Late assessment','medium','[{"prompt":"Explain the method","maxMarks":10}]','synthetic');
    INSERT INTO exam_assignments(id,organization_id,group_id,exam_id,created_by,due_at) VALUES
      (100,1,1,100,'owner-a',now()+interval '1 day'),
      (101,1,1,101,'owner-a',now()-interval '1 day');
  `);
  const list = "/organizations/1/written-work";
  const work = list + "/100";
  const queue = "/organizations/1/written-submissions";
  const chosen = { answers: ["First find a common denominator."] };
  let submissionId = 0;
  const review = {
    marks: [
      { awardedMarks: 7.5, feedback: "Show how you found the denominator." },
    ],
  };

  await check(
    "educator written work reaches the selected school's clearance gate",
    async () => {
      assert.equal((await call("", work)).status, 401);
      assert.equal(
        (await call("learner-b", "/organizations/2/written-work")).status,
        409,
      );
      assert.equal((await call("learner-b", work)).status, 404);
      assert.equal((await call("teacher-a", work)).status, 404);
    },
  );
  await check(
    "assigned questions omit private rubrics and existing numeric submissions remain available",
    async () => {
      assert.deepEqual(
        (await call("learner-a", list)).data.items.map((item: any) => item.id),
        [1, 100, 101],
      );
      assert.equal(
        (await call("learner-a", list + "/1")).data.previouslySubmitted,
        true,
      );
      const result = await call("learner-a", work);
      assert.equal(result.status, 200);
      assert.deepEqual(result.data.questions, [
        { prompt: "Explain the method", maxMarks: 10 },
      ]);
      assert.equal(result.data.receipt, null);
    },
  );
  await check(
    "submission rejects missing, malformed, late and already graded answers",
    async () => {
      for (const answers of [
        [],
        [" "],
        ["x".repeat(6001)],
        ["one", "too many"],
      ])
        assert.equal(
          (await call("learner-a", work, { body: { answers } })).status,
          400,
        );
      assert.equal(
        (await call("learner-a", list + "/101", { body: chosen })).status,
        409,
      );
      assert.equal(
        (
          await call("learner-a", list + "/1", {
            body: { answers: ["one", "two"] },
          })
        ).status,
        409,
      );
    },
  );
  await check(
    "concurrent retries persist one pending record and never produce a provisional numeric mark",
    async () => {
      const outcomes = await Promise.all([
        call("learner-a", work, { body: chosen }),
        call("learner-a", work, { body: chosen }),
      ]);
      assert.deepEqual(outcomes.map(({ status }) => status).sort(), [200, 201]);
      assert.deepEqual(outcomes[0].data, outcomes[1].data);
      assert.equal(outcomes[0].data.result, null);
      assert.equal(outcomes[0].data.reviewedAt, null);
      assert.equal(
        (
          await call("learner-a", work, {
            body: { answers: ["Changed answer"] },
          })
        ).status,
        409,
      );
      assert.equal((await call("another-learner", work)).data.receipt, null);
      assert.equal(
        (await call("learner-a", "/my-assignment-results")).data.length,
        1,
      );
    },
  );
  await check(
    "only an authorised assessor or manager can read a current same-school pending submission",
    async () => {
      assert.equal((await call("teacher-a", queue)).status, 403);
      assert.equal((await call("learner-a", queue)).status, 403);
      assert.equal((await call("owner-b", queue)).status, 403);
      const items = (await call("marking-assessor", queue)).data.items;
      assert.equal(items.length, 1);
      submissionId = items[0].id;
      assert.equal(items[0].firstName, "Lia");
      assert.ok(!("answers" in items[0]));
      const detail = (
        await call("marking-assessor", queue + "/" + submissionId)
      ).data;
      assert.deepEqual(detail.answers, chosen.answers);
      assert.equal(detail.questions[0].rubric, "Synthetic assessor rubric");
    },
  );
  await check(
    "marking rejects invalid points and concurrent reviews publish one attributable result",
    async () => {
      const path = queue + "/" + submissionId + "/review";
      for (const awardedMarks of [-1, 11, 1.234])
        assert.equal(
          (
            await call("marking-assessor", path, {
              body: {
                marks: [{ awardedMarks, feedback: "Check the method." }],
              },
            })
          ).status,
          400,
        );
      assert.equal(
        (await call("teacher-a", path, { body: review })).status,
        403,
      );
      const updates = await Promise.all([
        call("marking-assessor", path, { body: review }),
        call("marking-assessor", path, { body: review }),
      ]);
      assert.deepEqual(updates.map(({ status }) => status).sort(), [200, 409]);
      const saved = (await call("learner-a", work)).data.receipt;
      assert.equal(saved.result.percentage, 75);
      assert.equal(saved.result.marks[0].feedback, review.marks[0].feedback);
      assert.ok(!("reviewedBy" in saved));
      assert.deepEqual((await call("marking-assessor", queue)).data.items, []);
      const audit = (
        await engine.query(
          "SELECT reviewed_by FROM educator_written_submissions WHERE id=$1",
          [submissionId],
        )
      ).rows;
      assert.deepEqual(audit, [{ reviewed_by: "marking-assessor" }]);
    },
  );
  await check(
    "group and clearance revocation deny previously accessible written records",
    async () => {
      await engine.exec(
        "DELETE FROM learner_group_members WHERE group_id=1 AND user_id='learner-a'",
      );
      assert.equal((await call("learner-a", work)).status, 404);
      assert.equal(
        (await call("marking-assessor", queue + "/" + submissionId)).status,
        404,
      );
      await engine.exec(
        "UPDATE institution_data_clearances SET state='revoked' WHERE organization_id=1",
      );
      assert.equal((await call("marking-assessor", queue)).status, 409);
    },
  );
}
