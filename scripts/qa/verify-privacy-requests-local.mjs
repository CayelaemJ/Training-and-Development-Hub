// Exercise real authentication, routing and PostgreSQL on a local synthetic API.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";

const { Client } = createRequire(new URL("../../lib/db/package.json", import.meta.url))("pg");
const database = new URL(process.env.DATABASE_URL ?? "postgresql://invalid.invalid/");
const api = new URL(process.env.CABO_LOCAL_API_ORIGIN ?? "http://127.0.0.1:3042");
if (process.env.CABO_QA_SYNTHETIC_ONLY !== "true" ||
    database.protocol !== "postgresql:" || database.hostname !== "127.0.0.1" ||
    !/^\/[a-z0-9_]+_synthetic$/.test(database.pathname) ||
    api.protocol !== "http:" || api.hostname !== "127.0.0.1" || api.href !== api.origin + "/") {
  throw Error("This check requires the local synthetic API and an isolated loopback database ending in _synthetic.");
}

test("privacy requests are self-scoped, retry-safe and reviewed only by the school's MFA-verified owner", async () => {
  const db = new Client({ connectionString: database.href });
  await db.connect();
  try {
    async function account(name, mfa = false) {
      const id = "qa-fixture-" + randomUUID();
      const sid = randomBytes(32).toString("hex");
      await db.query("INSERT INTO users(id, first_name) VALUES ($1, $2)", [id, name]);
      const sess = { user: { id }, access_token: "synthetic-only" };
      if (mfa) sess.trusted_mfa = { source: "oidc", mfaAt: Math.floor(Date.now() / 1000) };
      await db.query("INSERT INTO sessions(sid, sess, expire) VALUES ($1, $2, now() + interval '10 minutes')", [sid, sess]);
      return { id, sid };
    }

    const owner = await account("Synthetic owner", true);
    const otherOwner = await account("Other owner", true);
    const learner = await account("Synthetic learner");
    const peer = await account("Synthetic classmate");
    const school = (await db.query("INSERT INTO organizations(name, owner_id) VALUES ('[QA] Synthetic school', $1) RETURNING id", [owner.id])).rows[0].id;
    const foreignSchool = (await db.query("INSERT INTO organizations(name, owner_id) VALUES ('[QA] Other school', $1) RETURNING id", [otherOwner.id])).rows[0].id;
    await db.query("INSERT INTO organization_members(organization_id, user_id, role) VALUES ($1, $2, 'learner'), ($1, $3, 'learner'), ($1, $4, 'admin')", [school, learner.id, peer.id, owner.id]);

    async function request(actor, path, body) {
      const response = await fetch(new URL("/api/privacy/requests/" + path, api), {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(actor ? { Authorization: "Bearer " + actor.sid } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(3000),
        redirect: "error",
      });
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      return [response.status, await response.json()];
    }

    assert.equal((await request(null, school))[0], 401);
    assert.equal((await request(learner, foreignSchool, { kind: "access" }))[0], 404);
    assert.equal((await request(learner, school, { kind: "access", requesterId: peer.id }))[0], 400);
    const duplicate = await Promise.all([
      request(learner, school, { kind: "access" }),
      request(learner, school, { kind: "access" }),
    ]);
    assert.deepEqual(duplicate.map(result => result[0]).sort(), [200, 201]);
    const [{ id, countryCode }] = duplicate.map(result => result[1]);
    assert.equal(duplicate[1][1].id, id);
    assert.equal(countryCode, "UNSET");
    assert.deepEqual((await request(peer, school))[1].requests, []);
    assert.equal((await request(peer, school + "/review"))[0], 404);
    assert.equal((await request(otherOwner, school + "/review"))[0], 404);
    const review = school + "/review/" + id;
    assert.equal((await request(owner, review, { action: "completed" }))[0], 409);
    assert.equal((await request(owner, review, { action: "reviewing" }))[0], 200);
    assert.equal((await request(owner, school + "/review"))[1].requests[0].requesterId, learner.id);
    await db.query("UPDATE sessions SET sess = sess - 'trusted_mfa' WHERE sid=$1", [owner.sid]);
    assert.equal((await request(owner, review, { action: "completed" }))[0], 403);
    await db.query("UPDATE sessions SET sess = sess || $1::jsonb WHERE sid=$2", [
      { trusted_mfa: { source: "oidc", mfaAt: Math.floor(Date.now() / 1000) } }, owner.sid,
    ]);
    assert.equal((await request(owner, review, { action: "completed" }))[0], 200);
    assert.equal((await request(learner, school))[1].requests[0].status, "completed");
    assert.equal((await request(learner, school))[1].requests[0].requesterId, undefined);
  } finally {
    await db.end();
  }
});
