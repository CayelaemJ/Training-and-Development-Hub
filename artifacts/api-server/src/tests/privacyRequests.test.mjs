import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { transform } from "esbuild";

const source = await readFile(new URL("../lib/privacyRequestsPolicy.ts", import.meta.url), "utf8");
const compiled = await transform(source, { loader: "ts", format: "cjs" });
const policy = { exports: {} };
const { createRequire } = await import("node:module");
new Function("module", "exports", "require", compiled.code)(policy, policy.exports, createRequire(import.meta.url));
const { privacyId, privacyRequestInput, privacyReviewInput, priorPrivacyStatus } = policy.exports;
const migration = await readFile(new URL("../../../../lib/db/migrations/20261203_privacy_requests.sql", import.meta.url), "utf8");

test("privacy intake accepts all explicit rights request types", () => {
  for (const kind of ["access", "correction", "export", "deletion", "restriction", "objection"]) {
    assert.equal(privacyRequestInput.safeParse({ kind }).success, true);
  }
});

test("intake does not accept an asserted subject, school, jurisdiction or free-text records", () => {
  for (const key of ["requesterId", "organizationId", "countryCode", "note"]) {
    assert.equal(privacyRequestInput.safeParse({ kind: "access", [key]: "synthetic" }).success, false);
  }
});

test("privacy API validates bounded keyset and school identifiers", () => {
  for (const invalid of ["0", "001", "-1", "65536.0", "2147483648", ["4"], NaN, null]) {
    assert.equal(privacyId(invalid), null);
  }
  assert.equal(privacyId("2147483647"), 2147483647);
});

test("review requires explicit actions and ordered state transitions", () => {
  assert.equal(priorPrivacyStatus("reviewing"), "submitted");
  assert.equal(priorPrivacyStatus("completed"), "reviewing");
  assert.equal(priorPrivacyStatus("declined"), "reviewing");
  assert.equal(privacyReviewInput.safeParse({ action: "submitted" }).success, false);
  assert.equal(privacyReviewInput.safeParse({ action: "completed", reviewedBy: "actor" }).success, false);
});

test("privacy migration keeps one open request per subject, school and kind and preserves existing requests on rerun", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE users(id varchar PRIMARY KEY);
      CREATE TABLE organizations(id integer PRIMARY KEY);
      INSERT INTO users VALUES ('za-student'), ('za-reviewer'), ('bw-student');
      INSERT INTO organizations VALUES (201), (202);
    `);
    await db.exec(migration);
    const insert = "INSERT INTO privacy_requests (organization_id, requester_id, kind, country_code) VALUES ($1,$2,$3,$4)";
    const original = [201, "za-student", "access", "ZA"];
    await db.query(insert, original);
    await assert.rejects(db.query(insert, original), { code: "23505" });
    await db.query(insert, [202, "za-student", "access", "BW"]);
    await db.query(insert, [201, "bw-student", "access", "ZA"]);
    await db.query(insert, [201, "za-student", "correction", "ZA"]);
    await assert.rejects(db.query(insert, [201, "missing", "access", "ZA"]), { code: "23503" });
    await assert.rejects(db.query(insert, [201, "za-student", "export", "ZZ"]), { code: "23514" });
    await assert.rejects(db.query("UPDATE privacy_requests SET status='completed' WHERE id=1"), { code: "23514" });
    await db.query("UPDATE privacy_requests SET status='reviewing', reviewed_at=now(), reviewed_by='za-reviewer' WHERE id=1");
    await assert.rejects(db.query(insert, original), { code: "23505" });
    await db.query("UPDATE privacy_requests SET status='completed', closed_at=now(), closed_by='za-reviewer' WHERE id=1");
    await db.query(insert, original);
    await db.exec(migration);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM privacy_requests")).rows[0].count, 5);
  } finally {
    await db.close();
  }
});
