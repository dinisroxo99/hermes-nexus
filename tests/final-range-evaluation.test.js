import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { finalRangeReport, passesFinalRanges, scoreFinalRanges } from "../scripts/benchmarks/check-final-ranges.mjs";

const read = () => JSON.parse(readFileSync(new URL("../docs/development/final-range-results.json", import.meta.url)));
const extract = (report) => Object.fromEntries(Object.entries(report.groups).map(([k, v]) => [k, v.results]));

test("rebuild all scores in both directions and require every prior draft observation to match", () => {
  const report = read();
  const inputs = extract(report);
  assert.deepEqual(finalRangeReport(inputs), report);
  assert.equal(report.passes, true);
  for (const [name, group] of Object.entries(report.groups)) {
    const { summary } = group;
    assert.deepEqual(summary.failedControls, []);
    assert.deepEqual(summary.forward, summary.reverse);
    assert.equal(summary.forward.pairs, name === "replay" ? 20 : 24);
    for (const { forward, reverse } of summary.byProject) {
      assert.deepEqual(forward, reverse);
      assert.equal(forward.hunks.lost + forward.hunks.added + forward.hunks.changedSerialization, 0);
      assert.equal(forward.envelope.lost + forward.envelope.added + forward.envelope.changedSerialization, 0);
    }
    for (const row of group.results.flatMap((project) => project.rows)) {
      assert.deepEqual(row.ranges.forward, row.ranges.reverse);
      assert.equal(row.ranges.forward.control, row.final.forward.review);
      assert.deepEqual(row.git.forward, row.git.reverse);
    }
  }
  const first = inputs.challenge[0].rows[0].final.forward;
  first.review = !first.review;
  assert.throws(() => finalRangeReport(inputs), assert.AssertionError);
});

test("separating actual hunks improves the fresh set while repeated lines and boundary edits retain review", () => {
  for (const { rows } of read().groups.fresh.results) {
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
    assert.deepEqual(byId.interleaved.ranges.forward, { control: true, envelope: true, hunks: false });
    assert.equal(byId.repeated.ranges.files[0].relation, "ambiguous");
    assert.equal(byId.repeated.ranges.forward.hunks, true);
    for (const id of ["adjacent", "insert-boundary", "delete-boundary", "same-insertion", "multi-contact"]) {
      assert.equal(byId[id].ranges.files[0].relation, "contact");
      assert.equal(byId[id].ranges.forward.hunks, true);
      assert.equal(byId[id].git.forward.exit, 1);
    }
    for (const id of ["insert-gap", "delete-gap", "identical"]) {
      assert.equal(byId[id].ranges.forward.hunks, false);
      assert.equal(byId[id].git.forward.exit, 0);
    }
  }
});

test("invalid receipts, ranges and failed optional reads cannot pass on aggregate scores", () => {
  const report = read();
  for (const change of [
    (r) => { r.ranges.files[0].left = [[4, 2]]; },
    (r) => { r.ranges.files[0].path = "src/wrong.js"; },
    (r) => { r.ranges.files[0].relation = "separated"; },
    (r) => { r.ranges.reverse.hunks = true; },
    (r) => { r.ranges.state = "read_failed"; },
    (r) => { r.final.observed[0].commit = "d".repeat(40); }
  ]) {
    const inputs = structuredClone(extract(report));
    const { project, rows } = inputs.fresh[0];
    change(rows[0]);
    const invalid = finalRangeReport(inputs);
    assert.deepEqual(invalid.groups.fresh.summary.failedControls, [{ project, id: rows[0].id }]);
    for (const policy of ["control", "envelope", "hunks"]) {
      assert.deepEqual(invalid.groups.fresh.summary.forward[policy], report.groups.fresh.summary.forward[policy]);
    }
    assert.equal(invalid.passes, false);
  }
});

test("lost detections or a tie against the enclosing interval block the fresh decision", () => {
  const rows = read().groups.fresh.results.flatMap((p) => p.rows);
  const score = () => scoreFinalRanges(rows, "forward");
  assert.equal(passesFinalRanges(score(), "fresh"), true);
  const tied = score();
  tied.hunks.fp = tied.envelope.fp;
  assert.equal(passesFinalRanges(tied, "fresh"), false);
  const conflict = rows.find((row) => row.git.forward.exit && row.ranges.forward.hunks);
  conflict.ranges.forward.hunks = false;
  assert.equal(score().hunks.lost, 1);
  assert.equal(passesFinalRanges(score(), "fresh"), false);
  assert.equal(passesFinalRanges(scoreFinalRanges(rows, "reverse"), "fresh"), true);
});
