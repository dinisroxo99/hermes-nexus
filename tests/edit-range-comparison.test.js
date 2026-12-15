import assert from "node:assert/strict";
import test from "node:test";
import { compareProposals, lowerAdvisory } from "../scripts/benchmarks/edit-range-comparison.mjs";

const source = "one\ntwo\nthree\nfour\nfive\n";
const revision = "a".repeat(40);

function side(content, original = source, path = "src/file.js") {
  return {
    revision, repository: "fixture", paths: [path], originals: new Map([[path, original]]),
    proposal: { revision, complete: true, files: [{ path, original, content }] }
  };
}

function compare(a, b) {
  const result = compareProposals(a, b);
  assert.deepEqual(result, compareProposals(b, a));
  return result;
}

test("isolated replacements need one or more unchanged whole lines between their base ranges", () => {
  const a = side(source.replace("one", "ONE"));
  for (const [other, relation, status] of [
    ["one", "overlap", "retain"], ["two", "adjacent", "retain"], ["three", "separated", "lower_priority"]
  ]) {
    const pair = compare(a, side(source.replace(other, "new\nlines")));
    assert.equal(pair.files[0].relation, relation);
    assert.equal(pair.status, status);
  }
  assert.deepEqual(compare(a, side(source.replace("three", "new\nlines"))).files[0].ranges,
    [{ first: 1, last: 1 }, { first: 3, last: 3 }]);
  assert.equal(compare(a, side(source.replace("one", "ONE"))).files[0].relation, "identical");
  const surrounds = side(source.replace("one", "new").replace("five", "last"));
  assert.equal(compare(surrounds, side(source.replace("three", "inside"))).status, "retain");
});

test("insertion, deletion and line endings are not silently normalized", () => {
  const a = side(source.replace("one", "first"));
  for (const content of [source + "six\n", source.replace("five\n", "")]) {
    const result = compare(a, side(content));
    assert.equal(result.status, "retain");
    assert.equal(result.files[0].relation, "boundary_unknown");
  }
  assert.equal(compare(a, side(source.trimEnd())).files[0].ranges[1].first, 5);
  assert.equal(compare(a, side(source.replaceAll("\n", "\r\n"))).status, "retain");
});

test("any incomplete, stale, malformed or unrelated proposal keeps the baseline", () => {
  const a = side(source.replace("one", "first"));
  for (const mutate of [
    (s) => { s.proposal = null; },
    (s) => { s.proposal.complete = false; },
    (s) => { s.repository = "other"; },
    (s) => { s.proposal.revision = "b".repeat(40); },
    (s) => { s.revision = s.proposal.revision = "b".repeat(40); },
    (s) => { s.proposal.files = []; },
    (s) => { s.proposal.files[0].content = source; },
    (s) => { s.proposal.files[0].original = "different"; },
    (s) => { s.originals.set(s.paths[0], "different"); },
    (s) => { s.proposal.files[0].content = "\0"; },
    (s) => { s.proposal.files[0].content = "\ud800"; },
    (s) => { s.proposal.files[0].content = "é".repeat(135000); },
    (s) => { s.proposal.files[0].path = "src/hidden.js"; }
  ]) {
    const other = side(source.replace("five", "last"));
    mutate(other);
    assert.equal(compare(a, other).status, "fallback", String(mutate));
  }
  for (const path of ["../file", ".env", "src/sk-" + "x".repeat(32)]) {
    assert.equal(compare(side("a", source, path), side("b", source, path)).status, "fallback");
  }
  assert.equal(compare(a, side("other", source, "src/else.js")).reason, "no_shared_path");
  assert.equal(compare(a, side("other", "different")).reason, "original_mismatch");
});

test("all shared files must qualify and the full proposal must cover every declared file once", () => {
  const a = side("replacement");
  const b = side("replacement");
  for (const s of [a, b]) {
    s.paths.push("src/x.js");
    s.originals.set("src/x.js", source);
    s.proposal.files.push({ path: "src/x.js", original: source, content: s === a ? "new" : "different" });
  }
  assert.equal(compare(a, b).status, "retain");
  b.proposal.files[1].content = "new";
  assert.equal(compare(a, b).status, "lower_priority");
  b.proposal.files[1] = b.proposal.files[0];
  assert.equal(compare(a, b).reason, "invalid_path");
  b.proposal.files.pop();
  assert.equal(compare(a, b).reason, "incomplete");
});

test("only complete advisory coverage can change hypothetical review priority", () => {
  const proposal = compare(side("same"), side("same"));
  const hint = { kind: "shared_declared_paths", declaredOnly: true, revalidationRequired: true, truncated: false,
    totalPaths: 1, paths: [{ path: "src/file.js" }] };
  const prediction = { http: 200, status: "not_evaluated", recommendedAction: "reobserve",
    severity: null, overlaps: [], sharedPathAdvisory: hint };
  assert.equal(lowerAdvisory(prediction, proposal), true);
  for (const change of [{ recommendedAction: "serialize" }, { severity: "high" }, { overlaps: [{}] },
    { http: 409 }, { sharedPathAdvisory: null }, { sharedPathAdvisory: { ...hint, truncated: true } },
    { sharedPathAdvisory: { ...hint, paths: [{ path: "other.js" }] } }]) {
    assert.equal(lowerAdvisory({ ...prediction, ...change }, proposal), false);
  }
});
