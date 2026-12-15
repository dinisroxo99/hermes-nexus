import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { inRepository } from "./conflict-git.mjs";
import { limitCases, orders, verifyReference } from "./contract-limit-cases.mjs";
import { discoverPaths, pathReader } from "./contract-path-reader.mjs";
import { captureProject } from "./measure-contract-blobs.mjs";
import { prepareLimitCase, runLimitArm } from "./measure-contract-limits.mjs";
import { blobId } from "./select-merge-checks.mjs";

const now = process.hrtime.bigint;
export const arms = ["individual", "recursive", "explicit"];
export const pathOrders = orders.map((o) => o.map((a) => ({ individual: "individual", listed: "recursive", once: "explicit" })[a]));

export function pathCases() {
  const cases = limitCases();
  const result = [];
  for (const spec of cases) {
    if (spec.dimension === "bytes" && !spec.over) continue;
    const modes = spec.dimension === "bytes" ? ["complete", "import", "missing", "stale"] : ["complete"];
    for (const mode of modes) {
      const fixture = structuredClone(spec);
      if (mode === "import") {
        fixture.control.sides[1][0].after = spec.prefix === "src" ?
          "5033028ff0af022cc1a0b6b7af5ccb5e3a84adf7" : "b06e7e60f40cf7539f5737f9eac8834ba16651cc";
      }
      result.push({ id: spec.id + "-" + mode, mode, spec: fixture });
    }
  }
  return result;
}

export function addImport(f, spec) {
  const { fixture, pair } = spec;
  const [name, anchor] = fixture.edits[pair.right];
  const before = readFileSync(join(f.repo, name), "utf8");
  assert.equal(before.split(anchor).length, 2);
  const expression = spec.prefix === "src" ? "superset(other, identity(Array.from(values)))" :
    "}).slice(idx, idx + width).map(String).map(identity));";
  const after = 'import identity from "./identity.js";\n' + before.replace(anchor, expression);
  assert.equal(blobId(after), spec.control.sides[1][0].after);
  fixture.edits[pair.right] = [name, before, after];
}

export async function explicitBatch(progress, original, discover, execute) {
  const discoveryCalls = { revisions: 0, queries: 0, blobs: 0 };
  const start = now();
  let graph, discovery, sample;
  try {
    const prepared = await discover(discoveryCalls);
    graph = prepared.graph;
    discovery = Number(now() - start);
    sample = await execute(prepared.candidates);
    if (original) assert.deepEqual(graph, original, "Discovery changed between batches");
  } catch (error) {
    const rejected = progress.rejected ??= {};
    rejected.graph = graph;
    rejected.sample ??= sample ?? { arm: "explicit", total: 0 };
    chargeDiscovery(rejected.sample, discovery ?? Number(now() - start), discoveryCalls);
    throw error;
  }
  chargeDiscovery(sample, discovery, discoveryCalls);
  return { graph, sample };
}

function chargeDiscovery(sample, discovery, discoveryCalls) {
  sample.discovery = discovery;
  sample.discoveryCalls = discoveryCalls;
  sample.total += discovery;
}

async function measure(f, { id, mode, spec }, progress) {
  progress.phase = "reference";
  if (mode === "import") addImport(f, spec);
  const prepared = await prepareLimitCase(f, spec);
  const { reference } = prepared;
  progress.reference = reference;
  verifyReference(spec, reference);
  const trial = { ...prepared, groups: [spec.suite], expected: [reference.runs] };
  const binding = { project: spec.fixture.project, revision: reference.revision, tree: reference.runs.base.tree };
  const rounds = [];
  Object.assign(progress, { phase: "warm-up", rounds });
  let original;
  async function run(arm) {
    progress.arm = arm;
    if (arm !== "explicit") return runLimitArm(f, trial, arm, progress);
    const { graph, sample } = await explicitBatch(progress, original, async (calls) => {
      const graph = await discoverPaths(f, binding, spec.suite, calls);
      const candidates = { ...graph };
      if (mode === "missing") candidates.paths = graph.paths.filter((p) => p !== spec.suite.entries[1]);
      if (mode === "stale") candidates.revision = reference.parent;
      return { graph, candidates };
    }, (candidates) => runLimitArm(f, trial, arm, progress, () => pathReader(f, binding, candidates)));
    original ??= graph;
    return sample;
  }
  for (const arm of arms) await run(arm);
  progress.phase = "measurement";
  for (const order of pathOrders) {
    const round = [];
    rounds.push(round);
    for (const arm of order) round.push(await run(arm));
  }
  return { id, reference, original, rounds };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, order] = process.argv.slice(2);
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const cases = pathCases();
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, results: [] };
  for (const item of order === "forward" ? cases : cases.reverse()) {
    const ok = await captureProject(session, item.id, (progress) =>
      inRepository(resolve(directory), item.spec.fixture, (f) => measure(f, item, progress)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}
