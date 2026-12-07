import { open } from "node:fs/promises";
import { pool } from "@workspace/db";
import {
  publishCurriculumDocument,
  quarantineCurriculumDocument,
  withdrawCurriculumDocument,
} from "../lib/curriculumKnowledge";

async function boundedFile(path: string, limit: number): Promise<Buffer> {
  const file = await open(path, "r");
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > limit) throw new Error("File size is outside permitted bounds.");
    const bytes = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== stat.size) throw new Error("File changed during read.");
    return bytes.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

async function main() {
  const [command, first, second, extra] = process.argv.slice(2);
  if (command === "quarantine" && first && second && !extra) {
    const metadata = JSON.parse((await boundedFile(first, 4096)).toString("utf8"));
    const result = await quarantineCurriculumDocument(metadata, await boundedFile(second, 2_000_000));
    console.log(JSON.stringify(result));
    return;
  }
  if (command === "publish" && first && second && !extra) {
    const evidence = JSON.parse((await boundedFile(second, 4096)).toString("utf8"));
    await publishCurriculumDocument(first, evidence);
    console.log(JSON.stringify({ published: first }));
    return;
  }
  if (command === "withdraw" && first && !second) {
    if (!await withdrawCurriculumDocument(first)) throw new Error("No published document has that identifier.");
    console.log(JSON.stringify({ withdrawn: first }));
    return;
  }
  throw new Error("Usage: curriculumKnowledge quarantine MANIFEST TEXT | publish ID REVIEW | withdraw ID");
}

try {
  await main();
} catch (error) {
  console.error("Curriculum operation failed.", error instanceof Error ? error.name : "UnknownError");
  process.exitCode = 1;
} finally {
  await pool.end();
}
