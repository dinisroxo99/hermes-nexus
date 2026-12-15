// Only trusted disposable repositories. Retain one complete, bounded
// listing for the current clone, tree and directory. Never retain a VM.
import assert from "node:assert/strict";
import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { relative } from "node:path";
import { treeListingBytes } from "../../tests/helpers/git-fixture.js";
import { batchReader } from "./contract-blob-reader.mjs";

export const treeEntryLimit = 512;
const now = process.hrtime.bigint;

export function parseListing(bytes, prefix) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > treeListingBytes ||
      bytes.at(-1) !== 0 || !isUtf8(bytes)) return null;
  const entries = new Map();
  const directories = new Set();
  for (const record of bytes.toString("utf8", 0, bytes.length - 1).split("\0")) {
    const match = /^100644 blob ([0-9a-f]{40})\t([a-zA-Z0-9_./-]+)$/.exec(record);
    if (!match || /^0+$/.test(match[1]) || entries.size >= treeEntryLimit) return null;
    const path = match[2];
    if (path.length > 256 || !path.startsWith(prefix + "/") || entries.has(path) || directories.has(path)) return null;
    const parts = path.split("/");
    if (parts.length > 8 || parts.some((part) => !part || part === "." || part === "..")) return null;
    let parent = parts[0];
    for (const part of parts.slice(1)) {
      if (entries.has(parent)) return null;
      directories.add(parent);
      parent += "/" + part;
    }
    entries.set(path, record);
  }
  return entries;
}

export function treeReader(f, { reuse, indexed }) {
  const { reader, stats } = batchReader(f, reuse);
  const individual = reader.git;
  const evidence = createHash("sha256");
  const listings = { calls: 0, ns: 0, invalid: 0, bytes: 0, entries: 0, served: 0, missing: 0 };
  stats.listings = listings;
  let active;

  function load(dir, tree, prefix) {
    listings.calls++;
    const start = now();
    let bytes;
    try {
      bytes = f.listTree(tree, prefix, dir);
    } catch {
      // An unavailable or oversized listing falls back to the exact lookup.
      listings.invalid++;
      return null;
    } finally {
      listings.ns += Number(now() - start);
    }
    const entries = parseListing(bytes, prefix);
    if (!entries) {
      listings.invalid++;
      return null;
    }
    listings.bytes += bytes.length;
    listings.entries += entries.size;
    return entries;
  }

  reader.git = (args, dir = f.repo) => {
    if (args[0] !== "ls-tree") return individual(args, dir);
    const [, tree, separator, name] = args;
    assert.equal(args.length, 4);
    assert.equal(separator, "--");
    assert.match(tree, /^[a-f0-9]{40}$/);
    assert.match(name, /^(?:src|source)\/(?:internal\/)?[a-zA-Z0-9_-]+\.js$/);
    const prefix = name.split("/")[0];
    let entry;
    if (indexed) {
      if (active?.dir !== dir || active.tree !== tree || active.prefix !== prefix) {
        active = { dir, tree, prefix, entries: load(dir, tree, prefix) };
      }
      entry = active.entries?.get(name);
      if (entry) listings.served++;
      else if (active.entries) listings.missing++;
    }
    entry ??= individual(args, dir);
    // Relative clone names stay stable across disposable fixture roots.
    evidence.update(JSON.stringify([relative(f.root, dir), tree, name, entry]) + "\n");
    return entry;
  };
  return { reader, stats, finish() { stats.evidence = evidence.digest("hex"); } };
}
