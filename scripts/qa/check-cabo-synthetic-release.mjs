import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const origin = "https://cabo-learning-hub-synthetic-rc1.onrender.com";
if (process.env.CABO_QA_SYNTHETIC_ONLY !== "true" || !process.env.CABO_QA_TEST_PASSWORD_FILE) {
  throw new Error("Set CABO_QA_SYNTHETIC_ONLY and supply the temporary test password in a private file");
}
const password = (await readFile(process.env.CABO_QA_TEST_PASSWORD_FILE, "utf8")).trim();
assert.ok(password.length >= 12, "Expected a strong temporary test password");

function request(path, settings) {
  return fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(15_000), ...settings });
}

const activeCookies = [];
async function signIn(username, expectedId) {
  const response = await request("/api/test-login", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(response.status, 200, "Synthetic sign-in");
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 1);
  const [session] = cookies[0].split(";");
  activeCookies.push(session);
  assert.ok(/; HttpOnly/i.test(cookies[0]), "Session cookie is HttpOnly");
  assert.ok(/; Secure/i.test(cookies[0]), "Session cookie is Secure");
  assert.ok(/; SameSite=Lax/i.test(cookies[0]), "Session cookie is SameSite=Lax");
  const headers = { cookie: session };
  const identity = await request("/api/auth/user", { headers });
  assert.equal(identity.status, 200, "Session identity");
  assert.equal((await identity.json()).user?.id, expectedId);
  const memberships = await request("/api/organizations", { headers });
  assert.equal(memberships.status, 200, "Authorised school list");
  return { headers, organizations: await memberships.json() };
}

const live = await request("/api/healthz");
assert.equal(live.status, 200);
assert.deepEqual(await live.json(), { status: "ok" });
const ready = await request("/api/readyz");
assert.equal(ready.status, 200);
assert.deepEqual(await ready.json(), { status: "ready" });
const home = await request("/");
assert.equal(home.status, 200);
assert.match(home.headers.get("content-security-policy"), /frame-ancestors 'none'/);
const asset = (await home.text()).match(/src="(\/assets\/[^"]+\.js)"/);
assert.ok(asset);
assert.equal((await request(asset[1])).status, 200);
assert.equal((await request("/api/organizations")).status, 401);

let verified = false;
try {
  const south = await signIn("cabo_learner_south_a", "cabo-fixture-learner-south-a");
  const north = await signIn("cabo_learner_north", "cabo-fixture-learner-north");
  assert.equal(south.organizations.length, 1);
  assert.equal(north.organizations.length, 1);
  assert.notEqual(south.organizations[0].id, north.organizations[0].id);
  assert.match(south.organizations[0].name, /^\[DEMO\]/);
  assert.match(north.organizations[0].name, /^\[DEMO\]/);
  const restricted = await request(`/api/organizations/${north.organizations[0].id}/groups`, { headers: south.headers });
  assert.equal(restricted.status, 409, "School route denied without jurisdiction clearance");
  assert.equal((await restricted.json()).error, "Institution data processing is pending a jurisdiction-specific review");
  verified = true;
} finally {
  const attempts = await Promise.allSettled(activeCookies.map(async (cookie) => {
    const signOut = await request("/api/test-logout", { method: "POST", headers: { cookie, origin } });
    assert.equal(signOut.status, 200, "Sign out");
    const oldSession = await request("/api/auth/user", { headers: { cookie } });
    assert.equal((await oldSession.json()).user, null, "Old session is invalid after sign out");
  }));
  if (verified && attempts.some((attempt) => attempt.status !== "fulfilled")) {
    throw new Error("Synthetic session revocation verification failed");
  }
}
console.log("Verified hosted CABO assets, readiness, two school-scoped memberships, anonymous and jurisdictional denial, and session revocation.");
