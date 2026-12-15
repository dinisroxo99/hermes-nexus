import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadCases } from "../scripts/benchmarks/check-task-conflicts.mjs";
import { scorePairs, scoreProjects } from "../scripts/benchmarks/conflict-score.mjs";

const { projects, casesSha256 } = loadCases();
const report = (name) => JSON.parse(readFileSync(
  new URL("../docs/development/task-conflict-" + name + ".json", import.meta.url)
));
const primary = report("results");
const diagnosis = report("scopes");
const extra = report("d3-128k");
const rows = primary.results.flatMap((project) => project.rows);

test("per-project metrics preserve both task orders and keep the larger budget separate", () => {
  const summary = report("summary");
  assert.equal(summary.casesSha256, casesSha256);
  assert.deepEqual(summary.primary, scoreProjects(primary));
  assert.deepEqual(summary.supplementary, scoreProjects(extra));
  const studies = [...summary.primary, ...summary.supplementary];
  assert.deepEqual(studies.map((s) => s.forward.serializeVsMerge.tp), [1, 4, 4]);
  assert.deepEqual(studies.map((s) => s.forward.serializeVsMerge.fp), [0, 4, 3]);
  assert.deepEqual(studies.map((s) => s.forward.conflictsAmongAbstentions), [4, 1, 1]);
  assert.ok(studies.every((s) => s.predictionDifferences === 0 && s.mergeDifferences === 0));
});

test("each input pair retains its independently labelled scope, two branch commits and both real merge outcomes", () => {
  for (const data of [primary, diagnosis, extra]) {
    assert.equal(data.casesSha256, casesSha256);
    assert.equal(data.version, 1);
    assert.equal(data.results.length, data === extra ? 1 : 2);
    for (const [i, result] of data.results.entries()) {
      assert.equal(result.project, projects[i].project);
      assert.equal(result.revision, projects[i].revision);
      assert.deepEqual(result.rows.map((row) => row.id), projects[i].pairs.map(([id]) => id));
    }
  }
  assert.equal(primary.compactBytes, undefined);
  assert.equal(extra.compactBytes, 131072);
  for (const [i, project] of primary.results.entries()) {
    const { edits, pairs } = projects[i];
    for (const [j, row] of project.rows.entries()) {
      const [, kind, ...tasks] = pairs[j];
      assert.equal(row.kind, kind);
      const paths = tasks.map((ids) => ids.map((id) => edits[id][0]).sort());
      assert.deepEqual(row.paths, paths);
      assert.deepEqual(row.shared, paths[0].filter((path) => paths[1].includes(path)));
      const { left, right, forward, reverse } = row.git;
      assert.match(left, /^[a-f0-9]{40}$/);
      assert.match(right, /^[a-f0-9]{40}$/);
      assert.notEqual(left, right);
      assert.deepEqual(forward, reverse);
      assert.deepEqual(forward.conflicts, kind === "competing" ? row.shared : []);
      assert.equal(forward.exit, Number(forward.conflicts.length > 0));
      if (forward.exit) assert.equal(forward.tree, null);
      else assert.match(forward.tree, /^[a-f0-9]{40}$/);
      if (i === 0) assert.deepEqual(extra.results[0].rows[j].git, row.git);
    }
  }
});

test("primary scores include abstentions and distinguish a dependency warning from a merge alert", () => {
  assert.equal(rows.length, 32);
  assert.equal(rows.filter((row) => row.shared.length > 0).length, 18);
  const counts = { serialize: 0, revalidate: 0, reobserve: 0 };
  for (const { prediction, paths, shared } of rows) {
    assert.equal(prediction.reverse, "same");
    const result = prediction.forward;
    assert.equal(result.http, 200);
    assert.equal(result.truncated, false);
    assert.equal(result.totalOverlaps, result.overlaps.length);
    counts[result.recommendedAction]++;
    if (result.severity === "high") {
      assert.deepEqual(result.overlaps.map((item) => item.path), shared);
      assert.ok(result.overlaps.every((item) => item.categories.join() === "write,write"));
    } else if (result.severity === "warning") {
      const [edge] = result.overlaps;
      assert.equal(edge.dependency.originPath, paths[0][0]);
      assert.equal(edge.path, paths[1][0]);
      assert.deepEqual(edge.dependency.citations.map((c) => c.minimumDistance), [1, 1]);
    } else {
      assert.equal(result.severity, null);
      assert.equal(result.status, "not_evaluated");
      assert.ok(result.reasons.length);
    }
  }
  assert.deepEqual(counts, { serialize: 9, revalidate: 4, reobserve: 19 });
  for (const direction of ["forward", "reverse"]) {
    assert.deepEqual(primary.summary[direction], scorePairs(rows, direction));
    assert.deepEqual(extra.summary[direction], scorePairs(extra.results[0].rows, direction));
  }
  const metrics = primary.summary.forward;
  assert.equal(metrics.conflictsAmongAbstentions, 5);
  assert.deepEqual(metrics.serializeVsMerge, {
    tp: 5, fp: 4, fn: 5, tn: 18, precision: 5 / 9, recall: 0.5, f1: 10 / 19, accuracy: 23 / 32
  });
  assert.equal(metrics.sharedPathsVsMerge.precision, 10 / 18);
  assert.equal(metrics.sharedPathsVsMerge.recall, 1);
  assert.equal(metrics.inclusiveVsMerge.precision, 5 / 13);
});

test("diagnostic scope observations account for every rejected or unevaluated side without replacing the forecast", () => {
  for (const [i, project] of diagnosis.results.entries()) {
    for (const [j, { scopes }] of project.rows.entries()) {
      const { reasons } = primary.results[i].rows[j].prediction.forward;
      assert.equal(scopes.length, 2);
      for (const status of ["rejected", "not_evaluated"]) {
        assert.equal(scopes.some((scope) => scope.status === status), reasons.includes("scope_" + status));
      }
      for (const scope of scopes) {
        if (scope.status === "rejected") assert.ok(scope.reasons.includes("scope_budget_exceeded"));
        if (scope.status === "not_evaluated") assert.ok(scope.reasons.includes("impact_not_evaluated"));
      }
    }
  }
});
