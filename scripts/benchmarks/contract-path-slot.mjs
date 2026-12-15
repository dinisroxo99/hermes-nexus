import assert from "node:assert/strict";
import { isAbsolute } from "node:path";
import { discoverPaths } from "./contract-path-reader.mjs";

// One serial sequence owns this map. Keep only the serialized identity
// and original path names. Insertion order tracks least recent use.
export function pathSlot({ capacity = 1, byteLimit = Infinity } = {}) {
  assert.ok(capacity === 1 || capacity === 2);
  assert.ok((capacity === 1 && byteLimit === Infinity) ||
    (Number.isSafeInteger(byteLimit) && byteLimit > 0));
  const cache = new Map();
  let retained = 0;
  return async (f, binding, suite, calls) => {
    const { project, revision, tree } = binding;
    assert.ok(typeof project === "string" && project.length > 0 && project.length <= 128);
    assert.ok(isAbsolute(f.repo));
    for (const id of [revision, tree]) assert.match(id, /^[0-9a-f]{40}$/);
    const entries = [...suite.entries];
    assert.ok(entries.length > 0 && entries.length <= 2 && new Set(entries).size === entries.length);
    for (const name of entries) assert.match(name, /^(?:src|source)\/[a-zA-Z0-9_-]+\.js$/);
    const identity = JSON.stringify([f.repo, project, revision, tree, entries]);
    let value = cache.get(identity);
    const hit = value !== undefined;
    let evictions = 0;
    if (hit) {
      // Verify mutable HEAD again, even when the caller supplied the same key.
      calls.revisions++;
      assert.equal(f.git(["rev-parse", "HEAD"]), revision);
      calls.revisions++;
      assert.equal(f.git(["rev-parse", revision + "^{tree}"]), tree);
      cache.delete(identity);
      cache.set(identity, value);
    } else {
      try {
        const graph = await discoverPaths(f, { project, revision, tree }, { entries }, calls);
        value = JSON.stringify(graph.paths);
      } catch (error) {
        cache.clear();
        retained = 0;
        throw error;
      }
    }
    const size = Buffer.byteLength(identity) + Buffer.byteLength(value);
    const admitted = size <= byteLimit;
    if (!hit && admitted) {
      while (cache.size >= capacity || retained + size > byteLimit) {
        const [key, paths] = cache.entries().next().value;
        retained -= Buffer.byteLength(key) + Buffer.byteLength(paths);
        cache.delete(key);
        evictions++;
      }
      cache.set(identity, value);
      retained += size;
    }
    const graph = { project, revision, tree, paths: JSON.parse(value) };
    const storage = { retained, count: cache.size, evictions, admitted };
    return { graph, candidates: admitted ? graph : undefined, hit, size, storage };
  };
}
