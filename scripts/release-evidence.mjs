import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const migrationPattern = /^20[0-9]{6}_[a-z][a-z0-9_]*$/;
const apiDirectory = "artifacts/api-server/dist";
const webDirectory = "artifacts/training-platform/dist/public";
const migrationDirectory = "lib/db/migrations";

async function fileEvidence(root, path) {
  const file = join(root, path);
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error(`Expected a nonempty regular file: ${path}`);
  }

  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return { path, sha256: hash.digest("hex"), bytes: stat.size };
}

async function buildEvidence(root, directory) {
  const path = join(root, directory);
  if (!(await lstat(path)).isDirectory()) {
    throw new Error(`Expected a build directory: ${directory}`);
  }

  const entries = await readdir(path, { withFileTypes: true });
  entries.sort((left, right) => {
    if (left.name === right.name) return 0;
    return left.name < right.name ? -1 : 1;
  });
  const files = [];
  for (const entry of entries) {
    const child = `${directory}/${entry.name}`;
    if (entry.name.startsWith(".")) throw new Error(`Unexpected hidden build entry: ${child}`);
    if (entry.isDirectory()) files.push(...await buildEvidence(root, child));
    else files.push(await fileEvidence(root, child));
  }
  return files;
}

export async function createReleaseEvidence(root, { commit, runId, runAttempt }) {
  if (!/^[a-f0-9]{40}$/.test(commit) || !/^[1-9][0-9]*$/.test(runId) ||
      !/^[1-9][0-9]*$/.test(runAttempt)) {
    throw new Error("Release evidence requires a commit, CI run ID and run attempt");
  }

  for (const directory of ["artifacts", "artifacts/api-server", "artifacts/training-platform",
    "artifacts/training-platform/dist", "lib", "lib/db", migrationDirectory]) {
    if (!(await lstat(join(root, directory))).isDirectory()) {
      throw new Error(`Expected a regular directory: ${directory}`);
    }
  }

  const orderPath = `${migrationDirectory}/ORDER`;
  const orderEvidence = await fileEvidence(root, orderPath);
  const versions = (await readFile(join(root, orderPath), "utf8"))
    .split("\n")
    .filter((line) => line && !line.startsWith("#"));
  if (!versions.length || new Set(versions).size !== versions.length ||
      versions.some((version) => !migrationPattern.test(version))) {
    throw new Error("Reviewed migration order is empty or invalid");
  }

  const lockfile = await fileEvidence(root, "pnpm-lock.yaml");
  const migrations = [];
  for (const version of versions) {
    migrations.push(await fileEvidence(root, `${migrationDirectory}/${version}.sql`));
  }

  const [api, web] = await Promise.all([
    buildEvidence(root, apiDirectory),
    buildEvidence(root, webDirectory),
  ]);
  if (!api.some((file) => file.path === `${apiDirectory}/index.mjs`) ||
      !web.some((file) => file.path === `${webDirectory}/index.html`)) {
    throw new Error("The API or web build entry point is missing");
  }

  return {
    schemaVersion: 1,
    source: { commit, runId, runAttempt },
    toolchain: { node: process.version },
    lockfile,
    reviewedMigrations: { order: orderEvidence, files: migrations },
    builds: { api, web },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const git = (args) => execFileSync("git", args, { encoding: "utf8" }).trim();
    const root = git(["rev-parse", "--show-toplevel"]);
    const commit = git(["rev-parse", "HEAD"]);
    if (process.env.GITHUB_SHA !== commit) throw new Error("CI commit does not match checkout");
    git(["diff", "--quiet", "HEAD", "--"]);
    const evidence = await createReleaseEvidence(root, {
      commit,
      runId: process.env.GITHUB_RUN_ID,
      runAttempt: process.env.GITHUB_RUN_ATTEMPT,
    });
    console.log(JSON.stringify(evidence, null, 2));
  } catch (error) {
    console.error(`Release evidence failed: ${error.message}`);
    process.exitCode = 1;
  }
}
