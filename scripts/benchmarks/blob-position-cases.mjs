import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inRepository } from "./conflict-git.mjs";
import { retainImports, verifyPair } from "./demand-blob-cases.mjs";
import { pairedCases } from "./measure-demand-blobs.mjs";
import { prepareShrinking, verifyShrinking } from "./shrinking-graph-cases.mjs";

const placements = {
  outer: ["source/add.js", "source/sum.js"],
  gaps: ["source/internal/_createReduce.js", "source/internal/_xwrap.js"],
  used: ["source/internal/_curry1.js", "source/internal/_isPlaceholder.js"]
};

export function positionCases() {
  const prior = pairedCases().filter(({ item }) => item.project === "ramda");
  const cases = [];
  for (const { item } of prior.filter(({ item }) => item.kib && !item.retain)) {
    for (const [position, padded] of Object.entries(placements)) {
      const id = position === "outer" ? item.id : item.id + "-" + position;
      const base = { ...item, id, position, padded };
      for (const spec of [base, retainImports(base)]) {
        const original = prior.find(({ item }) => item.kib === 0 && item.retain === spec.retain);
        const existing = prior.find(({ item }) => item.id === spec.id);
        cases.push({ item: spec, original: original.reference, existing: existing?.reference });
      }
    }
  }
  return cases;
}

// Compare each visit against the unpadded edit with the same imports.
// A change of position may affect object IDs, never the path demand.
export function verifyPosition({ item, original }, reference) {
  verifyShrinking(item, reference);
  assert.deepEqual(reference.graph.paths, original.graph.paths);
  const indices = item.padded.map((p) => reference.graph.paths.indexOf(p));
  assert.deepEqual(indices, { outer: [0, 17], gaps: [3, 13], used: [4, 9] }[item.position]);
  for (const [i, visit] of reference.visits.entries()) {
    const base = original.visits[i];
    assert.deepEqual(visit.demand, base.demand);
    assert.equal(visit.objects.length, base.objects.length);
    for (const [j, [id, length]] of base.objects.entries()) {
      if (indices.includes(j)) {
        assert.notEqual(visit.objects[j][0], id);
        assert.equal(visit.objects[j][1], length + item.kib * 1024);
      } else {
        assert.deepEqual(visit.objects[j], [id, length]);
      }
    }
  }
  for (const [key, run] of Object.entries(original.runs)) {
    assert.deepEqual(reference.runs[key].results, run.results);
  }
  if (item.position === "gaps" && item.kib === 132) {
    const raw = readFileSync(new URL("../../docs/development/demand-blobs-gaps.json", import.meta.url));
    const prior = JSON.parse(raw).find((row) => row.id === item.id);
    assert.equal(reference.evidence, prior.evidence);
    assert.deepEqual(reference.runs, prior.runs);
  }
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const records = [];
  let shrinking;
  for (const spec of positionCases()) {
    const { item, existing } = spec;
    const { reference } = await inRepository(resolve(process.argv[2]), item, (f) => prepareShrinking(f, item));
    verifyPosition(spec, reference);
    if (item.retain) verifyPair(item, reference, shrinking);
    else shrinking = reference;
    if (existing) assert.deepEqual(reference, existing);
    else records.push(reference);
  }
  console.log(JSON.stringify(records, null, 1));
}
