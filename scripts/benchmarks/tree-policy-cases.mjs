import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { limitCases } from "./contract-limit-cases.mjs";
import { experiment } from "./measure-alternating-paths.mjs";
import { sequences } from "./measure-path-reuse.mjs";

function pinned(name, digest) {
  const raw = readFileSync(new URL("../../docs/development/" + name, import.meta.url));
  assert.equal(createHash("sha256").update(raw).digest("hex"), digest);
  return JSON.parse(raw).results;
}

export const referenceSha256 = "059de9ec4cc4461ae80bbb8e97b050d63de3e13b6171009ec9f4d214c1abe155";
const previous = pinned("alternating-path-results.json", referenceSha256);
const limits = pinned("limit-results.json", "37cc789b9e9475b3cdd2648b68b72e36ef3d729b21c8b09e5fe5613c01de0de6");

export const schedule = {
  ...experiment,
  orders: experiment.orders.map((round) => round.map((arm) => arm === "one" ? "recursive" : arm))
};

export function policyCases() {
  const over = limitCases().filter((item) => item.over);
  return sequences().flatMap((source, i) => ["original", "entries", "bytes"].map((kind) => {
    const { project } = source;
    const padded = kind !== "original";
    const limit = over.find((s) => s.fixture.project === project && s.dimension === (padded ? kind : "entries"));
    const control = limits.find((s) => s.id === limit.id).reference;
    const prior = previous[i];
    assert.equal(prior.project, project);
    assert.equal(control.parent, source.revision);
    const revision = padded ? control.revision : source.revision;
    const expectedShape = padded ? control.shapes[0] : control.original;
    return { id: project + "-" + kind, kind, padded, limit, control, expectedShape, revision,
      prior, spec: structuredClone(source) };
  }));
}

export function verifyTrees(item, references, visits) {
  const { prior, revision, padded, expectedShape, control } = item;
  assert.equal(references.length, 5);
  assert.equal(visits.length, 5);
  if (!padded) assert.deepEqual(references, prior.references);
  // Task 3 is the exact sets-b or center-b edit pair from the limit study.
  if (padded) {
    for (const key of ["git", "observed", "runs"]) assert.deepEqual(references[2][key], control[key]);
  }
  for (const [i, { id, git, observed, runs }] of references.entries()) {
    const original = prior.references[i];
    assert.equal(id, original.id);
    assert.deepEqual(git.forward, git.reverse);
    assert.deepEqual(git.forward, { exit: 0, conflicts: [], tree: runs.forward.tree });
    assert.equal(runs.forward.tree, runs.reverse.tree);
    for (const oid of [git.left, git.right]) assert.match(oid, /^[a-f0-9]{40}$/);
    assert.deepEqual(observed, original.observed.map(({ files }, side) => ({
      files, parent: revision, commit: side ? git.right : git.left
    })));
    assert.deepEqual(Object.keys(runs), Object.keys(original.runs));
    assert.deepEqual(Object.keys(visits[i]), Object.keys(runs));
    for (const [stage, run] of Object.entries(runs)) {
      const expected = original.runs[stage];
      assert.deepEqual(run.results, expected.results);
      assert.match(run.tree, /^[a-f0-9]{40}$/);
      assert.equal(run.tree !== expected.tree, padded);
      if (stage === "base") assert.equal(run.tree, references[0].runs.base.tree);
      assert.deepEqual(visits[i][stage], { tree: run.tree, original: expected.tree, shape: expectedShape });
    }
  }
}
