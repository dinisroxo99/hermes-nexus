import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { driftReport, passesDrift, scoreDrift } from "../scripts/benchmarks/check-draft-drift.mjs";
import { draftCases } from "../scripts/benchmarks/collect-draft-drift.mjs";
import { validTrial } from "../scripts/benchmarks/draft-drift-controls.mjs";

const read = () => JSON.parse(readFileSync(new URL("../docs/development/draft-drift-results.json", import.meta.url)));
const extract = (report) => Object.fromEntries(Object.entries(report.groups).map(([k, v]) => [k, v.results]));

test("rebuild both directions, every cohort control and the exact 20 previous observations", () => {
  const report = read();
  const inputs = extract(report);
  assert.deepEqual(driftReport(inputs), report);
  assert.equal(report.passes, true);
  for (const [name, group] of Object.entries(report.groups)) {
    assert.deepEqual(group.summary.failedControls, []);
    assert.deepEqual(group.summary.forward, group.summary.reverse);
    assert.equal(group.summary.forward.pairs, name === "replay" ? 20 : 24);
    for (const project of group.results) {
      for (const row of project.rows) {
        assert.deepEqual(row.git.forward, row.git.reverse);
        assert.equal(row.first.forward.paths, row.final.forward.paths);
        assert.equal(row.first.forward.initial, row.final.forward.initial);
        assert.equal(row.final.observed[0].commit, row.git.left);
        if (row.final.observed[1]) assert.equal(row.final.observed[1].commit, row.git.right);
      }
    }
  }
  inputs.replay[0].rows[0].git.left = "a".repeat(40);
  assert.throws(() => driftReport(inputs), assert.AssertionError);
});

test("rechecking the actual draft catches late and undisclosed edits in both real projects", () => {
  const { replay, challenge } = read().groups;
  for (const project of replay.results) {
    const hidden = project.rows.find((row) => row.id === "undisclosed");
    assert.deepEqual(hidden.final.inspection.newShared, hidden.git.forward.conflicts);
    assert.deepEqual(hidden.final.forward, { paths: false, initial: false, review: true });
  }
  for (const project of challenge.results) {
    const byId = Object.fromEntries(project.rows.map((row) => [row.id, row]));
    const late = byId["late-omission"];
    assert.equal(late.first.forward.review, false);
    assert.equal(late.final.forward.review, true);
    assert.deepEqual(late.final.inspection.newShared, late.git.forward.conflicts);
    assert.notEqual(late.first.observed[0].commit, late.git.left);
    assert.equal(byId["parent-shift"].final.inspection.right.state, "stale_parent");
    assert.equal(byId["no-snapshot"].final.observed[1], null);
    assert.equal(byId["moved-equal"].final.inspection.right.state, "content_changed");
    assert.equal(byId["moved-distant"].first.inspection.right.state, "content_changed");
    assert.equal(byId["omitted-clean"].final.forward.review, true);
    assert.equal(byId["omitted-clean"].git.forward.exit, 0);
    assert.equal(byId.unrelated.final.forward.review, false);
  }
});

test("corrupt control evidence invalidates approval even if headline scores stay fixed", () => {
  const report = read();
  const project = draftCases().challenge.projects[0];
  const probes = [
    ["parent-shift", (r) => { r.final.observed[1].parent = project.revision; }],
    ["stable-distant", (r) => { r.final.observed[0].commit = "b".repeat(40); }],
    ["late-omission", (r) => { r.final.inspection.newShared = []; }],
    ["revised-clean", (r) => { r.first.observed = structuredClone(r.final.observed); }],
    ["stable-equal", (r) => { r.git.reverse.exit = 1; }],
    ["stable-overlap", (r) => { r.prediction.reverse = { http: 409 }; }]
  ];
  for (const [id, mutate] of probes) {
    const inputs = structuredClone(extract(report));
    const { rows } = inputs.challenge[0];
    const index = rows.findIndex((row) => row.id === id);
    mutate(rows[index]);
    assert.equal(validTrial(rows[index], project, index), false);
    const invalid = driftReport(inputs);
    assert.equal(invalid.passes, false);
    assert.equal(invalid.groups.challenge.summary.failedControls[0].id, id);
    assert.deepEqual(invalid.groups.challenge.summary.forward, report.groups.challenge.summary.forward);
  }
});

test("the cost test uses new clean reviews and lost conflicts separately", () => {
  const r = read().groups.challenge;
  const score = scoreDrift(r.results.flatMap((p) => p.rows), "forward");
  assert.equal(score.vsInitial.recovered, 6);
  assert.equal(score.vsInitial.extraClean, 5);
  assert.equal(score.vsFirst.recovered, 3);
  assert.equal(score.vsPaths.extraClean, 2);
  assert.equal(score.vsPaths.avoidedClean, 2);
  const passes = () => passesDrift(score, "challenge");
  score.vsInitial.extraClean = 6;
  assert.equal(passes(), true);
  score.vsInitial.extraClean++;
  assert.equal(passes(), false);
  score.vsInitial.extraClean = 0;
  score.vsInitial.lost = 1;
  assert.equal(passes(), false);
  score.vsInitial.lost = 0;
  score.vsFirst.recovered = 0;
  assert.equal(passes(), false);
});
