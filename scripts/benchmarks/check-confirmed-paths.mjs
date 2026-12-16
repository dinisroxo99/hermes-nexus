import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareProbes } from "./check-bounded-confirmation.mjs";
import { comparison } from "./check-overflow-switch.mjs";
import { checkReads, checkSample } from "./check-path-reuse.mjs";
import { checkCollected } from "./check-task-paths.mjs";
import { orders } from "./measure-confirmed-paths.mjs";
import { distribution } from "./timing-statistics.mjs";

const sum = (values) => values.reduce((a, b) => a + b, 0);

export function checkSeeded(samples, expected) {
  const peakBytes = expected[0].size + expected[1].size;
  assert.ok(peakBytes <= 2048);
  const calls = samples.map((s, i) => {
    const { task, graph, size, base } = expected[i];
    const hit = i >= 2;
    const { lookup, admission } = s.seedTiming;
    assert.ok(Number.isSafeInteger(lookup) && lookup > 0);
    assert.ok(Number.isSafeInteger(admission) && (hit ? admission === 0 : admission > 0));
    assert.equal(s.discovery, lookup + admission);
    assert.deepEqual(s.discoveryCalls, { revisions: 2, queries: 0, blobs: 0 });
    assert.equal(s.hit, hit);
    assert.equal(s.size, size);
    assert.deepEqual(s.storage, { count: i ? 2 : 1, retained: i ? peakBytes : size,
      evictions: 0, admitted: true });
    if (hit) return checkSample(s, "two", base, graph, i, task.added, true);

    // Both cold tasks have unchanged imports. Exact reads serve the
    // base and the four literal listings serve only subsequent visits.
    assert.ok(!task.added);
    assert.equal(s.fallback, undefined);
    const names = graph.paths;
    const n = names.length;
    const bytes = sum(names.map((name) => Buffer.byteLength(name) + 1));
    const { ns } = s.collection;
    assert.ok(n > 0 && n <= 96 && bytes <= 2048);
    assert.ok(Number.isSafeInteger(ns) && ns > 0);
    assert.deepEqual(s.collection, { names, bytes, ns, rejected: false,
      literalCalls: 4, baseReads: n, laterExact: 0 });
    const { ns: io, ...listing } = s.listings;
    assert.deepEqual(listing, { calls: 4, invalid: 0, entries: 4 * n,
      bytes: 4 * (bytes + 53 * n), served: 4 * n, missing: 0 });
    assert.deepEqual(s.overflow, { entries: 0, bytes: 0, skipped: 0 });
    return checkReads({ ...s, total: s.total - ns }, "two", base, 5 * n, n) + 2;
  });
  return { totalCalls: sum(calls), hits: 3, peakBytes };
}

const study = { orders, comparators: ["individual", "two", "collect"],
  candidate: "seed", budgets: { collect: 73728, seed: 73728 }, checkCollected, checkSeeded };

function calls(s) {
  const operations = ["rev-parse", "write-tree", "ls-tree", "blob", "listings"];
  // Only the discarded probe on confirmed overflow is outside the reader.
  return sum(operations.map((key) => s[key].calls)) + sum(Object.values(s.discoveryCalls ?? {}))
    + (s.decision?.reason ? s.decision.probe.listings.calls : 0);
}

function period(rounds, start, end) {
  const metrics = {}, results = {}, times = {};
  for (const arm of orders[0]) {
    const rows = rounds.map((r) => r.find((tasks) => tasks[0].arm === arm).slice(start, end));
    const counts = rows.map((row) => sum(row.map(calls)));
    assert.ok(counts.every((n) => n === counts[0]));
    times[arm] = rows.map((row) => sum(row.map((s) => s.total)));
    metrics[arm] = { calls: counts[0], total: distribution(times[arm]) };
  }
  for (const arm of study.comparators) results[arm] = comparison(times[arm], times.seed);
  return { metrics, results };
}

export function confirmedPathsReport(forward, reverse) {
  const report = compareProbes(forward, reverse, study);
  const windows = { first: [0, 1], pair: [0, 2], later: [2, 5], changed: [4, 5] };
  for (const [i, result] of report.results.entries()) {
    const sessions = [forward.results[i], reverse.results.at(-i - 1)];
    result.periods = {};
    for (const [name, bounds] of Object.entries(windows)) {
      const summaries = sessions.map((s) => period(s.rounds, ...bounds));
      const repeatable = {};
      for (const arm of study.comparators) repeatable[arm] = summaries.every((s) => s.results[arm].passes);
      result.periods[name] = { summaries, repeatable };
    }
    for (const [j, s] of result.summaries.entries()) {
      const { pair, later } = result.periods;
      for (const arm of orders[0]) {
        assert.equal(pair.summaries[j].metrics[arm].calls + later.summaries[j].metrics[arm].calls,
          s.metrics[arm].calls);
      }
    }
  }
  return { ...report, nameLimit: 96, payloadLimit: 2048 };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(confirmedPathsReport(...inputs), null, 1));
}
