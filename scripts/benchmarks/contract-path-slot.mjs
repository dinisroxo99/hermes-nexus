import assert from "node:assert/strict";
import { isAbsolute } from "node:path";
import { discoverPaths } from "./contract-path-reader.mjs";

// A slot belongs to one serial sequence in a disposable repository.
// Keep a single serialized identity and names, never a fixture or a reader.
export function pathSlot() {
  let key, value;
  return async (f, binding, suite, calls) => {
    const { project, revision, tree } = binding;
    assert.ok(typeof project === "string" && project.length > 0 && project.length <= 128);
    assert.ok(isAbsolute(f.repo));
    for (const id of [revision, tree]) assert.match(id, /^[0-9a-f]{40}$/);
    const entries = [...suite.entries];
    assert.ok(entries.length > 0 && entries.length <= 2 && new Set(entries).size === entries.length);
    for (const name of entries) assert.match(name, /^(?:src|source)\/[a-zA-Z0-9_-]+\.js$/);
    const identity = JSON.stringify([f.repo, project, revision, tree, entries]);
    const hit = key === identity;
    if (hit) {
      // Verify mutable HEAD again, even when the caller supplied the same key.
      calls.revisions++;
      assert.equal(f.git(["rev-parse", "HEAD"]), revision);
      calls.revisions++;
      assert.equal(f.git(["rev-parse", revision + "^{tree}"]), tree);
    } else {
      key = value = undefined;
      const graph = await discoverPaths(f, { project, revision, tree }, { entries }, calls);
      value = JSON.stringify(graph.paths);
      key = identity;
    }
    const graph = { project, revision, tree, paths: JSON.parse(value) };
    return { graph, candidates: graph, hit, size: Buffer.byteLength(key) + Buffer.byteLength(value) };
  };
}
