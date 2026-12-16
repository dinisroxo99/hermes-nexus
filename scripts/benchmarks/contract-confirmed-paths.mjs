import assert from "node:assert/strict";
import { pathReader } from "./contract-path-reader.mjs";
import { treeReader } from "./contract-tree-reader.mjs";
import { runLimitArm } from "./measure-contract-limits.mjs";

const now = process.hrtime.bigint;

// A miss executes the task exactly once. Pause the lookup timer while
// runLimitArm owns execution and performs its untimed reference check.
export async function seededBatch(f, binding, suite, trial, progress, original, slot) {
  const discoveryCalls = { revisions: 0, queries: 0, blobs: 0 };
  const start = now();
  let lookup, resume, admission = 0, sample;
  try {
    const result = await slot(f, binding, suite, discoveryCalls, async () => {
      lookup = Number(now() - start);
      sample = await runLimitArm(f, trial, "seed", progress, () => {
        const input = treeReader(f, { indexed: true, reuse: true });
        input.collectBase(binding.tree, suite.entries[0].split("/")[0]);
        return input;
      });
      const { names, rejected } = sample.collection;
      if (!rejected && original) assert.deepEqual(names, original.paths, "Collected graph changed");
      resume = now();
      return rejected ? null : names;
    });
    const { hit, size, storage } = result;
    if (hit) {
      lookup = Number(now() - start);
      sample = await runLimitArm(f, trial, "seed", progress, () => pathReader(f, binding, result.candidates));
    } else {
      admission = Number(now() - resume);
    }
    if (original && result.graph) assert.deepEqual(result.graph, original, "Seeded graph changed");
    const discovery = lookup + admission;
    sample.total += discovery;
    return Object.assign(sample, { discovery, discoveryCalls, seedTiming: { lookup, admission }, hit, size, storage });
  } catch (error) {
    const rejected = progress.rejected ??= {};
    rejected.sample ??= sample;
    rejected.discoveryCalls = discoveryCalls;
    rejected.seedTiming = { lookup: lookup ?? Number(now() - start),
      admission: resume && !admission ? Number(now() - resume) : admission };
    throw error;
  }
}
