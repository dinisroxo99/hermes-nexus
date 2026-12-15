import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gitFixture } from "./helpers/git-fixture.js";
import { stripPadding } from "../scripts/benchmarks/measure-tree-policy.mjs";
import { policyReport, replayPolicy } from "../scripts/benchmarks/check-tree-policy.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/tree-policy-results.json", import.meta.url)));

test("project out only the approved subtree while preserving code and unrelated files", (t) => {
  const f = gitFixture(t);
  f.write("src/original.js", "export default 1;\n");
  f.write("src/other/nested.txt", "keep this\n");
  f.commit();
  const tree = () => f.git(["rev-parse", "HEAD^{tree}"]);
  const original = tree();
  f.write("src/limit/a.txt", "unrelated\n");
  f.commit();
  const pad = f.git(["rev-parse", "HEAD:src/limit"]);
  const strip = () => stripPadding(f, f.repo, tree(), "src", pad);
  assert.equal(strip(), original);
  assert.throws(() => stripPadding(f, f.repo, tree(), "src", "0".repeat(40)));
  f.write("src/original.js", "export default 2;\n");
  f.commit();
  assert.notEqual(strip(), original);
  f.write("src/limit/a.txt", "unexpected\n");
  f.commit();
  assert.throws(strip);
});

test("replay all six cases against prior trees and recompute each paired comparison", () => {
  assert.deepEqual(replayPolicy(data), data);
  assert.equal(data.results.length, 6);
  for (const result of data.results) {
    for (const [i, rounds] of result.samples.entries()) {
      const summary = result.summaries[i];
      const totals = (arm) => rounds.map((r) =>
        r.find((tasks) => tasks[0].arm === arm).reduce((n, s) => n + s.total, 0));
      const { individual, recursive, two } = summary.metrics;
      assert.equal(two.hits, 3);
      assert.equal(two.attempts, 25);
      assert.equal(recursive.attempts, 25);
      assert.equal(recursive.rejected, result.id.endsWith("-original") ? 0 : 25);
      assert.equal(recursive.exact, recursive.rejected ? individual.exact : 0);
      assert.equal(recursive.totalCalls, individual.totalCalls + 25 - (recursive.rejected ? 0 : individual.exact));
      for (const [key, a, b] of [["twoVsIndividual", "individual", "two"],
        ["twoVsRecursive", "recursive", "two"], ["recursiveVsIndividual", "individual", "recursive"]]) {
        const after = totals(b);
        const delta = totals(a).map((value, j) => value - after[j]);
        const actual = summary[key];
        assert.equal(actual.saving, delta.reduce((x, y) => x + y));
        assert.equal(actual.wins, delta.filter((n) => n > 0).length);
        assert.equal(actual.passes, actual.saving > 0 && actual.wins >= 5);
      }
    }
  }
});

test("reject altered padding, skipped overflows, changed checks and invalid discovery costs", () => {
  for (const mutate of [
    (r) => { r.visits[1].right.shape.bytes++; },
    (r) => { r.visits[2].base.original = r.visits[2].base.tree; },
    (r) => { r.references[3].observed[1].parent = "0".repeat(40); },
    (r) => { r.references[4].runs.forward.results = {}; },
    (r) => { r.references[1].git.reverse.exit++; },
    (r) => { r.graphs[2].paths.pop(); },
    (r, recursive) => { recursive[0].overflow.skipped++; },
    (r, recursive) => { recursive[1].listings.invalid--; },
    (r, recursive) => { recursive[2]["ls-tree"].calls--; },
    (r, recursive) => { recursive[2].evidence = "0".repeat(64); },
    (r, recursive) => { recursive[3].listings.ns = recursive[3].total; },
    (r, recursive, two) => { two[0].discovery = two[0].total; },
    (r, recursive, two) => { two[4].fallback.pop(); },
    (r) => { r.samples[1].pop(); }
  ]) {
    const copy = structuredClone(data);
    const result = copy.results.find((r) => r.id === "ramda-bytes");
    const arm = (key) => result.samples[0][0].find((s) => s[0].arm === key);
    mutate(result, arm("recursive"), arm("two"));
    assert.throws(() => replayPolicy(copy));
  }
  assert.throws(() => policyReport({ failure: {} }, {}), /Rejected/);
});
