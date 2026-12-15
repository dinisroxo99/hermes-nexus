import assert from "node:assert/strict";
import test from "node:test";
import { compareFinalText, reductions } from "../scripts/benchmarks/final-blob-intervals.mjs";

const source = "a\nb\nc\nd\ne\n";
const outer = "A\nb\nc\nd\nE\n";

test("separate hunks leave the middle available, but a single contact retains the review", () => {
  const middle = source.replace("c", "C");
  const pair = compareFinalText(source, outer, middle);
  assert.deepEqual(pair, { relation: "interleaved", left: [[0, 1], [4, 5]], right: [[2, 3]] });
  assert.deepEqual(compareFinalText(source, middle, outer), { ...pair, left: pair.right, right: pair.left });
  assert.deepEqual(reductions([pair]), { envelope: false, hunks: true });
  const touching = compareFinalText(source, outer, source.replace("d", "D"));
  assert.equal(touching.relation, "contact");
  assert.deepEqual(reductions([pair, touching]), { envelope: false, hunks: false });
  assert.deepEqual(reductions([]), { envelope: false, hunks: false });
});

test("insertion points and deletion boundaries need an unchanged line on the original side", () => {
  const change = source.replace("c", "C");
  for (const [other, relation, span] of [
    ["a\nb\nnew\nc\nd\ne\n", "contact", [2, 2]],
    ["a\nb\nc\nnew\nd\ne\n", "contact", [3, 3]],
    ["a\nnew\nb\nc\nd\ne\n", "separated", [1, 1]],
    ["a\nc\nd\ne\n", "contact", [1, 2]],
    ["b\nc\nd\ne\n", "separated", [0, 1]],
    ["new\n" + source, "separated", [0, 0]],
    [source + "new\n", "separated", [5, 5]],
    [source.trimEnd(), "separated", [4, 5]]
  ]) {
    const result = compareFinalText(source, change, other);
    assert.equal(result.relation, relation);
    assert.deepEqual(result.right, [span]);
  }
  assert.equal(compareFinalText(source, "x\n" + source, "y\n" + source).relation, "contact");
  assert.equal(compareFinalText(source, change, source.replaceAll("\n", "\r\n")).relation, "contact");
});

test("equal results, repeated text and work limits are distinct outcomes", () => {
  const duplicate = "a\n" + source;
  assert.equal(compareFinalText(source, duplicate, duplicate).relation, "identical");
  assert.equal(compareFinalText(source, source, duplicate).relation, "unchanged");
  assert.equal(compareFinalText(source, duplicate, source.replace("e", "E")).relation, "ambiguous");
  assert.equal(compareFinalText("x\n".repeat(1000), "y\n".repeat(1000), "z\n").relation, "over_budget");
  const many = Array.from({ length: 66 }, (_, i) => i + "\n");
  const changes = many.map((s, i) => i % 2 ? s : "new" + s);
  assert.equal(compareFinalText(many.join(""), changes.join(""), "other\n").relation, "over_budget");
  for (const relation of ["ambiguous", "over_budget", "unchanged", "unknown"]) {
    assert.deepEqual(reductions([{ relation }]), { envelope: false, hunks: false });
  }
});

// Enumerate every increasing sequence of equal line pairs. No dynamic programming
// or tie-breaking is shared with the production of the benchmark intervals.
function exhaustiveAlignment(a, b) {
  let best = [[]];
  function visit(x, y, matches) {
    for (let i = x; i < a.length; i++) {
      for (let j = y; j < b.length; j++) {
        if (a[i] !== b[j]) continue;
        const path = [...matches, [i, j]];
        if (path.length > best[0].length) best = [path];
        else if (path.length === best[0].length) best.push(path);
        visit(i + 1, j + 1, path);
      }
    }
  }
  visit(0, 0, []);
  if (best.length > 1) return null;
  const anchors = [[-1, -1], ...best[0], [a.length, b.length]];
  const spans = [];
  for (let i = 1; i < anchors.length; i++) {
    const [x, y] = anchors[i - 1];
    const [u, v] = anchors[i];
    if (u - x > 1 || v - y > 1) spans.push([x + 1, u]);
  }
  return spans;
}

test("all 930 different ordered pairs of binary line sequences up to length four agree with enumeration", () => {
  const words = Array.from({ length: 31 }, (_, i) => (i + 1).toString(2).slice(1));
  const encode = (s) => [...s].map((c) => c + "\n").join("");
  let count = 0;
  for (const a of words) for (const b of words) {
    if (a === b) continue;
    const expected = exhaustiveAlignment(a, b);
    const result = compareFinalText(encode(a), encode(b), "sentinel\n");
    if (expected === null) assert.equal(result.relation, "ambiguous");
    else assert.deepEqual(result.left, expected);
    count++;
  }
  assert.equal(count, 930);
});
