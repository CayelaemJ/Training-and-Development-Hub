import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { createReleaseEvidence } from "./release-evidence.mjs";

const commit = "a".repeat(40);
const ci = { commit, runId: "12345", runAttempt: "2" };
const order = "lib/db/migrations/ORDER";
const first = "lib/db/migrations/20261205_first.sql";
const second = "lib/db/migrations/20261122_second.sql";
const api = "artifacts/api-server/dist/index.mjs";
const web = "artifacts/training-platform/dist/public/index.html";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "cabo-release-evidence-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const files = {
    [api]: "export {};\n",
    [web]: "<!doctype html><title>Synthetic</title>\n",
    [order]: "# Keep listed order\n20261205_first\n20261122_second\n",
    [first]: "SELECT 1;\n",
    [second]: "SELECT 2;\n",
    "pnpm-lock.yaml": "lockfileVersion: 9.0\n",
    "artifacts/training-platform/dist/public/assets/script.js": "export {};\n",
    ".env": "SYNTHETIC_SECRET_OUTSIDE_ALLOWED_PATHS=yes\n",
  };
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

test("records only reviewed inputs and declared build trees, in migration order", async (t) => {
  const root = await fixture(t);
  const evidence = await createReleaseEvidence(root, ci);
  assert.deepEqual(evidence.source, ci);
  assert.deepEqual(evidence.reviewedMigrations.files.map((entry) => entry.path), [first, second]);
  assert.deepEqual(evidence.builds.api.map((entry) => entry.path), [api]);
  assert.equal(evidence.builds.web.length, 2);
  assert.equal(evidence.reviewedMigrations.files[0].sha256,
    createHash("sha256").update("SELECT 1;\n").digest("hex"));
  assert.doesNotMatch(JSON.stringify(evidence), /SYNTHETIC_SECRET|\.env/);
  assert.deepEqual(await createReleaseEvidence(root, ci), evidence);
});

test("a changed output has a different digest", async (t) => {
  const root = await fixture(t);
  const initial = await createReleaseEvidence(root, ci);
  await writeFile(join(root, api), "export { a };\n");
  const updated = await createReleaseEvidence(root, ci);
  assert.notEqual(initial.builds.api[0].sha256, updated.builds.api[0].sha256);
});

test("rejects empty or duplicate migration order and path traversal", async (t) => {
  const root = await fixture(t);
  for (const content of ["# empty\n", "20261205_first\n20261205_first\n", "../unreviewed\n"]) {
    await writeFile(join(root, order), content);
    await assert.rejects(createReleaseEvidence(root, ci), /migration order/);
  }
});

test("fails without complete build or migration files", async (t) => {
  const root = await fixture(t);
  await rm(join(root, web));
  await assert.rejects(createReleaseEvidence(root, ci), /build entry point/);
  await rm(join(root, second));
  await assert.rejects(createReleaseEvidence(root, ci), /ENOENT/);
});

test("refuses linked build files and linked source directories", async (t) => {
  const root = await fixture(t);
  await symlink(join(root, ".env"), join(root, dirname(web), "linked.txt"));
  await assert.rejects(createReleaseEvidence(root, ci), /regular file/);
  const db = join(root, "lib/db");
  await rm(db, { recursive: true });
  await symlink(root, db);
  await assert.rejects(createReleaseEvidence(root, ci), /regular directory/);
});

test("refuses hidden build files so the manifest matches the uploaded archive", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, dirname(web), ".env"), "SYNTHETIC=yes\n");
  await assert.rejects(createReleaseEvidence(root, ci), /hidden build entry/);
});

test("requires an exact commit and verifiable run metadata", async (t) => {
  const root = await fixture(t);
  await assert.rejects(createReleaseEvidence(root, { ...ci, commit: "main" }), /requires a commit/);
  await assert.rejects(createReleaseEvidence(root, { ...ci, runAttempt: "" }), /requires a commit/);
});
