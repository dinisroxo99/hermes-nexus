import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { treeListingBytes } from "../../tests/helpers/git-fixture.js";
import { treeEntryLimit } from "./contract-tree-reader.mjs";
import { orders, strategies } from "./measure-contract-trees.mjs";
import { distribution, pairedSavings } from "./timing-statistics.mjs";

// The checked predecessor contains the complete Git and contract evidence.
const baseline = readFileSync(new URL("../../docs/development/blob-results.json", import.meta.url));
const baselineSha256 = createHash("sha256").update(baseline).digest("hex");
assert.equal(baselineSha256, "ae43ede85a377c794fc76d095b00ae8b5102b6e935292d57bf3478decf330687");
const prior = JSON.parse(baseline);
assert.equal(prior.controlsPass, true);
const operations = ["ls-tree", "blob", "rev-parse", "write-tree"];

function count(n) {
  assert.ok(Number.isSafeInteger(n) && n >= 0);
}

function checkSample(s, reference, evidence) {
  const { indexed, reuse } = strategies[s.arm];
  const expected = reference.summaries[0].summary[reuse ? "reuseFull" : "full"];
  assert.equal(s.evidence, evidence, "Different clone, tree, path or module entry");
  for (const key of ["entries", "bytes", "hits", "bypass"]) assert.equal(s[key], expected[key]);
  const listing = s.listings;
  for (const key of ["calls", "ns", "invalid", "bytes", "entries", "served", "missing"]) count(listing[key]);
  assert.equal(listing.calls, indexed ? reference.rows.length * 5 : 0);
  assert.equal(listing.calls > 0, listing.ns > 0);
  const valid = listing.calls - listing.invalid;
  assert.ok(valid >= 0 && listing.entries >= valid && listing.entries <= valid * treeEntryLimit);
  assert.ok(listing.bytes >= listing.entries && listing.bytes <= valid * treeListingBytes);
  assert.ok(listing.served <= listing.entries && listing.missing <= s["ls-tree"].calls);
  if (indexed && !listing.invalid) assert.equal(listing.missing, s["ls-tree"].calls);
  if (!indexed) assert.equal(listing.missing, 0);
  count(s.total);
  count(s.planning);
  let gitTime = listing.ns;
  for (const op of operations) {
    count(s[op].calls);
    count(s[op].ns);
    assert.equal(s[op].calls > 0, s[op].ns > 0);
    assert.equal(s[op].calls + (op === "ls-tree" ? listing.served : 0), expected.calls[op]);
    gitTime += s[op].ns;
  }
  assert.ok(s.total > gitTime && s.planning < s.total);
}

function summarize({ setup, rounds }, reference, evidence) {
  assert.deepEqual(rounds.map((round) => round.map((s) => s.arm)), orders);
  count(setup.total);
  assert.ok(setup.total > 0);
  const summary = {};
  const totals = {};
  for (const arm of Object.keys(strategies)) {
    const samples = rounds.map((r) => r.find((s) => s.arm === arm));
    for (const sample of samples) checkSample(sample, reference, evidence);
    const dist = (fn) => distribution(samples.map(fn));
    totals[arm] = samples.map((s) => s.total);
    summary[arm] = {
      total: distribution(totals[arm]),
      lookup: dist((s) => s["ls-tree"].ns + s.listings.ns),
      physical: dist((s) => s["ls-tree"].calls + s.listings.calls),
      blobs: samples[0].blob.calls,
      fallbacks: strategies[arm].indexed ? samples.reduce((n, s) => n + s["ls-tree"].calls, 0) : 0
    };
  }
  const comparisons = {};
  for (const [mode, before, after] of [
    ["fresh", "individual", "listed"], ["reuse", "individualReuse", "listedReuse"]
  ]) {
    const { wins, medianSaving, warm, passesTime } = pairedSavings(totals[before], totals[after], 0);
    const fewer = summary[after].physical.p95 < summary[before].physical.median;
    const baselineTime = totals[before].reduce((a, b) => a + b);
    comparisons[mode] = { wins, medianSaving, cumulative: warm, fraction: warm.at(-1) / baselineTime,
      passes: fewer && passesTime };
  }
  return { summary, comparisons };
}

function compare(reference, sessions) {
  const samples = sessions.map(({ catalogue, rows, setup, rounds }) => {
    assert.deepEqual(catalogue, reference.catalogue, "Original coverage or revision changed");
    assert.deepEqual(rows, reference.rows, "Git inputs, decisions or results changed");
    return { setup, rounds };
  });
  const evidence = samples[0].rounds[0][0].evidence;
  assert.match(evidence, /^[0-9a-f]{64}$/);
  const summaries = samples.map((s) => summarize(s, reference, evidence));
  const repeatable = {};
  for (const mode of ["fresh", "reuse"]) repeatable[mode] = summaries.every((s) => s.comparisons[mode].passes);
  const { project, revision } = reference.catalogue;
  return { project, revision, evidence, samples, summaries, repeatable };
}

export function treeReport(forward, reverse) {
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement session");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  for (const s of [forward, reverse]) assert.equal(s.results.length, prior.results.length);
  const results = prior.results.map((reference, i) =>
    compare(reference, [forward.results[i], reverse.results.at(-i - 1)]));
  return { version: 1, baselineRevision: "871da0d78dec2bba717fdf4e332a56bc7d912213", baselineSha256,
    environment: forward.environment, unit: "ns", results, controlsPass: true };
}

export function replayTrees({ environment, results }) {
  const session = (order, i) => {
    const projects = results.map(({ project, revision, samples }, j) => {
      const { catalogue, rows } = prior.results[j];
      assert.deepEqual([project, revision], [catalogue.project, catalogue.revision]);
      assert.equal(samples.length, 2);
      return { catalogue, rows, ...samples[i] };
    });
    return { order, environment, results: i ? projects.reverse() : projects };
  };
  return treeReport(session("forward", 0), session("reverse", 1));
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4, "Pass forward and reverse process outputs");
  const report = treeReport(...process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8"))));
  console.log(JSON.stringify(report, null, 2));
}
