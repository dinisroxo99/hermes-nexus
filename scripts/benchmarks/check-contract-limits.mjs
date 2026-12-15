import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { maxBytes, maxEntries } from "./contract-blob-reader.mjs";
import { arms, limitCases, orders, referenceSha256, verifyReference } from "./contract-limit-cases.mjs";
import { distribution } from "./timing-statistics.mjs";

const operations = ["ls-tree", "blob", "rev-parse", "write-tree"];
const comparisons = {
  listedVsIndividual: ["individual", "listed"],
  onceVsIndividual: ["individual", "once"],
  onceVsListed: ["listed", "once"]
};

function count(n) {
  assert.ok(Number.isSafeInteger(n) && n >= 0);
}

function checkSample(spec, shape, s, baseline) {
  const { arm, listings, overflow } = s;
  assert.equal(s.evidence, baseline.evidence, "Changed clone, tree, path or source");
  assert.match(s.evidence, /^[a-f0-9]{64}$/);
  for (const key of ["entries", "bytes", "hits", "bypass"]) {
    count(s[key]);
    assert.equal(s[key], baseline[key]);
  }
  assert.ok(s.bytes > 0 && s.bytes <= maxBytes && s.entries > 0 && s.entries <= maxEntries);
  assert.equal(s.bypass, 0);
  assert.equal(s.blob.calls, s.entries);
  assert.equal(s["rev-parse"].calls, 6);
  assert.equal(s["write-tree"].calls, 4);
  const paths = s.blob.calls + s.hits;
  assert.ok(paths >= 20 && paths % 10 === 0);
  const skipped = arm === "once" && spec.over ? 5 : 0;
  const attempts = arm === "individual" ? 0 : 10 - skipped;
  const rejected = spec.over ? attempts : 0;
  assert.deepEqual(overflow, {
    bytes: spec.dimension === "bytes" ? rejected : 0,
    entries: spec.dimension === "entries" ? rejected : 0,
    skipped
  });
  assert.equal(listings.calls, attempts);
  assert.equal(listings.invalid, rejected);
  assert.equal(listings.missing, 0);
  assert.equal(listings.bytes, (attempts - rejected) * shape.bytes);
  assert.equal(listings.entries, (attempts - rejected) * shape.entries);
  assert.equal(listings.served, attempts > rejected ? paths : 0);
  assert.equal(s["ls-tree"].calls, paths - listings.served);
  count(s.total);
  let gitTime = 0;
  for (const counter of [listings, ...operations.map((key) => s[key])]) {
    count(counter.calls);
    count(counter.ns);
    assert.equal(counter.calls > 0, counter.ns > 0);
    gitTime += counter.ns;
  }
  assert.ok(s.total > gitTime);
}

export function paired(before, after) {
  assert.equal(before.length, orders.length);
  assert.equal(after.length, orders.length);
  const differences = before.map((n, i) => n - after[i]);
  const wins = differences.filter((n) => n > 0).length;
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const saving = sum(differences);
  return { wins, medianSaving: distribution(differences).median, saving, fraction: saving / sum(before),
    passes: wins >= 5 && saving > 0 };
}

function summarize(spec, shape, rounds, baseline) {
  assert.deepEqual(rounds.map((r) => r.map((s) => s.arm)), orders);
  const times = {};
  const metrics = {};
  for (const arm of arms) {
    const samples = rounds.map((r) => r.find((s) => s.arm === arm));
    for (const sample of samples) checkSample(spec, shape, sample, baseline);
    times[arm] = samples.map((s) => s.total);
    const first = samples[0];
    metrics[arm] = {
      total: distribution(times[arm]),
      lookup: distribution(samples.map((s) => s.listings.ns + s["ls-tree"].ns)),
      queries: first["ls-tree"].calls, attempts: first.listings.calls, skipped: first.overflow.skipped,
      blobs: first.blob.calls
    };
  }
  const results = {};
  for (const [name, [a, b]] of Object.entries(comparisons)) results[name] = paired(times[a], times[b]);
  return { metrics, results };
}

function compare(spec, first, second) {
  const { id, reference } = first;
  assert.deepEqual([id, second.id], [spec.id, spec.id]);
  assert.deepEqual(second.reference, reference);
  verifyReference(spec, reference);
  const samples = [first.rounds, second.rounds];
  const baseline = first.rounds[0][0];
  const summaries = samples.map((rounds) => summarize(spec, reference.shapes[0], rounds, baseline));
  const repeatable = {};
  for (const name of Object.keys(comparisons)) repeatable[name] = summaries.every((s) => s.results[name].passes);
  return { id, reference, samples, summaries, repeatable };
}

export function limitReport(forward, reverse) {
  const cases = limitCases();
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement session");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  for (const s of [forward, reverse]) assert.equal(s.results.length, cases.length);
  const results = cases.map((spec, i) => compare(spec, forward.results[i], reverse.results.at(-i - 1)));
  return { version: 1, baselineRevision: "bdb45db8c8ffcaeaf33be767486d4c6def66c124", referenceSha256,
    environment: forward.environment, unit: "ns", results, controlsPass: true };
}

export function replayLimits({ environment, results }) {
  const session = (order, i) => {
    const raw = results.map(({ id, reference, samples }) => {
      assert.equal(samples.length, 2);
      return { id, reference, rounds: samples[i] };
    });
    return { order, environment, results: i ? raw.reverse() : raw };
  };
  return limitReport(session("forward", 0), session("reverse", 1));
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4, "Pass forward and reverse process outputs");
  const report = limitReport(...process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8"))));
  console.log(JSON.stringify(report, null, 1));
}
