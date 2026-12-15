import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { affectedLines, affectedSuites, changeSets, chooseSuite, coverageRecord }
  from "../scripts/benchmarks/coverage-fallback.mjs";
import { fallbackCases, fallbackReport } from "../scripts/benchmarks/check-coverage-fallback.mjs";
import { evaluatePolicy, planChecks, scenarios, subsets } from "../scripts/benchmarks/fallback-score.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/fallback-results.json", import.meta.url)));
const fixtures = fallbackCases();

test("the changed lines include both edges of an insertion and both ends of a move", () => {
  const base = "a\nb\nc\nd\ne\n";
  assert.deepEqual(affectedLines(base, "a\nb\nnew\nmore\nc\nd\ne\n"), [2, 3]);
  assert.deepEqual(affectedLines(base, "a\nc\nd\nb\ne\n"), [2, 4, 5]);
  assert.deepEqual(affectedLines(base, "a\nb\nchanged\nd\ne\n"), [3]);
  assert.deepEqual(affectedLines(base, "a\nd\ne\n"), [2, 3]);
  assert.equal(affectedLines(base, "start\n" + base), null);
  assert.equal(affectedLines(base, base + "end\n"), null);
  assert.equal(affectedLines("a\na\n", "a\n"), null);
  assert.equal(affectedLines(base, base), null);
});

test("unreadable blobs require fallback while unbound receipts invalidate the comparison", () => {
  const row = data.results[0].rows[0];
  const { left, right } = row.git;
  const { trusted, index } = fixtures[0];
  const observed = [left, right].map((commit, i) => ({ commit, files: row.sides[i], parent: trusted.revision }));
  const read = () => changeSets({ readBlob() { throw Error("offline"); } }, { left, right }, observed, trusted.revision);
  const sides = read();
  assert.ok(sides.flat().every((file) => file.lines === null));
  const result = chooseSuite(index.deviation, coverageRecord(trusted, "deviation"), sides, true);
  assert.equal(result.reason, "source");
  assert.deepEqual(result.names, index.deviation.names);
  observed[1].commit = left;
  assert.throws(read, /Unbound/);
});

test("missing profiles use the full suite, missing executables stay unknown", () => {
  const { trusted, index } = fixtures[0];
  const { sides } = data.results[0].rows[0];
  const original = coverageRecord(trusted, "deviation");
  assert.deepEqual(chooseSuite(null, original, sides, true), { state: "unknown", names: [] });
  assert.equal(chooseSuite(index.deviation, null, sides, true).state, "fallback");
  assert.deepEqual(affectedSuites(index, [[{ path: "other.js" }], ...sides]), []);
  for (const change of [
    (s) => { s.project = "unrelated"; },
    (s) => { s.tree = "0".repeat(40); },
    (s) => { s.revision = "0".repeat(40); },
    (s) => { delete s.hits.missing; },
    (s) => { s.hits.missing["src/deviation.js"] = []; },
    (s) => { s.sources["src/variance.js"] = "0".repeat(40); }
  ]) {
    const record = structuredClone(original);
    change(record);
    const choice = chooseSuite(index.deviation, record, sides, true);
    assert.equal(choice.state, "fallback");
    assert.deepEqual(choice.names, index.deviation.names);
  }
});

test("verified fallback is local to the damaged suite even with task order reversed", () => {
  for (const [i, fixture] of fixtures.entries()) {
    const { index, trusted, omit } = fixture;
    const row = data.results[i].rows.find((item) => item.id === "multi-second");
    const reversed = planChecks(index, trusted, [...row.sides].reverse(), { omit, other: row.git.left });
    assert.deepEqual(row.plan, reversed);
    const [first, second] = Object.values(row.plan);
    for (const s of ["partial", "emptied"]) {
      assert.deepEqual(first[s], first.intact);
      assert.equal(second[s].verified.reason, "integrity");
      assert.deepEqual(second[s].verified.names, second.full);
      assert.equal(evaluatePolicy(row, s, "verified").outcome, "interaction");
      assert.equal(evaluatePolicy(row, s, "plain").outcome, "compatible");
    }
  }
});

test("rebuild every policy and reproduce the frozen control classifications", () => {
  assert.deepEqual(fallbackReport(data.results), data);
  assert.equal(data.passes, true);
  assert.deepEqual(data.mismatches, []);
  const s = data.summary;
  assert.deepEqual([s.pairs, s.clean, s.textual, s.compatible, s.left, s.right, s.profiling], [26, 24, 2, 6, 4, 6, 28]);
  assert.equal(s.full.checks, 238);
  const expected = { intact: [216, 0], stale: [238, 34], partial: [232, 24], emptied: [232, 24] };
  for (const scenario of scenarios) {
    const { verified, plain } = s[scenario];
    const [checks, fallbacks] = expected[scenario];
    assert.deepEqual(verified, { checks, executions: checks * 5, fallbacks,
      interactions: 8, missed: 0, falseInteractions: 0, lostIsolated: 0 });
    if (["intact", "stale"].includes(scenario)) assert.deepEqual(plain, verified);
    else assert.deepEqual([plain.checks, plain.interactions, plain.missed], [192, 3, 5]);
  }
});

test("one failure in either task takes priority over an interaction in the other suite", () => {
  const row = structuredClone(data.results[0].rows.find((item) => item.id === "multi-first"));
  const [a, b] = Object.keys(row.contracts);
  assert.equal(evaluatePolicy(row).outcome, "interaction");
  const check = (name, stage) => { row.contracts[name].runs[stage].results[row.plan[name].full[0]] = false; };
  check(b, "left");
  assert.equal(evaluatePolicy(row).outcome, "left");
  check(a, "right");
  assert.equal(evaluatePolicy(row).outcome, "both");
});

test("reject altered profile decisions, missing runs, incomplete path sets and direction disagreement", () => {
  const mixed = structuredClone(data.results);
  const multiple = mixed[0].rows.find((row) => row.id === "multi-control");
  multiple.contracts.deviation.runs.left.tree = multiple.contracts.deviation.runs.base.tree;
  assert.throws(() => fallbackReport(mixed), /same trees/);
  for (const change of [
    (r) => { r.sides[1] = []; },
    (r) => { r.plan.deviation.partial.verified.names.pop(); },
    (r) => { r.plan.deviation.emptied.verified.reason = "none"; },
    (r) => { r.contracts.deviation.executed = []; },
    (r) => { r.contracts.deviation.runs.base.results.constant = false; },
    (r) => { r.contracts.deviation.runs.reverse.results.missing = true; },
    (r) => { r.git.reverse.tree = "0".repeat(40); },
    (r) => { r.reference = "compatible"; }
  ]) {
    const copy = structuredClone(data.results);
    change(copy[0].rows[0]);
    assert.throws(() => fallbackReport(copy));
  }
  for (const row of data.results.flatMap((p) => p.rows)) {
    for (const suite of Object.values(row.plan)) {
      const sets = subsets(suite);
      assert.equal(sets.length, new Set(sets.map((names) => names.join(","))).size);
      assert.ok(sets.every((set) => set.length && set.length < suite.full.length));
    }
  }
});
