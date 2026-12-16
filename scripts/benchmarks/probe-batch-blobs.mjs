// Independently trace the order of the original imports using exact
// lookups. The timing driver never consumes this replay reference.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { confirmationCases } from "./bounded-confirmation-cases.mjs";
import { inRepository } from "./conflict-git.mjs";
import { checkTree } from "./merge-contract-runner.mjs";
import { schedule } from "./tree-policy-cases.mjs";

async function originalImports(f, item) {
  const tree = f.git(["rev-parse", "HEAD^{tree}"]);
  const orders = [];
  for (const [i, index] of schedule.indices.entries()) {
    const { suite } = item.spec.tasks[index];
    const names = [];
    const reader = { readBlob: f.readBlob, git(args, dir) {
      assert.deepEqual(args.slice(0, 3), ["ls-tree", tree, "--"]);
      names.push(args[3]);
      return f.git(args, dir);
    } };
    const { results } = await checkTree(reader, f.repo, tree, suite);
    assert.deepEqual(results, item.reference.references[i].runs.base.results);
    const paths = item.reference.graphs[i].paths;
    assert.deepEqual([...names].sort(), paths);
    orders.push(names.map((name) => paths.indexOf(name)));
  }
  return { id: item.id, orders };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const records = [];
  for (const item of confirmationCases().filter((c) => c.expectedShape.bytes === 73728)) {
    records.push(await inRepository(resolve(process.argv[2]), item.spec, (f) => originalImports(f, item)));
  }
  console.log(JSON.stringify(records));
}
