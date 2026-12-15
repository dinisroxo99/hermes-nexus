// One disposable batch owns this reader. The fixture fixes the absolute
// directory of each clone until every run finishes. No cross-clone hits.
import assert from "node:assert/strict";
import { isUtf8 } from "node:buffer";
import { isAbsolute } from "node:path";
import { blobId } from "./select-merge-checks.mjs";

const now = process.hrtime.bigint;
export const maxEntries = 512;
export const maxBytes = 4 * 1024 * 1024;

export function batchReader(f, reuse) {
  const stores = new Map();
  const stats = { hits: 0, entries: 0, bytes: 0, bypass: 0 };
  for (const op of ["blob", "ls-tree", "rev-parse", "write-tree"]) {
    stats[op] = { calls: 0, ns: 0 };
  }

  function measure(op, read) {
    const counter = stats[op];
    counter.calls++;
    const start = now();
    try {
      return read();
    } finally {
      counter.ns += Number(now() - start);
    }
  }

  function git(args, dir) {
    assert.ok(["ls-tree", "rev-parse", "write-tree"].includes(args[0]));
    return measure(args[0], () => f.git(args, dir));
  }

  function readBlob(oid, dir = f.repo) {
    assert.match(oid, /^[a-f0-9]{40}$/);
    assert.ok(isAbsolute(dir));
    const store = stores.get(dir);
    if (store?.has(oid)) {
      stats.hits++;
      return Buffer.from(store.get(oid));
    }
    const bytes = measure("blob", () => f.readBlob(oid, dir));
    // Both consumers always verify the bytes, including on hits. Admission
    // has its own check so a bad read cannot contaminate the private copy.
    if (!reuse) return bytes;
    assert.ok(isUtf8(bytes) && !bytes.includes(0) && blobId(bytes) === oid, "Unverified blob");
    if (stats.entries >= maxEntries || stats.bytes + bytes.length > maxBytes) {
      stats.bypass++;
      return bytes;
    }
    if (!store) stores.set(dir, new Map());
    stores.get(dir).set(oid, Buffer.from(bytes));
    stats.entries++;
    stats.bytes += bytes.length;
    return bytes;
  }

  return { reader: { repo: f.repo, git, readBlob }, stats };
}
