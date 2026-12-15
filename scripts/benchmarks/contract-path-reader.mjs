import assert from "node:assert/strict";
import { treeReader } from "./contract-tree-reader.mjs";
import { checkTree } from "./merge-contract-runner.mjs";

// Collect only names from the original module loader. No source bytes,
// modules, VM state or outcomes are shared with the timed executions.
export async function discoverPaths(f, binding, suite, calls) {
  const { project, revision, tree } = binding;
  calls.revisions++;
  assert.equal(f.git(["rev-parse", "HEAD"]), revision);
  calls.revisions++;
  assert.equal(f.git(["rev-parse", revision + "^{tree}"]), tree);
  const names = new Set();
  const original = {
    readBlob(id, dir) {
      calls.blobs++;
      return f.readBlob(id, dir);
    },
    git(args, dir) {
      assert.equal(dir, f.repo);
      assert.deepEqual(args.slice(0, 3), ["ls-tree", tree, "--"]);
      names.add(args[3]);
      calls.queries++;
      return f.git(args, dir);
    }
  };
  await checkTree(original, f.repo, tree, { entries: suite.entries, expressions: {} });
  return { project, revision, tree, paths: [...names].sort() };
}

export function pathReader(f, binding, candidates) {
  const { project, revision, tree } = binding;
  const bound = candidates?.project === project && candidates.revision === revision &&
    candidates.tree === tree && Array.isArray(candidates.paths) &&
    candidates.paths.length > 0 && candidates.paths.length <= 96;
  const paths = bound ? [...candidates.paths] : undefined;
  const result = treeReader(f, { reuse: true, indexed: bound, paths });
  const { reader, stats } = result;
  const lookup = reader.git;
  const fallback = new Set();
  reader.git = (args, dir) => {
    const before = stats["ls-tree"].calls;
    const value = lookup(args, dir);
    if (stats["ls-tree"].calls !== before) fallback.add(args[3]);
    return value;
  };
  return { ...result, finish() {
    result.finish();
    stats.fallback = [...fallback].sort();
  } };
}
