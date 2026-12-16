import assert from "node:assert/strict";
import { resolve } from "node:path";
import { inRepository } from "./conflict-git.mjs";
import { frozenCases } from "./measure-shrinking-graphs.mjs";
import { prepareShrinking, verifyShrinking } from "./shrinking-graph-cases.mjs";

export function retainImports(item) {
  return { ...item, retain: true, baseId: item.id, id: item.id + "-retained" };
}

export function verifyPair(item, reference, original) {
  verifyShrinking(item, reference);
  assert.equal(item.baseId, original.id);
  assert.deepEqual(reference.graph, original.graph);
  assert.deepEqual(reference.visits[0], original.visits[0]);
  for (const visit of reference.visits) {
    assert.deepEqual(visit.demand, original.visits[0].demand);
  }
  for (const [key, run] of Object.entries(original.runs)) {
    assert.deepEqual(reference.runs[key].results, run.results);
  }
  const changed = item.project === "d3-array" ? "right" : "left";
  for (const key of ["left", "right", "forward", "reverse"]) {
    const same = key !== changed && (key === "left" || key === "right");
    assert.equal(reference.runs[key].tree === original.runs[key].tree, same);
  }
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const records = [];
  for (const original of frozenCases()) {
    const item = retainImports(original.item);
    const { reference } = await inRepository(resolve(process.argv[2]), item, (f) => prepareShrinking(f, item));
    verifyPair(item, reference, original.reference);
    records.push(reference);
  }
  console.log(JSON.stringify(records, null, 1));
}
