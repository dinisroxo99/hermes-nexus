import assert from "node:assert/strict";
import { isAbsolute } from "node:path";
import { discoverPaths } from "./contract-path-reader.mjs";
import { nameLimit, pathBytes } from "./contract-task-paths.mjs";

function validateNames(names, entries) {
  assert.ok(Array.isArray(names) && names.length > 0 && names.length <= nameLimit);
  assert.deepEqual(names, [...new Set(names)].sort());
  const prefix = entries[0].split("/")[0] + "/";
  for (const name of names) {
    assert.match(name, /^(?:src|source)\/(?:internal\/)?[a-zA-Z0-9_-]+\.js$/);
    assert.ok(name.startsWith(prefix) && name.length <= 256);
  }
  assert.ok(entries.every((name) => names.includes(name)));
  assert.ok(names.reduce((n, name) => n + Buffer.byteLength(name) + 1, 0) <= pathBytes);
}

// One serial sequence owns this map. Keep only the serialized identity
// and original path names. Insertion order tracks least recent use.
export function pathSlot({ capacity = 1, byteLimit = Infinity } = {}) {
  assert.ok(capacity === 1 || capacity === 2);
  assert.ok((capacity === 1 && byteLimit === Infinity) ||
    (Number.isSafeInteger(byteLimit) && byteLimit > 0));
  const cache = new Map();
  let retained = 0;
  return async (f, binding, suite, calls, collect) => {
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
    if (hit || collect) {
      // Separate discovery performs its own revision checks on a miss.
      calls.revisions++;
      assert.equal(f.git(["rev-parse", "HEAD"]), revision);
      calls.revisions++;
      assert.equal(f.git(["rev-parse", revision + "^{tree}"]), tree);
    }
    if (hit) {
      cache.delete(identity);
      cache.set(identity, value);
    } else {
      try {
        if (collect) {
          const names = await collect();
          if (names === null) {
            return { hit, size: 0, storage: { retained, count: cache.size, evictions, admitted: false } };
          }
          validateNames(names, entries);
          value = JSON.stringify(names);
        } else {
          const graph = await discoverPaths(f, { project, revision, tree }, { entries }, calls);
          value = JSON.stringify(graph.paths);
        }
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
