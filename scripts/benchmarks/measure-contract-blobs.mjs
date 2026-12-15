import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { draftProject, manifest } from "./check-merge-contracts.mjs";
import { selectionCases } from "./check-merge-selection.mjs";
import { collectTrials } from "./collect-draft-drift.mjs";
import { inRepository } from "./conflict-git.mjs";
import { batchReader } from "./contract-blob-reader.mjs";
import { contractIndex } from "./coverage-fallback.mjs";
import { probe, referenceRows, timedBatch, timingCases, timingState, verifyBatch } from "./measure-contract-timing.mjs";
import { profileRepository } from "./selection-coverage.mjs";
import { balancedOrders } from "./timing-statistics.mjs";

const now = process.hrtime.bigint;
export const policies = ["full", "intact"];
export const strategies = {
  full: { policy: "full", reuse: false },
  reuseFull: { policy: "full", reuse: true },
  selected: { policy: "intact", reuse: false },
  reuseSelected: { policy: "intact", reuse: true }
};
export const orders = balancedOrders(Object.keys(strategies));

export function blobCases() {
  const bytes = readFileSync(new URL("./blob-cases.json", import.meta.url));
  const casesSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(casesSha256, "9c66f95bd557f390fb97d061058cc5ebb48d7ffcc81385910d16263bd00a65f0");
  const { projects } = JSON.parse(bytes);
  const paths = (fixture) => Object.values(fixture.checks).flatMap((suite) => suite.entries);
  for (const earlier of [manifest(), selectionCases(), timingCases()]) {
    for (const [i, fixture] of projects.entries()) {
      const prior = earlier.projects[i];
      assert.deepEqual([fixture.project, fixture.revision], [prior.project, prior.revision]);
      assert.equal(new Set(paths(fixture)).size, 4);
      assert.ok(paths(fixture).every((path) => !paths(prior).includes(path)));
    }
  }
  return { projects, casesSha256 };
}

// A rejected measurement stays visible without entering the accepted rounds.
// Validation and failure reporting always happen after the batch timer stops.
export function recordBatch(rows, batch, sample, progress) {
  try {
    verifyBatch(rows, batch);
    return sample;
  } catch (error) {
    progress.rejected = { sample, choices: batch.plans.map((p) => p.choice), results: batch.results };
    throw error;
  }
}

export async function captureProject(session, project, collect) {
  const progress = { project, phase: "fixture" };
  try {
    session.results.push(await collect(progress));
    return true;
  } catch (error) {
    const { name, message, actual, expected } = error;
    session.failure = { ...progress, error: { name, message, actual, expected } };
    return false;
  }
}

async function measure(f, fixture, progress, study) {
  progress.phase = "profile";
  const start = now();
  const profiling = batchReader(f, false);
  const catalogue = await profileRepository(profiling.reader, fixture);
  const index = contractIndex(fixture.checks, catalogue);
  const setup = { total: Number(now() - start), ...profiling.stats };
  Object.assign(progress, { phase: "drafts", setup, catalogue });
  const state = timingState(fixture, catalogue, index);
  const cases = fixture.pairs.map((pair) => ({ ...pair, kind: "direct-import" }));
  const trials = await collectTrials(f, draftProject({ ...fixture, cases }), probe(state, policies));
  progress.phase = "reference";
  const reference = await timedBatch(f, state, trials, "full");
  progress.reference = reference.results;
  const rows = referenceRows(trials, reference);
  verifyBatch(rows, reference);
  const rounds = [];
  Object.assign(progress, { phase: "warm-up", rows, rounds });

  async function run(arm) {
    progress.arm = arm;
    const strategy = study.strategies[arm];
    const start = now();
    const { reader, stats, finish } = study.reader(f, strategy);
    const batch = await timedBatch(reader, state, trials, strategy.policy);
    finish?.();
    const total = Number(now() - start);
    return recordBatch(rows, batch, { arm, total, planning: batch.timing.planning, ...stats }, progress);
  }

  for (const arm of Object.keys(study.strategies)) await run(arm);
  progress.phase = "measurement";
  for (const order of study.orders) {
    const round = [];
    rounds.push(round);
    for (const arm of order) round.push(await run(arm));
  }
  return { catalogue, rows, setup, rounds };
}

export async function collectSession(study) {
  const [directory, order] = process.argv.slice(2);
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const { projects } = blobCases();
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, results: [] };
  for (const fixture of order === "forward" ? projects : projects.reverse()) {
    const ok = await captureProject(session, fixture.project, (progress) =>
      inRepository(resolve(directory), fixture, (f) => measure(f, fixture, progress, study)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}

if (process.argv[1] === import.meta.filename) {
  await collectSession({ strategies, orders, reader: (f, { reuse }) => batchReader(f, reuse) });
}
