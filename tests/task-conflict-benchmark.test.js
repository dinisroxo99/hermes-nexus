import assert from "node:assert/strict";
import test from "node:test";
import { mergeBothWays, prepareCases } from "../scripts/benchmarks/conflict-git.mjs";
import { confusion, scorePairs } from "../scripts/benchmarks/conflict-score.mjs";
import { gitFixture } from "./helpers/git-fixture.js";

test("the merge oracle distinguishes conflicts and disjoint edits to one file in both directions", (t) => {
  const f = gitFixture(t);
  const path = "src/example.js";
  f.write(path, "export const x = 1;\n\nexport const y = 2;\n\nexport const z = 3;\n");
  const base = f.commit();
  f.git(["branch", "codex/base", base]);
  const edits = { a: [path, "x = 1", "x = 4"], b: [path, "x = 1", "x = 5"], c: [path, "z = 3", "z = 6"] };
  const pairs = [["collision", "competing", ["a"], ["b"]], ["separate", "separate-hunks", ["a"], ["c"]]];
  const cases = prepareCases(f, { edits, pairs });
  const conflict = mergeBothWays(f, cases[0]);
  const clean = mergeBothWays(f, cases[1]);
  for (const order of ["forward", "reverse"]) {
    assert.deepEqual(conflict[order], { exit: 1, conflicts: [path], tree: null });
    assert.equal(clean[order].exit, 0);
    assert.deepEqual(clean[order].conflicts, []);
    assert.match(clean[order].tree, /^[0-9a-f]{40}$/);
  }
  assert.equal(clean.forward.tree, clean.reverse.tree);
  assert.equal(f.git(["rev-parse", "HEAD"]), base);
  assert.equal(f.git(["status", "--porcelain"]), "");
  assert.throws(() => prepareCases(f, { edits: { ...edits, a: [path, "const", "var"] }, pairs }), /one anchor/);
});

test("a failed Git command cannot be recorded as a clean merge or a conflict", (t) => {
  const f = gitFixture(t);
  const path = "src/example.js";
  f.write(path, "const x = 1;\n");
  f.commit();
  f.git(["branch", "codex/base"]);
  const edits = { a: [path, "1", "2"], b: [path, "1", "3"] };
  const [pair] = prepareCases(f, { edits, pairs: [["pair", "competing", ["a"], ["b"]]] });
  const failMerge = (args, dir) => {
    if (args[0] === "merge") throw Object.assign(new Error("not a conflict"), { status: 1 });
    return f.git(args, dir);
  };
  assert.throws(() => mergeBothWays({ ...f, git: failMerge }, pair), /MERGE_HEAD/);
});

test("scoring separates high alerts, advisory warnings, failures and silence in each order", () => {
  const alert = { http: 200, status: "incomplete", recommendedAction: "serialize", severity: "high" };
  const warning = { ...alert, recommendedAction: "revalidate", severity: "warning" };
  const unavailable = { http: 409, error: "impact_sources_changed" };
  const row = (prediction, conflicts, reverse = "same") => ({
    shared: ["x.js"], prediction: { forward: prediction, reverse }, kind: "competing",
    git: { forward: { conflicts }, reverse: { conflicts } }
  });
  const cases = [row(alert, ["x.js"]), row(alert, [], warning), row(unavailable, ["x.js"]), row(warning, [])];
  const result = scorePairs(cases, "forward");
  assert.deepEqual(result.serializeVsMerge, {
    tp: 1, fp: 1, fn: 1, tn: 1, precision: 0.5, recall: 0.5, f1: 0.5, accuracy: 0.5
  });
  assert.equal(result.inclusiveVsMerge.fp, 2);
  assert.equal(result.sharedPathsVsMerge.recall, 1);
  assert.equal(result.abstentions, 1);
  assert.equal(result.httpErrors, 1);
  assert.equal(result.conflictsAmongAbstentions, 1);
  assert.equal(scorePairs(cases, "reverse").serializeVsMerge.precision, 1);
  assert.equal(confusion([], () => true, () => false).accuracy, null);
  assert.equal(confusion([0], Boolean, Boolean).precision, null);
});
