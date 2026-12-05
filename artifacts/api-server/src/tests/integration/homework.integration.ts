import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";

export async function verifyHomework(
  call: (user: string, path: string) => Promise<{ status: number; data: any }>,
  engine: PGlite,
) {
  await engine.exec(`
    ALTER TABLE academic_assessments ADD COLUMN instructions text;
    ALTER TABLE academic_periods ADD COLUMN name varchar;
    UPDATE academic_periods SET name='Term 4' WHERE id=10;
    INSERT INTO academic_assessments (id, organization_id, course_id, category, title, period_id, instructions, due_at)
      SELECT i, 1, 1, CASE WHEN i % 2 = 0 THEN 'assignment' ELSE 'project' END,
        'Homework ' || i, 10, 'Explain your answer', TIMESTAMPTZ '2026-12-11 12:00:00+00'
      FROM generate_series(101,119) AS i;
    INSERT INTO academic_assessments (id, organization_id, course_id, category, title, period_id)
      VALUES
        (151, 1, 1, 'test', 'Exclude tests', 10),
        (152, 1, 2, 'assignment', 'Exclude another school course', 10),
        (153, 1, 1, 'assignment', 'Exclude another school period', 12),
        (154, 2, 1, 'assignment', 'Exclude another school record', 10);
  `);
  const endpoint = "/organizations/1/academic/my-homework";
  assert.equal((await call("", endpoint)).status, 401);
  assert.equal((await call("teacher-a", endpoint)).status, 403);
  assert.equal((await call("child-b", endpoint)).status, 403);
  assert.equal((await call("child-a", endpoint + "?before=0")).status, 400);
  const first = await call("child-a", endpoint);
  assert.equal(first.status, 200);
  assert.equal(first.data.items.length, 15);
  assert.equal(first.data.nextBefore, 105);
  assert.deepEqual(first.data.items[0], {
    id: 119,
    title: "Homework 119",
    category: "project",
    instructions: "Explain your answer",
    dueAt: "2026-12-11T12:00:00.000Z",
    subject: "Mathematics",
    term: "Term 4",
    year: 2026,
  });
  const second = await call("child-a", endpoint + "?before=105");
  assert.deepEqual(second.data.items.map((item: { id: number }) => item.id), [104, 103, 102, 101, 15]);
  assert.equal(second.data.nextBefore, null);
  await engine.exec("DELETE FROM academic_enrollments WHERE course_id=1 AND user_id='child-a'");
  assert.deepEqual((await call("child-a", endpoint)).data, { items: [], nextBefore: null });
  console.log("PASS: homework denies anonymous, staff, and cross-school access, enforces current enrolment, filters unrelated records, and pages stable scoped assignment results.");
}
