import test from "node:test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { covered } from "../scripts/benchmarks/selection-coverage.mjs";
import { blobId, changePoints, selectChecks } from "../scripts/benchmarks/select-merge-checks.mjs";
import { selectionCases, selectionReport } from "../scripts/benchmarks/check-merge-selection.mjs";
import { outcomes, scoreSelection } from "../scripts/benchmarks/selection-score.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/selection-results.json", import.meta.url)));
const revision = "a".repeat(40);
const path = "src/demo.js";
const before = blobId("one\ntwo\nthree\n");
const points = [1, 3].map((line) => ({ path, before, line }));
const suite = { sources: { [path]: before }, hits: {
  first: { [path]: [1] }, none: { [path]: [2] }, last: { [path]: [3] }, all: { [path]: [1, 2, 3] }
} };
const catalogue = { revision, suites: { demo: suite } };

test("V8 offsets use the innermost matching block with exclusive ends", () => {
  const block = (startOffset, endOffset, count) => ({ startOffset, endOffset, count });
  const functions = [
    { ranges: [block(0, 20, 1), block(2, 8, 0), block(12, 16, 0)] },
    { ranges: [block(3, 5, 1)] }
  ];
  for (const i of [0, 1, 3, 4, 8, 11, 16, 19]) assert.equal(covered(functions, i), true);
  for (const i of [2, 5, 7, 12, 15, 20]) assert.equal(covered(functions, i), false);
  assert.equal(covered([], 0), false);
});

test("one verified replacement per task becomes a one-based change point", () => {
  const bytes = ["one\ntwo\nthree\n", "π\ntwo\nthree\n", "one\ntwo\n🚀\n"];
  const blobs = new Map(bytes.map((s) => [blobId(s), Buffer.from(s)]));
  const f = { readBlob: (id) => blobs.get(id) };
  const drafts = { left: "b".repeat(40), right: "c".repeat(40) };
  const receipts = [drafts.left, drafts.right].map((commit, i) => ({
    parent: revision, commit, files: [{ path, before, after: blobId(bytes[i + 1]) }]
  }));
  const read = () => changePoints(f, drafts, receipts, revision);
  assert.deepEqual(read(), points);
  for (const text of ["", "one\ntwo\n", "new\ntwo\nchanged\n", bytes[0], "  \ntwo\nthree\n", "x\0\ntwo\nthree\n"]) {
    blobs.set(blobId(text), Buffer.from(text));
    receipts[0].files[0].after = blobId(text);
    assert.ok(read().includes(null));
  }
  receipts[0].files[0].after = blobId(bytes[1]);
  blobs.set(before, Buffer.from("tampered"));
  assert.ok(read().includes(null));
  blobs.set(before, Buffer.from(bytes[0]));
  assert.ok(changePoints(f, drafts, receipts.reverse(), revision).every((p) => p === null));
  assert.ok(changePoints({ readBlob() { throw Error("offline"); } }, drafts, receipts.reverse(), revision).includes(null));
});

test("the two selectors retain different checks without accepting one-sided evidence", () => {
  const choose = (hits) => selectChecks({ revision, suites: { demo: { ...suite, hits } } }, revision, points);
  const picked = choose(suite.hits);
  assert.deepEqual(picked.either.names, ["first", "last", "all"]);
  assert.deepEqual(picked.both.names, ["all"]);
  assert.deepEqual(picked, selectChecks(catalogue, revision, [...points].reverse()));
  const { first, last } = suite.hits;
  assert.equal(choose({ first, last }).both.state, "unknown");
  assert.deepEqual(choose({ first, last }).either.names, ["first", "last"]);
  assert.equal(choose({ first }).either.state, "unknown");
});

test("ambiguous, stale and incomplete evidence never yields an empty pass", () => {
  for (const decision of [
    selectChecks(null, revision, points),
    selectChecks(catalogue, "0".repeat(40), points),
    selectChecks(catalogue, revision, [null, points[1]]),
    selectChecks(catalogue, revision, [points[0], { ...points[1], before: "0".repeat(40) }]),
    selectChecks({ revision, suites: { first: suite, last: suite } }, revision, points),
    selectChecks({ revision, suites: { demo: { ...suite, hits: { empty: {} } } } }, revision, points)
  ]) {
    for (const key of ["either", "both"]) {
      assert.equal(decision[key].state, "unknown");
      assert.deepEqual(decision[key].names, []);
    }
  }
});

test("real branch coverage is reset between checks and bound to the pinned source tree", () => {
  const helper = fileURLToPath(new URL("./helpers/selection-profile.mjs", import.meta.url));
  execFileSync(process.execPath, ["--experimental-vm-modules", helper], { timeout: 30000 });
});

test("replay every selection without predictions, case labels or Git outcomes", () => {
  const { projects } = selectionCases();
  assert.equal(projects.length, 2);
  assert.deepEqual(selectionReport(data.results), data);
  assert.equal(data.controlsPass, true);
  for (const { catalogue: source, rows } of data.results) {
    for (const row of rows) {
      assert.equal(row.withheld, "unknown");
      const decision = selectChecks(source, source.revision, row.points);
      assert.deepEqual(selectChecks(source, source.revision, [...row.points].reverse()), decision);
      for (const policy of ["either", "both"]) {
        assert.deepEqual(row.choices[policy], decision[policy]);
        assert.equal(selectChecks({ ...source, suites: {} }, source.revision, row.points)[policy].state, "unknown");
      }
      assert.deepEqual(row.outcomes, outcomes(row));
    }
  }
});

test("cost includes profiling once per project, isolated edits and zero executions for textual conflicts", () => {
  const rows = data.results.flatMap((item) => item.rows);
  const s = scoreSelection(rows, 40);
  assert.deepEqual(s, data.summary);
  assert.deepEqual([s.pairs, s.clean, s.textual, s.compatible, s.withheld.unknown], [20, 18, 2, 6, 20]);
  assert.deepEqual(s.structural, { reviews: 18, compatibleFlagged: 6 });
  const counts = (p) => [p.checks, p.executions, p.total, p.interactions, p.isolated, p.falseInteractions, p.unknown];
  assert.deepEqual(counts(s.full), [120, 600, 600, 6, 6, 0, 0]);
  assert.deepEqual(counts(s.either), [96, 480, 520, 6, 6, 0, 0]);
  assert.deepEqual(counts(s.both), [57, 285, 325, 5, 5, 0, 0]);
  assert.equal(s.either.meetsCriteria, true);
  assert.equal(s.both.meetsCriteria, false);
  assert.deepEqual(rows.filter((r) => r.full && r.outcomes.full !== r.outcomes.both).map((r) => r.id),
    ["deviation-pair", "deviation-single"]);
});

test("unknown evidence cannot be scored as a compatible pair or an accepted policy", () => {
  const row = structuredClone(data.results[0].rows[0]);
  row.choices.either = { state: "unknown", names: [] };
  row.outcomes = outcomes(row);
  assert.equal(row.outcomes.either, "unknown");
  const { either } = scoreSelection([row], 1);
  assert.equal(either.checks, 0);
  assert.equal(either.unknown, 1);
  assert.equal(either.missed, 1);
  assert.equal(either.meetsCriteria, false);
});

test("reject a partial catalogue, divergent results and altered counts", () => {
  for (const mutate of [
    (item) => { delete item.catalogue.suites.greatest.hits.empty; },
    (item) => { item.rows[0].choices.either.names.pop(); },
    (item) => { item.rows[0].full.reverse.results.empty = false; },
    (item) => { item.rows[0].outcomes.both = "compatible"; },
    (item) => { item.rows[0].checked = false; },
    (item) => { item.profiling--; },
    (item) => { item.summary.full.total++; },
    (item) => { item.rows.pop(); }
  ]) {
    const changed = structuredClone(data.results);
    mutate(changed[0]);
    assert.throws(() => selectionReport(changed));
  }
});
