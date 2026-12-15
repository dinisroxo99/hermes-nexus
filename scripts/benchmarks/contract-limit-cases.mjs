import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { treeListingBytes } from "../../tests/helpers/git-fixture.js";
import { classify } from "./check-merge-contracts.mjs";
import { treeEntryLimit } from "./contract-tree-reader.mjs";
import { blobCases } from "./measure-contract-blobs.mjs";

const data = readFileSync(new URL("../../docs/development/blob-results.json", import.meta.url));
export const referenceSha256 = createHash("sha256").update(data).digest("hex");
assert.equal(referenceSha256, "ae43ede85a377c794fc76d095b00ae8b5102b6e935292d57bf3478decf330687");
const prior = JSON.parse(data);
export const bounds = { entries: treeEntryLimit, bytes: treeListingBytes };
export const arms = ["individual", "listed", "once"];
export const orders = arms.flatMap((first) => {
  const rest = arms.filter((a) => a !== first);
  return [[first, ...rest], [first, ...rest.reverse()]];
});

export function limitCases() {
  const { projects } = blobCases();
  return projects.flatMap((fixture, i) => {
    const id = ["sets-b", "center-b"][i];
    const pair = fixture.pairs.find((p) => p.id === id);
    const control = prior.results[i].rows.find((r) => r.id === id);
    const suite = fixture.checks[control.decisions.full.name];
    const prefix = suite.entries[0].split("/")[0];
    assert.deepEqual(Object.keys(suite.expressions), control.decisions.full.names);
    return Object.keys(bounds).flatMap((dimension) => [false, true].map((over) => ({
      id: [fixture.project, dimension, over ? "over" : "at"].join("-"),
      dimension, over, prefix, fixture, pair, suite, control
    })));
  });
}

export function padding({ prefix, dimension, over, targetBytes }, original) {
  if (targetBytes !== undefined) {
    assert.equal(dimension, "bytes");
    assert.ok(targetBytes === 73728 || targetBytes === 73729);
  }
  const delta = (targetBytes ?? (bounds[dimension] + Number(over))) - original[dimension];
  assert.ok(delta > 0);
  // A listing record has a fixed header, the ASCII path and a NUL.
  const overhead = Buffer.byteLength("100644 blob " + "0".repeat(40) + "\t\0");
  // Longer names let the larger byte fixtures stay below the entry limit.
  const count = dimension === "entries" ? delta : Math.ceil(delta / (targetBytes ? 310 : 260));
  const bytes = dimension === "entries" ? count * 90 : delta;
  const paths = Array.from({ length: count }, (_, i) => {
    const stem = prefix + "/limit/" + String(i).padStart(4, "0");
    const width = Math.floor(bytes / count) + Number(i < bytes % count) - overhead;
    assert.ok(width >= stem.length + 4 && width <= 256);
    return stem.padEnd(width - 4, "x") + ".txt";
  });
  const shape = { entries: original.entries + count, bytes: original.bytes + bytes };
  const other = dimension === "entries" ? "bytes" : "entries";
  assert.ok(shape[other] < bounds[other]);
  return { paths, shape };
}

export function verifyReference(spec, reference) {
  const { control, fixture, pair, suite } = spec;
  const { parent, revision, original, added, shapes, git, observed, runs } = reference;
  assert.equal(parent, fixture.revision);
  assert.match(revision, /^[a-f0-9]{40}$/);
  assert.notEqual(revision, parent);
  const { paths, shape } = padding(spec, original);
  assert.equal(added, paths.length);
  assert.deepEqual(shapes, Array(5).fill(shape));
  assert.deepEqual(observed, control.sides.map((side, i) => ({
    parent: revision, commit: i ? git.right : git.left,
    files: side.map(({ path, before, after }) => ({ path, before, after }))
  })));
  assert.equal(classify(git, runs, Object.keys(suite.expressions)), pair.expected);
  assert.deepEqual(Object.keys(runs), Object.keys(control.runs));
  for (const stage of Object.keys(runs)) {
    assert.notEqual(runs[stage].tree, control.runs[stage].tree);
    assert.deepEqual(runs[stage].results, control.runs[stage].results);
  }
}
