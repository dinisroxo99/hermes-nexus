import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { inRepository } from "./conflict-git.mjs";
import { captureProject } from "./measure-contract-blobs.mjs";
import { measureSequences, orders, sequences } from "./measure-path-reuse.mjs";

export const byteLimit = 2048;
export const experiment = {
  indices: [0, 3, 1, 4, 2],
  policies: { one: { capacity: 1, byteLimit }, two: { capacity: 2, byteLimit } },
  orders: orders.map((round) => round.map((arm) => ({
    individual: "individual", fresh: "one", reuse: "two"
  })[arm]))
};

async function collect(f, spec, progress) {
  const result = await measureSequences(f, spec, progress, experiment);
  // Retain the encoded length only. The absolute clone path stays local.
  return { ...result, cloneBytes: Buffer.byteLength(JSON.stringify(f.repo)) };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, order] = process.argv.slice(2);
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, results: [] };
  const specs = sequences();
  for (const spec of order === "forward" ? specs : specs.reverse()) {
    const ok = await captureProject(session, spec.project, (progress) =>
      inRepository(resolve(directory), spec, (f) => collect(f, spec, progress)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}
