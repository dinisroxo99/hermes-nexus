import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { classify } from "./check-merge-contracts.mjs";
import { checkMerge } from "./merge-contract-runner.mjs";
import { arms, summarizeTiming } from "./timing-statistics.mjs";
import { decide, expectedRuns, timingCases, timingState } from "./measure-contract-timing.mjs";

function validateRow(state, row, pair, fixture, policies) {
  assert.ok(checkMerge(row.git));
  assert.equal(row.runs.base.tree, state.catalogue.tree);
  assert.deepEqual(row.sides.map((side) => side.map((file) => file.path)),
    [pair.left, pair.right].map((id) => [fixture.edits[id][0]]));
  const outcomes = {};
  assert.deepEqual(Object.keys(row.decisions), policies);
  for (const arm of policies) {
    const planned = decide(state, row.sides, arm, row.git.left);
    assert.deepEqual(row.decisions[arm], planned);
    assert.deepEqual(decide(state, [...row.sides].reverse(), arm, row.git.left), planned);
    const runs = arm === "full" ? row.runs : expectedRuns(row, planned.names);
    outcomes[arm] = classify(row.git, runs, planned.names);
  }
  assert.equal(outcomes.full, row.outcome);
  const { full, intact, partial, stale } = row.decisions;
  assert.equal(intact.state, "selected");
  if (!policies.includes("partial")) return outcomes;
  assert.equal(stale.reason, "revision");
  assert.deepEqual(stale.names, full.names);
  if (full.name === Object.keys(state.checks)[1]) {
    assert.equal(partial.reason, "integrity");
    assert.deepEqual(partial.names, full.names);
  } else assert.deepEqual(partial, intact);
  return outcomes;
}

export function controls(fixture, catalogue, rows, policies = arms) {
  assert.deepEqual([catalogue.project, catalogue.revision], [fixture.project, fixture.revision]);
  assert.deepEqual(rows.map((r) => r.id), fixture.pairs.map((p) => p.id));
  const state = timingState(fixture, catalogue);
  const mismatches = [];
  const checks = Object.fromEntries(policies.map((arm) => [arm, 0]));
  for (const [i, row] of rows.entries()) {
    const pair = fixture.pairs[i];
    const verdicts = validateRow(state, row, pair, fixture, policies);
    for (const arm of policies) {
      const { names } = row.decisions[arm];
      checks[arm] += names.length;
      const actual = verdicts[arm];
      if (pair.expected !== actual) mismatches.push({ id: pair.id, arm, actual, expected: pair.expected });
      // One retained failure can mask an omitted failure in the same verdict.
      for (const [stage, { results }] of Object.entries(row.runs)) {
        const lost = Object.keys(results).filter((name) => !results[name] && !names.includes(name));
        if (lost.length) mismatches.push({ id: pair.id, arm, stage, lost });
      }
    }
  }
  return { checks, mismatches };
}

function compare(fixture, first, second) {
  const { catalogue, rows } = first;
  assert.deepEqual(second.catalogue, catalogue, "Coverage changed between processes");
  assert.deepEqual(second.rows, rows, "Git inputs, decisions or results changed between processes");
  const { checks, mismatches } = controls(fixture, catalogue, rows);
  const samples = [first, second].map(({ setup, rounds }) => ({ setup, rounds }));
  const summary = samples.map(summarizeTiming);
  const repeatable = {};
  for (const arm of arms.slice(1)) {
    const valid = mismatches.every((m) => m.arm !== arm && m.arm !== "full");
    repeatable[arm] = valid && summary.every((run) => run[arm].passesTime);
  }
  return { catalogue, rows, checks, samples, summary, mismatches, repeatable };
}

export function timingReport(forward, reverse, git) {
  const { projects, casesSha256 } = timingCases();
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual([forward.node, forward.v8], [reverse.node, reverse.v8]);
  assert.equal(forward.results.length, projects.length);
  assert.equal(reverse.results.length, projects.length);
  const results = projects.map((fixture, i) => compare(fixture, forward.results[i], reverse.results.at(-i - 1)));
  const controlsPass = results.every((r) => !r.mismatches.length);
  return { version: 1, baselineRevision: "0c09f829d96bcd3845ac659c5fd8f3d9a9648fc2", casesSha256,
    environment: { git, node: forward.node, v8: forward.v8 }, unit: "ns", results, controlsPass };
}

export function replayTiming(report) {
  const { git, node, v8 } = report.environment;
  const session = (order, i) => {
    const results = report.results.map(({ catalogue, rows, samples }) => {
      assert.equal(samples.length, 2);
      return { catalogue, rows, ...samples[i] };
    });
    return { order, node, v8, results: i ? results.reverse() : results };
  };
  return timingReport(session("forward", 0), session("reverse", 1), git);
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4, "Pass forward and reverse process outputs");
  const [forward, reverse] = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  const git = execFileSync("git", ["--version"], { encoding: "utf8" }).trim();
  const report = timingReport(forward, reverse, git);
  console.log(JSON.stringify(report, null, 2));
  if (!report.controlsPass) process.exitCode = 1;
}
