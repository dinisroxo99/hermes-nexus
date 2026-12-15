// Time the same executable contract harness used by the merge studies.
// Store nanoseconds as integers. Validation and output formatting stay outside the timer.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { classify, draftProject, manifest } from "./check-merge-contracts.mjs";
import { selectionCases } from "./check-merge-selection.mjs";
import { collectTrials } from "./collect-draft-drift.mjs";
import { inRepository } from "./conflict-git.mjs";
import { affectedSuites, changeSets, chooseSuite, contractIndex, coverageRecord } from "./coverage-fallback.mjs";
import { checkMerge, runContracts } from "./merge-contract-runner.mjs";
import { profileRepository } from "./selection-coverage.mjs";
import { arms, orders } from "./timing-statistics.mjs";

const now = process.hrtime.bigint;

export function timingCases() {
  const bytes = readFileSync(new URL("./timing-cases.json", import.meta.url));
  const casesSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(casesSha256, "ca758d6a122f470d8772c2bd15763dd74066cba76e207df0728b74a952263769");
  const { projects } = JSON.parse(bytes);
  for (const [i, fixture] of projects.entries()) {
    const paths = Object.values(fixture.checks).flatMap((suite) => suite.entries);
    assert.equal(new Set(paths).size, 4);
    for (const earlier of [manifest(), selectionCases()]) {
      const prior = earlier.projects[i];
      assert.deepEqual([fixture.project, fixture.revision], [prior.project, prior.revision]);
      const used = Object.values(prior.checks).flatMap((suite) => suite.entries);
      assert.ok(paths.every((path) => !used.includes(path)));
    }
  }
  return { casesSha256, projects };
}

async function prepare(f, fixture) {
  const setup = [];
  let trusted;
  for (let i = 0; i < orders.length; i++) {
    const start = now();
    const catalogue = await profileRepository(f, fixture);
    const index = contractIndex(fixture.checks, catalogue);
    setup.push(Number(now() - start));
    if (trusted) assert.deepEqual({ catalogue, index }, trusted, "Original coverage changed");
    else trusted = { catalogue, index };
  }
  return { ...timingState(fixture, trusted.catalogue, trusted.index), setup };
}

export function timingState(fixture, catalogue, index = contractIndex(fixture.checks, catalogue)) {
  const partial = structuredClone(catalogue);
  const hits = Object.values(partial.suites)[1].hits;
  delete hits[Object.keys(hits)[0]];
  return { index, checks: fixture.checks, revision: fixture.revision, catalogue, partial };
}

export function decide(state, sides, arm, other) {
  const [name, extra] = affectedSuites(state.index, sides);
  assert.ok(name && !extra);
  const contract = state.index[name];
  if (arm === "full") return { name, state: "full", names: contract.names };
  const record = coverageRecord(arm === "partial" ? state.partial : state.catalogue, name);
  if (arm === "stale") record.revision = other;
  const choice = chooseSuite(contract, record, sides, true);
  assert.ok(choice.names.length);
  return { name, ...choice };
}

export function probe(state, policies = arms) {
  return (f, drafts, { final, expected }) => {
    assert.deepEqual(expected, [state.revision, state.revision]);
    const sides = changeSets(f, drafts, final.observed, state.revision);
    const decisions = {};
    for (const arm of policies) {
      decisions[arm] = decide(state, sides, arm, drafts.left);
      assert.deepEqual(decide(state, [...sides].reverse(), arm, drafts.left), decisions[arm]);
    }
    return { sides, decisions };
  };
}

function plan(f, state, { row, finalDrafts }, arm) {
  const receipts = row.final.observed;
  const sides = arm === "full" ? receipts.map((r) => r.files) : changeSets(f, finalDrafts, receipts, state.revision);
  const choice = decide(state, sides, arm, finalDrafts.left);
  const suite = state.checks[choice.name];
  if (arm === "full") return { choice, suite };
  const expressions = Object.fromEntries(choice.names.map((name) => [name, suite.expressions[name]]));
  return { choice, suite: { entries: suite.entries, expressions } };
}

export async function timedBatch(f, state, trials, arm) {
  const start = now();
  const plans = trials.map((trial) => plan(f, state, trial, arm));
  const ready = now();
  const results = [];
  for (const [i, { row, finalDrafts }] of trials.entries()) {
    const options = { revision: state.revision, suite: plans[i].suite };
    results.push(await runContracts(f, row, finalDrafts, options));
  }
  const end = now();
  return { plans, results, timing: { arm, planning: Number(ready - start), total: Number(end - start) } };
}

export function referenceRows(trials, reference) {
  return trials.map(({ row }, i) => {
    const { git, prediction, id, ranges } = row;
    assert.ok(checkMerge(git));
    const { forward, reverse } = prediction;
    assert.equal(forward.http, 200);
    if (reverse !== "same") assert.deepEqual([reverse.http, reverse.recommendedAction], [200, forward.recommendedAction]);
    const runs = reference.results[i];
    const outcome = classify(git, runs, ranges.decisions.full.names);
    return { id, git, action: forward.recommendedAction, ...ranges, runs, outcome };
  });
}

// Reconstruct the expected result for every timed subset from the full
// reference. Keep wrong classifications visible, including missed failures.
export function expectedRuns(row, names) {
  const subset = {};
  for (const [stage, { tree, results }] of Object.entries(row.runs)) {
    subset[stage] = { tree, results: Object.fromEntries(names.map((name) => [name, results[name]])) };
  }
  return subset;
}

export function verifyBatch(rows, { timing, plans, results }) {
  assert.equal(results.length, rows.length);
  for (const [i, row] of rows.entries()) {
    const choice = row.decisions[timing.arm];
    assert.deepEqual(plans[i].choice, choice, "Changed decision after merge");
    assert.deepEqual(results[i], expectedRuns(row, choice.names), "Different checks or Git trees");
  }
  return timing;
}

async function measure(f, fixture) {
  const state = await prepare(f, fixture);
  const cases = fixture.pairs.map((pair) => ({ ...pair, kind: "direct-import" }));
  const trials = await collectTrials(f, draftProject({ ...fixture, cases }), probe(state));
  const reference = await timedBatch(f, state, trials, "full");
  const rows = referenceRows(trials, reference);
  verifyBatch(rows, reference);
  for (const arm of arms) verifyBatch(rows, await timedBatch(f, state, trials, arm));
  const rounds = [];
  for (const order of orders) {
    const samples = [];
    for (const arm of order) samples.push(verifyBatch(rows, await timedBatch(f, state, trials, arm)));
    rounds.push(samples);
  }
  return { catalogue: state.catalogue, rows, setup: state.setup, rounds };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, order] = process.argv.slice(2);
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const { projects } = timingCases();
  const results = [];
  for (const fixture of order === "forward" ? projects : projects.reverse()) {
    results.push(await inRepository(resolve(directory), fixture, (f) => measure(f, fixture)));
  }
  console.log(JSON.stringify({ node: process.version, v8: process.versions.v8, order, results }));
}
