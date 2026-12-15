import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  evaluate, loadCohorts, passesCostRule, reportFor
} from "../scripts/benchmarks/check-shared-path-advisory.mjs";

const report = JSON.parse(readFileSync(new URL("../docs/development/shared-path-results.json", import.meta.url)));

test("the advisory study preserves both controls and the complete fixed case sets", () => {
  const cases = loadCohorts();
  assert.deepEqual(reportFor(report.replay.results, report.holdout.results), report);
  for (const [group, count] of [["replay", 16], ["holdout", 8]]) {
    const { results, summary } = report[group];
    assert.equal(results.length, 2);
    assert.deepEqual(summary.forward, summary.reverse);
    assert.equal(summary.forward.pairs, 2 * count);
    for (const [i, { project, revision, rows }] of results.entries()) {
      const fixture = cases[group].projects[i];
      assert.deepEqual([project, revision], [fixture.project, fixture.revision]);
      assert.equal(rows.length, count);
      assert.deepEqual(rows.map(({ id }) => id), fixture.pairs.map(([id]) => id));
      for (const { prediction, git, paths, shared } of rows) {
        assert.equal(prediction.reverse, "same");
        assert.deepEqual(git.forward, git.reverse);
        assert.equal(prediction.forward.http, 200);
        assert.deepEqual(shared, paths[0].filter((path) => paths[1].includes(path)));
        const advisory = prediction.forward.sharedPathAdvisory;
        if (advisory) {
          assert.equal(advisory.kind, "shared_declared_paths");
          assert.equal(advisory.trust, "untrusted_request_text");
          assert.deepEqual(advisory.paths.map(({ path }) => path), shared);
          assert.equal(advisory.totalPaths, shared.length);
          assert.equal(advisory.truncated, false);
        }
      }
    }
  }
});

test("removing a prior recommendation or changing a Git outcome fails control verification", () => {
  const replay = structuredClone(report.replay.results);
  replay[0].rows[0].prediction.forward.recommendedAction = "ignore";
  assert.throws(() => reportFor(replay, report.holdout.results), assert.AssertionError);
  const holdout = structuredClone(report.holdout.results);
  holdout[0].rows[0].git.forward.conflicts = ["unexpected.js"];
  assert.throws(() => reportFor(report.replay.results, holdout), assert.AssertionError);
});

test("cost gates require recovery, a limited review burden and at most five points of precision loss", () => {
  const before = { precision: 0.8 };
  assert.equal(passesCostRule(before, { precision: 0.75 }, 2, 2), true);
  assert.equal(passesCostRule(before, { precision: 0.749 }, 4, 1), false);
  assert.equal(passesCostRule(before, { precision: 0.79 }, 1, 2), false);
  assert.equal(passesCostRule(before, before, 0, 0), false);
  assert.equal(passesCostRule({ precision: null }, before, 1, 0), null);
  assert.equal(evaluate([], "forward").passes, null);
});

test("request and merge direction both affect scoring, while dependency warnings stay separate", () => {
  const row = { prediction: {
    forward: { http: 200, severity: "warning", recommendedAction: "revalidate" },
    reverse: { http: 200, severity: "high", recommendedAction: "serialize" }
  }, git: { forward: { conflicts: ["x.js"] }, reverse: { conflicts: [] } }, shared: ["x.js"] };
  const forward = evaluate([row], "forward");
  assert.equal(forward.before.fn, 1);
  assert.equal(forward.after.fn, 1);
  assert.equal(forward.noSeverityOrAdvisory, 0);
  assert.equal(evaluate([row], "reverse").after.fp, 1);
});
