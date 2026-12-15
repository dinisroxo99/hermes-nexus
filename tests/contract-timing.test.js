import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { replayTiming, timingReport } from "../scripts/benchmarks/check-contract-timing.mjs";
import { timingCases } from "../scripts/benchmarks/measure-contract-timing.mjs";
import { arms, distribution, orders, pairedSavings, summarizeTiming } from "../scripts/benchmarks/timing-statistics.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/timing-results.json", import.meta.url)));

test("each block balances position and first-order carryover between arms", () => {
  assert.equal(orders.length, 8);
  for (const square of [orders.slice(0, 4), orders.slice(4)]) {
    const transitions = new Set();
    for (const row of square) {
      assert.deepEqual([...row].sort(), [...arms].sort());
      for (let i = 1; i < row.length; i++) transitions.add(row[i - 1] + "/" + row[i]);
    }
    assert.equal(transitions.size, 12);
    for (let i = 0; i < 4; i++) assert.equal(new Set(square.map((r) => r[i])).size, 4);
  }
});

test("medians, nearest-rank p95 and paired differences retain unfavorable samples", () => {
  assert.deepEqual(distribution([70, -5, 0, 50]), { median: 25, p95: 70 });
  assert.deepEqual(distribution(Array.from({ length: 20 }, (_, i) => i + 1)), { median: 10.5, p95: 19 });
  assert.throws(() => distribution([]));
  const baseline = Array(8).fill(100);
  const a = pairedSavings(baseline, [80, 120, 90, 90, 80, 90, 100, 95], 15);
  assert.deepEqual(a.warm, [20, 0, 10, 20, 40, 50, 50, 55]);
  assert.deepEqual(a.cold, [5, -15, -5, 5, 25, 35, 35, 40]);
  assert.equal(a.wins, 6);
  assert.equal(a.sustainedFrom, 4);
  assert.equal(a.passesTime, true);
  assert.equal(pairedSavings(baseline, Array(8).fill(90), 80).sustainedFrom, null);
  assert.equal(pairedSavings(baseline, Array(8).fill(90), 80).passesTime, false);
  assert.equal(pairedSavings(baseline, [70,70,70,70,70,110,110,110], 20).passesTime, false);
});

test("a missing round, swapped order or invalid duration cannot yield a timing result", () => {
  for (const mutate of [
    (s) => { s.setup.pop(); },
    (s) => { s.rounds.shift(); },
    (s) => { s.rounds[1].reverse(); },
    (s) => { s.rounds[0][0].total = s.rounds[0][0].planning; },
    (s) => { s.rounds[0][0].planning = -1; },
    (s) => { s.setup[1] = 0; },
    (s) => { s.setup[1] = NaN; }
  ]) {
    const sample = structuredClone(data.results[0].samples[0]);
    mutate(sample);
    assert.throws(() => summarizeTiming(sample));
  }
});

test("all eight paired Git controls and every summary replay without running the clock", () => {
  assert.deepEqual(replayTiming(data), data);
  assert.equal(data.controlsPass, true);
  const { projects } = timingCases();
  assert.equal(projects.length, 2);
  for (const [i, result] of data.results.entries()) {
    assert.equal(result.catalogue.project, projects[i].project);
    assert.equal(result.rows.length, 4);
    assert.equal(result.checks.full, 44);
    assert.equal(result.checks.stale, result.checks.full);
    assert.ok(result.checks.intact <= result.checks.partial && result.checks.partial <= result.checks.full);
    for (const [j, row] of result.rows.entries()) {
      assert.deepEqual(row.git.forward, row.git.reverse);
      assert.equal(row.git.forward.exit, 0);
      assert.equal(row.outcome, projects[i].pairs[j].expected);
    }
    for (const arm of arms.slice(1)) {
      const qualified = result.summary.every((s) => s[arm].wins >= 6 && s[arm].cold.at(-1) > 0);
      assert.equal(result.repeatable[arm], qualified);
    }
  }
});

test("reject changed projections and mismatched reference trees", () => {
  for (const mutate of [
    (r) => { r.rows[0].decisions.intact.names.pop(); },
    (r) => { r.rows[0].runs.base.tree = "0".repeat(40); },
    (r) => { r.rows[0].git.reverse.tree = r.rows[0].runs.base.tree; },
    (r) => { r.rows[0].runs.left.results = {}; },
    (r) => { r.rows.pop(); },
    (r) => { r.samples.pop(); }
  ]) {
    const report = structuredClone(data);
    mutate(report.results[0]);
    assert.throws(() => replayTiming(report));
  }
});

function raw(order) {
  const { node, v8 } = data.environment;
  const i = order === "forward" ? 0 : 1;
  const results = data.results.map(({ catalogue, rows, samples }) => structuredClone({ catalogue, rows, ...samples[i] }));
  return { order, node, v8, results: i ? results.reverse() : results };
}

test("the two process outputs must agree on every measurement input", () => {
  const report = (a,b) => timingReport(a,b,data.environment.git);
  const a = raw("forward");
  assert.deepEqual(report(a, raw("reverse")), data);
  for (const change of [
    (s) => { s.order = "forward"; },
    (s) => { s.results.reverse(); },
    (s) => { s.v8 = "other"; },
    (s) => { s.results[0].rows[0].action = "different"; },
    (s) => { s.results[0].catalogue.revision = "0".repeat(40); }
  ]) {
    const b = raw("reverse");
    change(b);
    assert.throws(() => report(a, b));
  }
});

test("a retained interaction cannot hide another lost failure on either merge tree", () => {
  const report = structuredClone(data);
  const row = report.results[0].rows.find((item) => item.outcome === "interaction");
  const omitted = row.decisions.full.names.find((name) => !row.decisions.intact.names.includes(name));
  assert.ok(omitted);
  for (const stage of ["forward", "reverse"]) row.runs[stage].results[omitted] = false;
  const changed = replayTiming(report);
  assert.equal(changed.controlsPass, false);
  const project = changed.results[0];
  assert.deepEqual(project.mismatches.filter((m) => m.arm === "intact"),
    ["forward", "reverse"].map((stage) => ({ id: row.id, arm: "intact", stage, lost: [omitted] })));
  assert.equal(project.repeatable.intact, false);
});

test("even eight wins cannot qualify a selection that loses a reference failure", () => {
  const report = structuredClone(data);
  const project = report.results[0];
  const row = project.rows.find((item) => item.outcome === "interaction");
  const omitted = row.decisions.full.names.find((name) => !row.decisions.intact.names.includes(name));
  assert.ok(omitted);
  for (const stage of ["forward", "reverse"]) {
    row.runs[stage].results = { ...row.runs.base.results, [omitted]: false };
  }
  for (const sample of project.samples) {
    sample.setup.fill(10);
    for (const round of sample.rounds) {
      for (const item of round) {
        item.planning = 1;
        item.total = item.arm === "intact" ? 100 : 200;
      }
    }
  }
  const changed = replayTiming(report);
  assert.equal(changed.controlsPass, false);
  assert.ok(changed.results[0].mismatches.some((item) => item.arm === "intact"));
  assert.ok(changed.results[0].mismatches.every((item) => item.arm !== "full"));
  assert.ok(changed.results[0].summary.every((s) => s.intact.passesTime));
  assert.equal(changed.results[0].repeatable.intact, false);
});
