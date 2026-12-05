import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import { runScheduledSupportPage } from "../../lib/scheduledSupportScans";

export async function verifyScheduledSupport(
  call: (
    actor: string,
    path: string,
    body?: unknown,
  ) => Promise<{ status: number; data: any }>,
  engine: PGlite,
) {
  const migration = (name: string) =>
    readFile(`lib/db/migrations/${name}.sql`, "utf8");
  const scheduleMigration = await migration("20261205_scheduled_support_scans");
  await engine.exec(scheduleMigration);
  await engine.exec(scheduleMigration);
  await engine.exec(await migration("20261026_institution_data_clearance"));
  await engine.exec(`
    CREATE TABLE institution_setup(organization_id integer PRIMARY KEY, country_code varchar, status varchar);
    ALTER TABLE academic_periods ADD COLUMN begins_at timestamptz;
    ALTER TABLE academic_periods ADD COLUMN ends_at timestamptz;
    UPDATE academic_periods SET begins_at=now()-interval '10 days', ends_at=now()+interval '14 days' WHERE id=10;
    INSERT INTO institution_setup VALUES (1,'BW','submitted'),(2,'ZA','submitted');
    INSERT INTO institution_data_clearances(organization_id,country_code,state,evidence_reference,transfer_state,
      transfer_assessment_reference,authorised_by,approved_at,expires_at)
      VALUES (1,'BW','blocked','synthetic-approval','no_transfer','synthetic-transfer-review','head-a',
        now()-interval '1 day',now()+interval '14 days');
    INSERT INTO academic_courses(id,organization_id,name,code,level) VALUES (3,1,'Synthetic scheduled class','SCH','7');
    INSERT INTO course_staff_assignments(organization_id,course_id,staff_id,assigned_by) VALUES (1,3,'teacher-a','head-a');
    INSERT INTO users(id) SELECT 'scan-' || lpad(n::text,3,'0') FROM generate_series(1,52) n;
    INSERT INTO organization_members(organization_id,user_id,role)
      SELECT 1,id,'learner' FROM users WHERE id LIKE 'scan-%';
    INSERT INTO academic_enrollments(course_id,user_id)
      SELECT 3,id FROM users WHERE id LIKE 'scan-%';
    INSERT INTO academic_assessments(id,organization_id,course_id,category,max_marks,title,period_id,due_at) VALUES
      (200,1,3,'test',100,'Scheduled fixture A',10,now()-interval '5 days'),
      (201,1,3,'test',100,'Scheduled fixture B',10,now()-interval '4 days'),
      (202,1,3,'test',100,'Scheduled fixture C',10,now()-interval '3 days');
    INSERT INTO academic_grades(id,assessment_id,learner_id,marks,status,updated_at) VALUES
      (200,200,'scan-001',38,'published',now()),(201,201,'scan-001',46,'published',now()),(202,202,'scan-001',35,'published',now()),
      (203,200,'scan-051',42,'published',now()),(204,201,'scan-051',36,'published',now()),(205,202,'scan-051',40,'published',now()),
      (206,200,'scan-052',0,'published',now()),(207,201,'scan-052',0,'published',now()),(208,202,'scan-052',0,'draft',now());
  `);
  const path = "/organizations/1/support/recommendations";
  const query = "?courseId=3&academicYear=2026";
  const selection = { courseId: 3, academicYear: 2026, enabled: true };
  const schedulePath = path + "/schedule";
  const alertPath = path + "/alert";
  const scheduleRow = async () =>
    (
      await engine.query<{
        learner_cursor: string;
        next_run_at: Date;
        last_completed_at: Date | null;
        last_failure_at: Date | null;
      }>(
        "SELECT learner_cursor,next_run_at,last_completed_at,last_failure_at FROM support_scan_schedules WHERE course_id=3",
      )
    ).rows[0];
  const approved = () =>
    engine.exec(
      "UPDATE institution_data_clearances SET state='approved' WHERE organization_id=1",
    );
  const queue = async () => (await call("teacher-a", path + query)).data.items;

  assert.deepEqual(await call("head-a", schedulePath + query), {
    status: 200,
    data: { available: false },
  });
  assert.equal((await call("head-a", schedulePath, selection)).status, 404);
  assert.equal(await runScheduledSupportPage(), "disabled");
  process.env.CABO_SCHEDULED_SUPPORT_SCANS_ENABLED = "true";
  assert.equal(await runScheduledSupportPage(), "disabled");
  process.env.CABO_COUNTRY_PILOT_ENFORCEMENT = "true";
  try {
    await assert.rejects(
      engine.exec(
        "INSERT INTO support_scan_schedules(organization_id,course_id,academic_year,enabled) VALUES (2,3,2026,true)",
      ),
      /support_scan_course_tenant_fk/,
    );
    assert.equal((await call("", schedulePath + query)).status, 401);
    assert.equal((await call("teacher-b", schedulePath + query)).status, 403);
    assert.equal((await call("scan-001", schedulePath + query)).status, 403);
    assert.equal(
      (await call("teacher-a", schedulePath, selection)).status,
      403,
    );
    assert.equal(
      (await call("head-a", schedulePath, { ...selection, enabled: "true" }))
        .status,
      400,
    );
    assert.equal(
      (await call("head-a", schedulePath, { ...selection, courseId: true }))
        .status,
      400,
    );
    assert.equal(
      (await call("head-a", schedulePath, { ...selection, courseId: 2 }))
        .status,
      403,
    );
    assert.equal((await call("head-a", schedulePath, selection)).status, 409);
    assert.equal(await runScheduledSupportPage(), "idle");
    await approved();
    assert.equal(
      (await call("head-a", schedulePath, { ...selection, academicYear: 2025 }))
        .status,
      409,
    );
    assert.equal((await call("head-a", schedulePath, selection)).status, 204);
    const before = await scheduleRow();
    assert.equal((await call("head-a", schedulePath, selection)).status, 204);
    assert.deepEqual(await scheduleRow(), before);
    assert.equal(
      (await call("teacher-a", schedulePath + query)).data.canManage,
      false,
    );
    assert.equal(
      (await call("head-a", schedulePath + query)).data.canManage,
      true,
    );
    assert.deepEqual((await call("teacher-a", alertPath)).data, {
      pending: null,
    });
    const [first, simultaneous] = await Promise.all([
      runScheduledSupportPage(),
      runScheduledSupportPage(),
    ]);
    assert.deepEqual([first, simultaneous].sort(), ["idle", "scanned"]);
    assert.equal((await queue()).length, 1);
    assert.deepEqual((await call("teacher-a", alertPath)).data, {
      pending: { courseId: 3, academicYear: 2026 },
    });
    for (const account of ["unassigned-staff", "scan-001", "teacher-b"]) {
      assert.deepEqual((await call(account, alertPath)).data, {
        pending: null,
      });
    }
    const firstPage = await scheduleRow();
    assert.equal(firstPage.learner_cursor, "scan-050");
    assert.equal(firstPage.last_completed_at, null);
    console.log(
      "PASS: scheduled support defaults off, requires school-manager opt-in and clearance, enforces course tenancy, and claims only one page concurrently.",
    );

    await engine.exec(`
      CREATE FUNCTION synthetic_support_retry() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.learner_id = 'scan-051' THEN RAISE EXCEPTION 'synthetic interrupted page'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER synthetic_support_retry BEFORE INSERT ON support_recommendations
        FOR EACH ROW EXECUTE FUNCTION synthetic_support_retry();
    `);
    assert.equal(
      await runScheduledSupportPage(firstPage.next_run_at),
      "failed",
    );
    const failed = await scheduleRow();
    assert.equal(failed.learner_cursor, firstPage.learner_cursor);
    assert.ok(failed.last_failure_at);
    assert.equal(
      (await call("teacher-a", schedulePath + query)).data.retrying,
      true,
    );
    assert.equal((await queue()).length, 1);
    assert.equal(await runScheduledSupportPage(firstPage.next_run_at), "idle");
    await engine.exec(
      "DROP TRIGGER synthetic_support_retry ON support_recommendations",
    );
    assert.equal(await runScheduledSupportPage(failed.next_run_at), "scanned");
    const completed = await scheduleRow();
    assert.equal(completed.learner_cursor, "");
    assert.ok(completed.last_completed_at);
    assert.equal(completed.last_failure_at, null);
    assert.equal((await queue()).length, 2);
    assert.equal(
      (
        await engine.query(
          "SELECT id FROM learner_support_tickets WHERE course_id=3",
        )
      ).rows.length,
      0,
    );
    const metadata = (await call("teacher-a", schedulePath + query)).data;
    assert.ok(metadata.lastCompletedAt);
    assert.ok(!JSON.stringify(metadata).includes("scan-"));
    console.log(
      "PASS: interrupted pages roll back and resume from their saved cursor, while draft grades and automated support assignments remain excluded.",
    );

    await engine.exec(
      "UPDATE institution_data_clearances SET state='revoked' WHERE organization_id=1",
    );
    await engine.exec("UPDATE academic_grades SET marks=30 WHERE id=200");
    assert.equal(
      await runScheduledSupportPage(completed.next_run_at),
      "deferred",
    );
    assert.equal((await call("teacher-a", path + query)).status, 409);
    assert.equal((await call("teacher-a", alertPath)).status, 409);
    assert.equal(
      (await call("head-a", schedulePath + query)).data.clearanceReady,
      false,
    );
    assert.equal(
      (await call("head-a", schedulePath, { ...selection, enabled: false }))
        .status,
      204,
    );
    await approved();
    assert.equal((await queue()).length, 2);
    assert.equal((await call("head-a", schedulePath, selection)).status, 204);
    const due = (await scheduleRow()).next_run_at;
    await engine.exec(
      "UPDATE academic_periods SET ends_at=now()-interval '1 minute' WHERE id=10",
    );
    assert.equal(await runScheduledSupportPage(due), "idle");
    assert.equal(
      (await call("head-a", schedulePath + query)).data.calendarActive,
      false,
    );
    await engine.exec(
      "UPDATE academic_periods SET ends_at=now()+interval '14 days' WHERE id=10",
    );
    assert.equal(
      (await call("head-a", schedulePath, { ...selection, enabled: false }))
        .status,
      204,
    );
    assert.equal(await runScheduledSupportPage(due), "idle");
    assert.equal(
      (await call("head-a", schedulePath + query)).data.enabled,
      false,
    );
    console.log(
      "PASS: scheduled scans stop after clearance revocation, outside dated terms and after school opt-out.",
    );
  } finally {
    delete process.env.CABO_SCHEDULED_SUPPORT_SCANS_ENABLED;
    delete process.env.CABO_COUNTRY_PILOT_ENFORCEMENT;
  }
}
