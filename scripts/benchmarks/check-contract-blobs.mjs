import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { controls } from "./check-contract-timing.mjs";
import { maxBytes, maxEntries } from "./contract-blob-reader.mjs";
import { blobCases, orders, policies, strategies } from "./measure-contract-blobs.mjs";
import { distribution, pairedSavings } from "./timing-statistics.mjs";

const operations = ["blob", "ls-tree", "rev-parse", "write-tree"];
const reads = (s) => s.blob.ns + s["ls-tree"].ns + s["rev-parse"].ns;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

function count(value) {
  assert.ok(Number.isSafeInteger(value) && value >= 0);
}

function checkSample(s, { reuse, policy }, pairs) {
  for (const n of [s.total, s.hits, s.bytes, s.entries, s.bypass]) count(n);
  for (const op of operations) {
    count(s[op].ns);
    count(s[op].calls);
    assert.equal(s[op].ns === 0, s[op].calls === 0);
  }
  assert.ok(s.total > reads(s) + s["write-tree"].ns);
  if (pairs) {
    count(s.planning);
    assert.ok(s.planning < s.total);
  }
  assert.equal(s["rev-parse"].calls, pairs ? pairs * 3 : 2);
  assert.equal(s["write-tree"].calls, pairs * 2);
  assert.ok(s["ls-tree"].calls > 0);
  // One lookup per module, plus both original and edited blobs on each
  // side for line selection. Every logical request must be accounted for.
  assert.equal(s.blob.calls + s.hits, s["ls-tree"].calls + (policy === "intact" ? 4 * pairs : 0));
  if (reuse) {
    assert.equal(s.entries + s.bypass, s.blob.calls);
    assert.ok(s.entries > 0 && s.entries <= maxEntries && s.bytes > 0 && s.bytes <= maxBytes);
  } else assert.deepEqual([s.hits, s.entries, s.bytes, s.bypass], [0, 0, 0, 0]);
}

function counts(s) {
  const calls = Object.fromEntries(operations.map((op) => [op, s[op].calls]));
  return { calls, hits: s.hits, entries: s.entries, bytes: s.bytes, bypass: s.bypass };
}

export function summarizeBlobs({ setup, rounds }, pairs) {
  assert.deepEqual(rounds.map((round) => round.map((s) => s.arm)), orders);
  checkSample(setup, strategies.full, 0);
  const summary = {};
  const totals = {};
  for (const [arm, strategy] of Object.entries(strategies)) {
    const samples = rounds.map((r) => r.find((s) => s.arm === arm));
    const metrics = counts(samples[0]);
    for (const s of samples) {
      checkSample(s, strategy, pairs);
      assert.deepEqual(counts(s), metrics, "Read counts or retention changed between rounds");
      // Each of the two stable module graphs is executed twice on five
      // trees. The profiler also reads the four entry sources for tracing.
      assert.equal(s["ls-tree"].calls, (setup["ls-tree"].calls - 4) * 10);
    }
    totals[arm] = samples.map((s) => s.total);
    const readTimes = samples.map(reads);
    const git = Object.fromEntries(operations.map((op) => [op, distribution(samples.map((s) => s[op].ns))]));
    summary[arm] = { ...metrics, total: distribution(totals[arm]), planning: distribution(samples.map((s) => s.planning)),
      git, reads: distribution(readTimes), readFraction: sum(readTimes) / sum(totals[arm]) };
  }
  const reuse = {};
  for (const [original, cached] of [["full", "reuseFull"], ["selected", "reuseSelected"]]) {
    const before = summary[original], after = summary[cached];
    for (const op of operations.slice(1)) assert.equal(before.calls[op], after.calls[op]);
    assert.equal(before.calls.blob - after.calls.blob, after.hits);
    const { wins, medianSaving, warm, passesTime } = pairedSavings(totals[original], totals[cached], 0);
    reuse[original] = { wins, medianSaving, cumulative: warm, passes: after.hits > 0 && passesTime };
  }
  const selection = {
    fresh: pairedSavings(totals.full, totals.selected, setup.total),
    reused: pairedSavings(totals.reuseFull, totals.reuseSelected, setup.total)
  };
  return { summary, reuse, selection };
}

function compare(fixture, first, second) {
  const { catalogue, rows } = first;
  assert.deepEqual(second.catalogue, catalogue);
  assert.deepEqual(second.rows, rows);
  const { checks, mismatches } = controls(fixture, catalogue, rows, policies);
  const samples = [first, second].map(({ setup, rounds }) => ({ setup, rounds }));
  const summaries = samples.map((sample) => summarizeBlobs(sample, rows.length));
  for (const arm of Object.keys(strategies)) {
    const metrics = summaries.map(({ summary }) => summary[arm]);
    for (const key of ["calls", "hits", "entries", "bytes", "bypass"]) assert.deepEqual(metrics[0][key], metrics[1][key]);
  }
  const repeatable = {};
  for (const method of ["full", "selected"]) {
    repeatable[method] = !mismatches.length && summaries.every((s) => s.reuse[method].passes);
  }
  return { catalogue, rows, checks, samples, summaries, mismatches, repeatable };
}

export function blobReport(forward, reverse) {
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement session");
  const { projects, casesSha256 } = blobCases();
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  assert.equal(forward.results.length, projects.length);
  assert.equal(reverse.results.length, projects.length);
  const results = projects.map((fixture, i) => compare(fixture, forward.results[i], reverse.results.at(-i - 1)));
  return { version: 1, baselineRevision: "ad0ed00c2d166b19a87f6abac1e2e5270630c959", casesSha256,
    environment: forward.environment, unit: "ns", results, controlsPass: results.every((r) => !r.mismatches.length) };
}

export function replayBlobs({ environment, results }) {
  const session = (order, i) => {
    const projects = results.map(({ catalogue, rows, samples }) => {
      assert.equal(samples.length, 2);
      return { catalogue, rows, ...samples[i] };
    });
    return { order, environment, results: i ? projects.reverse() : projects };
  };
  return blobReport(session("forward", 0), session("reverse", 1));
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4, "Pass forward and reverse process outputs");
  const report = blobReport(...process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8"))));
  console.log(JSON.stringify(report, null, 2));
  if (!report.controlsPass) process.exitCode = 1;
}
