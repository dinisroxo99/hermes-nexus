import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { distinctParent, rangeCases } from "../scripts/benchmarks/collect-edit-ranges.mjs";
import { mergeBothWays, prepareCases } from "../scripts/benchmarks/conflict-git.mjs";
import { rangeReport, scoreRanges } from "../scripts/benchmarks/check-edit-ranges.mjs";
import { gitFixture } from "./helpers/git-fixture.js";

const read = () => JSON.parse(readFileSync(new URL("../docs/development/edit-range-results.json", import.meta.url)));
const observations = (report) => Object.fromEntries(Object.entries(report.groups).map(([k, v]) => [k, v.results]));

test("the alternate parent is used by a real Git merge on the original common ancestor", (t) => {
  const f = gitFixture(t);
  const path = "src/example.js";
  f.write(path, "export const x = 1;\n");
  const base = f.commit();
  f.git(["branch", "codex/base"]);
  const parent = distinctParent(f);
  const edits = { a: [path, "x = 1", "x = 2"], b: [path, "x = 1", "x = 3"] };
  const [pair] = prepareCases(f, { edits, pairs: [["diverged", "competing", ["a"], ["b"]]] });
  const result = mergeBothWays(f, pair, parent);
  assert.notEqual(parent, base);
  assert.deepEqual(result.forward, { exit: 1, conflicts: [path], tree: null });
  assert.deepEqual(result.reverse, result.forward);
  assert.equal(f.git(["rev-parse", "HEAD"]), base);
  assert.deepEqual(f.git(["status", "--porcelain"]), "");
});

test("rebuild every score and verify both stored baseline groups against the previous study", () => {
  const report = read();
  const inputs = observations(report);
  const cases = rangeCases();
  assert.deepEqual(rangeReport(inputs), report);
  assert.deepEqual(Object.values(report.groups).map((g) => g.summary.forward.pairs), [32, 16, 20]);
  for (const [name, group] of Object.entries(report.groups)) {
    assert.equal(group.summary.disagreements, 0);
    assert.deepEqual(group.summary.forward, group.summary.reverse);
    assert.equal(group.summary.forward.changedSerialization, 0);
    assert.equal(group.summary.forward.errors, 0);
    for (const [i, { rows }] of group.results.entries()) {
      const fixture = cases[name].projects[i];
      for (const [j, row] of rows.entries()) {
        const [id, kind, a, b] = fixture.pairs[j];
        const paths = (keys) => keys.map((key) => fixture.edits[key][0]).sort();
        assert.equal(row.id, id);
        assert.equal(row.kind, kind);
        assert.deepEqual(row.actualPaths ?? row.paths, [paths(a), paths(b)]);
        assert.deepEqual(row.shared, row.paths[0].filter((path) => row.paths[1].includes(path)));
        assert.equal(row.prediction.reverse, "same");
        assert.deepEqual(row.git.forward, row.git.reverse);
        assert.equal(row.git.forward.exit, Number(row.git.forward.conflicts.length > 0));
      }
    }
  }
  inputs.replay[0].rows[0].prediction.forward.http = 500;
  assert.throws(() => rangeReport(inputs), assert.AssertionError);
});

test("all fresh controls preserve the baseline including an undisclosed competing change", () => {
  const reasons = { absent: "absent", outdated: "stale", partial: "incomplete",
    undisclosed: "no_shared_path", diverged: "different_base" };
  for (const { revision, rows } of read().groups.fresh.results) {
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
    for (const [id, reason] of Object.entries(reasons)) {
      const row = byId[id];
      assert.deepEqual(row.proposal, { status: "fallback", reason, files: [] });
      const score = scoreRanges([row], "forward");
      assert.deepEqual(score.before, score.after);
    }
    assert.equal(byId.contiguous.proposal.files[0].relation, "adjacent");
    assert.equal(byId.contiguous.proposal.status, "retain");
    assert.equal(byId.equivalent.proposal.files[0].relation, "identical");
    assert.equal(byId.distant.proposal.files[0].relation, "separated");
    assert.match(byId.diverged.rightParent, /^[a-f0-9]{40}$/);
    assert.notEqual(byId.diverged.rightParent, revision);
    const hidden = byId.undisclosed;
    assert.equal(hidden.paths[0].length, 1);
    assert.equal(hidden.actualPaths[0].length, 2);
    assert.deepEqual(hidden.shared, []);
    assert.deepEqual(hidden.git.forward.conflicts, hidden.paths[1]);
  }
});

test("losing a conflict blocks the decision even alongside a reduction in clean reviews", () => {
  const row = read().groups.fresh.results[0].rows.find((item) => scoreRanges([item], "forward").lower);
  assert.ok(row);
  const modified = structuredClone(row);
  modified.git.forward = { exit: 1, conflicts: row.shared, tree: null };
  const both = scoreRanges([row, modified], "forward");
  assert.equal(both.lower, 2);
  assert.equal(both.lost, 1);
  assert.equal(both.passes, false);
  assert.equal(scoreRanges([row, modified], "reverse").lost, 0);
  assert.equal(scoreRanges([], "forward").passes, false);
});

test("a broken control prevents approval even when the confusion counts are unchanged", () => {
  const report = read();
  for (const id of ["contiguous", "absent", "outdated", "partial", "undisclosed", "diverged"]) {
    const inputs = structuredClone(observations(report));
    const { rows, project } = inputs.fresh[0];
    const row = rows.find((item) => item.id === id);
    if (id === "diverged") row.rightParent = inputs.fresh[0].revision;
    else if (id === "undisclosed") delete row.actualPaths;
    else if (id === "contiguous") row.proposal.files[0].relation = "separated";
    else row.proposal.reason = "incorrect_control";
    const invalid = rangeReport(inputs);
    assert.deepEqual(invalid.groups.fresh.summary.forward, report.groups.fresh.summary.forward);
    assert.deepEqual(invalid.groups.fresh.summary.failedControls, [{ project, id }]);
    assert.equal(invalid.groups.fresh.summary.passes, false);
    assert.equal(invalid.passes, false);
  }
});
