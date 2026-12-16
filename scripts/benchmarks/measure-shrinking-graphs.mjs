import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { inRepository } from "./conflict-git.mjs";
import { blobTransport } from "./contract-batch-blobs.mjs";
import { pathReader } from "./contract-path-reader.mjs";
import { captureProject } from "./measure-contract-blobs.mjs";
import { runLimitArm } from "./measure-contract-limits.mjs";
import { prepareShrinking, shrinkingCases, verifyShrinking } from "./shrinking-graph-cases.mjs";
import { balancedOrders } from "./timing-statistics.mjs";

export const orders = balancedOrders(["single", "four", "batch", "trim"]);
export const referenceSha256 = "b1bd391b9d182f49aebdb7b6502d88be6ad324ac89493c9a506bcc4b0fee6097";

export function frozenCases() {
  const raw = readFileSync(new URL("../../docs/development/shrinking-graphs-reference.json", import.meta.url));
  assert.equal(createHash("sha256").update(raw).digest("hex"), referenceSha256);
  const records = JSON.parse(raw);
  const cases = shrinkingCases();
  assert.equal(records.length, cases.length);
  return cases.map((item, i) => {
    verifyShrinking(item, records[i]);
    return { item, reference: records[i] };
  });
}

// Observe actual process requests independently of the object cache.
// Keep the partial stdout count on ENOBUFS, never the rejected bytes.
export function observedReader(f, arm, binding, graph) {
  const digest = createHash("sha256");
  const errors = [];
  function record(dir, ids) {
    digest.update(JSON.stringify([relative(f.root, dir), ids]) + "\n");
  }
  const watched = { ...f, readBlob(id, dir) {
    record(dir, [id]);
    return f.readBlob(id, dir);
  }, readBlobs(ids, dir) {
    record(dir, ids);
    try {
      return f.readBlobs(ids, dir);
    } catch (error) {
      errors.push({ code: error.code, captured: error.stdout?.length ?? 0 });
      throw error;
    }
  } };
  const transport = blobTransport(watched, arm);
  const source = pathReader(transport.fixture, binding, graph);
  Object.assign(source.stats, { transport: transport.stats, errors });
  return { ...source, finish() {
    transport.close();
    source.finish();
    source.stats.requests = digest.digest("hex");
  } };
}

async function measure(f, item, expected, progress, schedule) {
  progress.phase = "reference";
  const { reference, trial, binding, graph } = await prepareShrinking(f, item);
  assert.deepEqual(reference, expected);
  const rounds = [];
  progress.rounds = rounds;
  async function run(arm) {
    const sample = await runLimitArm(f, trial, arm, progress, () => observedReader(f, arm, binding, graph));
    assert.equal(sample.evidence, reference.evidence);
    return sample;
  }
  progress.phase = "warm-up";
  for (const arm of schedule[0]) await run(arm);
  progress.phase = "measurement";
  for (const order of schedule) {
    const round = [];
    rounds.push(round);
    for (const arm of order) round.push(await run(arm));
  }
  return { id: item.id, rounds };
}

export async function measureGraphs([directory, order], schedule, corpus = frozenCases(), digest = referenceSha256) {
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, referenceSha256: digest, results: [] };
  for (const { item, reference } of order === "forward" ? corpus : [...corpus].reverse()) {
    const ok = await captureProject(session, item.id, (progress) =>
      inRepository(resolve(directory), item, (f) => measure(f, item, reference, progress, schedule)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}

if (process.argv[1] === import.meta.filename) await measureGraphs(process.argv.slice(2), orders);
