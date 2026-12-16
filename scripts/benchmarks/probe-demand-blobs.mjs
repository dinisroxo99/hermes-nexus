// The frozen cases place both large files at the ends of the listing.
// Move only the inert padding to two internal modules in a separate
// diagnostic. Do not mix these observations into the timing results.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { checkGraphSample } from "./check-shrinking-graphs.mjs";
import { inRepository } from "./conflict-git.mjs";
import { retainImports, verifyPair } from "./demand-blob-cases.mjs";
import { runLimitArm } from "./measure-contract-limits.mjs";
import { frozenCases, observedReader } from "./measure-shrinking-graphs.mjs";
import { prepareShrinking, verifyShrinking } from "./shrinking-graph-cases.mjs";

async function probe(f, item, original) {
  const { reference, trial, binding, graph } = await prepareShrinking(f, item);
  if (item.retain) verifyPair(item, reference, original);
  else verifyShrinking(item, reference);
  const large = new Set(item.padded.map((name) => graph.paths.indexOf(name)));
  assert.deepEqual([...large], [3, 13]);
  for (const visit of reference.visits) {
    for (const [i, [, n]] of visit.objects.entries()) assert.equal(n >= 65536, large.has(i));
  }
  const metrics = {};
  for (const arm of ["sized", "fence", "demand"]) {
    const s = await runLimitArm(f, trial, arm, {},
      () => observedReader(f, arm, binding, graph));
    const m = checkGraphSample(reference, arm, 24, s);
    assert.equal(m.rejected, 0);
    metrics[arm] = { requests: s.requests, calls: m.calls, groups: s.transport.groups, exact: m.exact,
      neededBytes: m.neededBytes, unusedBytes: m.unusedBytes, sent: m.sent, stdout: m.stdout,
      blocked: s.transport.sizing.blocked, listingBytes: m.listingBytes };
  }
  assert.notEqual(metrics.fence.requests, metrics.demand.requests);
  return { reference, metrics };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const { item } = frozenCases().find((row) => row.item.id === "ramda-132");
  const gaps = { ...item, id: "ramda-132-gaps",
    padded: ["source/internal/_createReduce.js", "source/internal/_xwrap.js"] };
  const observations = [];
  let original;
  for (const spec of [gaps, retainImports(gaps)]) {
    const { reference, metrics } = await inRepository(resolve(process.argv[2]), spec,
      (f) => probe(f, spec, original));
    original ??= reference;
    observations.push({ id: spec.id, parent: reference.parent, padded: spec.padded,
      evidence: reference.evidence, runs: reference.runs, metrics });
  }
  console.log(JSON.stringify(observations, null, 1));
}
