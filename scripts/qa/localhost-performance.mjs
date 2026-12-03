// Small, read-only budget check against a disposable API on this computer.
import { performance } from "node:perf_hooks";

const origin = new URL(process.env.CABO_LOCAL_API_ORIGIN ?? "http://127.0.0.1:3000");
if (process.env.CABO_QA_SYNTHETIC_ONLY !== "true" ||
    origin.protocol !== "http:" ||
    !["127.0.0.1", "[::1]"].includes(origin.hostname) ||
    origin.href !== origin.origin + "/") {
  throw Error("Use a loopback-only synthetic API origin and CABO_QA_SYNTHETIC_ONLY=true.");
}
const requestCount = 40;
const parallel = 4;
for (const [path, expected, budgetMs] of [["/api/healthz", "ok", 150], ["/api/readyz", "ready", 400]]) {
  const samples = [];
  let failed = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    for (let i = 0; i < requestCount / parallel; i++) {
      const start = performance.now();
      try {
        const response = await fetch(new URL(path, origin), {
          signal: AbortSignal.timeout(2000), redirect: "error",
        });
        const data = await response.json();
        if (response.ok && data.status === expected) {
          samples.push(performance.now() - start);
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }
  }));
  samples.sort((a, b) => a - b);
  const p95 = samples.length ? Math.round(samples[Math.ceil(samples.length * 0.95) - 1]) : null;
  console.log(JSON.stringify({ path, requests: requestCount, parallel, failed, p95, budgetMs }));
  if (failed || p95 === null || p95 > budgetMs) process.exitCode = 1;
}
