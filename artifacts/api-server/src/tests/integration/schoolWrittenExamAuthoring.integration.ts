import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";

export async function verifySchoolWrittenExamAuthoring(
  call: (actor: string, path: string, opts?: { body?: unknown }) => Promise<{ status: number; data: any }>,
  engine: PGlite,
  check: (name: string, test: () => Promise<void>) => Promise<void>,
) {
  const library = "/organizations/1/written-exam-library";
  const otherLibrary = "/organizations/2/written-exam-library";
  const draft = {
    requestKey: randomUUID(), title: "Describe equivalent fractions", difficulty: "intermediate",
    questions: [{ prompt: "How can you create an equivalent fraction?", type: "short_answer", maxMarks: 10,
      rubric: "Award marks for scaling both numbers by the same factor.", referenceAnswer: "Multiply top and bottom by two." }],
  };
  let examId = 0;

  await check("the school exam library is unavailable until that school's clearance is restored", async () => {
    assert.equal((await call("owner-a", library, { body: draft })).status, 409);
    await engine.exec(`
      UPDATE institution_data_clearances SET state='approved' WHERE organization_id=1;
      INSERT INTO institution_data_clearances(organization_id,country_code,state,evidence_reference,transfer_state,
         transfer_assessment_reference,authorised_by,approved_at,expires_at)
        VALUES(2,'BW','approved','synthetic-evidence-b','no_transfer','synthetic-transfer-b','owner-b',
               now()-interval '1 day',now()+interval '1 day');
      INSERT INTO learner_group_members VALUES (1,'learner-a');
      SELECT setval('written_exams_id_seq', 101);
      SELECT setval('exam_assignments_id_seq', 101);
    `);
  });

  await check("only the school's managers may author exams, with strict validated inputs", async () => {
    assert.equal((await call("", library, { body: draft })).status, 401);
    for (const actor of ["teacher-a", "learner-a", "owner-b"]) {
      assert.equal((await call(actor, library, { body: draft })).status, 403);
    }
    for (const body of [{ ...draft, questions: [] }, { ...draft, organizationId: 2 },
      { ...draft, questions: [{ ...draft.questions[0], maxMarks: 26 }] }]) {
      assert.equal((await call("owner-a", library, { body })).status, 400);
    }
    assert.equal((await call("owner-a", library + "?before=banana")).status, 400);
  });

  await check("school exam creation is retry-safe and keeps the marking guide private", async () => {
    const [one, two] = await Promise.all([
      call("owner-a", library, { body: draft }),
      call("owner-a", library, { body: draft }),
    ]);
    assert.deepEqual([one.status, two.status].sort(), [200, 201]);
    assert.deepEqual(one.data, two.data);
    assert.deepEqual(Object.keys(one.data).sort(), ["id", "schoolId", "title"]);
    assert.equal(one.data.schoolId, 1);
    examId = one.data.id;
    assert.equal((await call("owner-a", library, { body: { ...draft, title: "Changed title" } })).status, 409);
    assert.ok((await call("admin-a", library)).data.items.some((item: any) => item.id === examId));
    assert.ok((await call("owner-b", otherLibrary)).data.items.every((item: any) => item.id !== examId));
    const owned = (await engine.query("SELECT material_id,model_id FROM written_exams WHERE id=$1", [examId])).rows;
    assert.deepEqual(owned, [{ material_id: null, model_id: "educator_authored" }]);
  });

  await check("a school exam can be assigned only to its own school and flows through human marking", async () => {
    const assignment = { groupId: 1, examId };
    assert.equal((await call("owner-b", "/organizations/2/assignments", { body: { groupId: 2, examId } })).status, 400);
    assert.equal((await call("admin-a", "/organizations/1/assignments", { body: { groupId: 2, examId } })).status, 400);
    const [first, retry] = await Promise.all([
      call("admin-a", "/organizations/1/assignments", { body: assignment }),
      call("owner-a", "/organizations/1/assignments", { body: assignment }),
    ]);
    assert.deepEqual([first.status, retry.status].sort(), [200, 201]);
    assert.equal(first.data.id, retry.data.id);
    const path = "/organizations/1/written-work/" + first.data.id;
    assert.equal((await call("learner-b", path)).status, 404);
    const learner = await call("learner-a", path);
    assert.equal(learner.status, 200);
    assert.deepEqual(learner.data.questions, [{ prompt: draft.questions[0].prompt, maxMarks: 10 }]);
    assert.ok(!(await call("learner-a", "/my-assignments")).data.some((item: any) => item.id === first.data.id));
    assert.equal((await call("learner-a", path, { body: { answers: ["Answer\u0000"] } })).status, 400);
    assert.equal((await call("learner-a", path, { body: { answers: ["Scale both by the same amount."] } })).status, 201);
    const queue = "/organizations/1/written-submissions";
    const awaiting = (await call("marking-assessor", queue)).data.items.find((entry: any) => entry.title === draft.title);
    assert.ok(awaiting);
    const marking = await call("marking-assessor", queue + "/" + awaiting.id);
    assert.equal(marking.data.questions[0].rubric, draft.questions[0].rubric);
    assert.equal((await call("marking-assessor", queue + "/" + awaiting.id + "/review", {
      body: { marks: [{ awardedMarks: 8, feedback: "Feedback\u0000" }] },
    })).status, 400);
    const review = await call("marking-assessor", queue + "/" + awaiting.id + "/review", {
      body: { marks: [{ awardedMarks: 8, feedback: "Correct method. Include a numerical example." }] },
    });
    assert.equal(review.status, 200);
    assert.equal((await call("learner-a", path)).data.receipt.result.awardedMarks, 8);
  });
}
