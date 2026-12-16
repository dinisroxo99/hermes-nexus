// Only trusted disposable repositories. Retain one complete, bounded
// listing for the current clone, tree and directory. Never retain a VM.
import assert from "node:assert/strict";
import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { relative } from "node:path";
import { listingBudget, treeListingBytes } from "../../tests/helpers/git-fixture.js";
import { batchReader } from "./contract-blob-reader.mjs";
import { taskPaths } from "./contract-task-paths.mjs";

export const treeEntryLimit = 512;
const now = process.hrtime.bigint;

export function parseListing(bytes, prefix, onEntryLimit, onByteLimit, wide = false) {
  const probe = typeof onByteLimit === "function";
  const budget = listingBudget(probe && wide ? "wide" : probe);
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > budget ||
      bytes.at(-1) !== 0 || !isUtf8(bytes)) return null;
  const entries = new Map();
  const directories = new Set();
  for (const record of bytes.toString("utf8", 0, bytes.length - 1).split("\0")) {
    const match = /^100644 blob ([0-9a-f]{40})\t([a-zA-Z0-9_./-]+)$/.exec(record);
    if (!match || /^0+$/.test(match[1])) return null;
    if (!probe && entries.size >= treeEntryLimit) {
      onEntryLimit?.();
      return null;
    }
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
  // Only a complete, validated listing can change policy across tasks.
  // Extra transport bytes or excess entries never supply a module.
  if (bytes.length > treeListingBytes) {
    onByteLimit();
    return null;
  }
  if (entries.size > treeEntryLimit) {
    onEntryLimit?.();
    return null;
  }
  return entries;
}

export function treeReader(f, { reuse, indexed, rememberOverflow = false, paths,
  skipAfterBuffer = false, collectAfterBuffer = false }) {
  const { reader, stats } = batchReader(f, reuse);
  const individual = reader.git;
  const evidence = createHash("sha256");
  const listings = { calls: 0, ns: 0, invalid: 0, bytes: 0, entries: 0, served: 0, missing: 0 };
  stats.listings = listings;
  const overflow = { entries: 0, bytes: 0, skipped: 0 };
  const oversized = new Set();
  let active;
  let exactOnly = false;
  let collected;

  function load(dir, tree, prefix, probe = false, transport) {
    // A hint can only suppress an optional listing. The original individual
    // lookup and all source checks still run for every requested module.
    const key = rememberOverflow && JSON.stringify([dir, tree, prefix]);
    const candidates = collected ? collected.forVisit(prefix) : paths;
    if (exactOnly || (collected && !candidates) || (key && oversized.has(key))) {
      overflow.skipped++;
      return null;
    }
    function exceeded(limit) {
      overflow[limit]++;
      if (key && oversized.size < 5) oversized.add(key);
    }
    listings.calls++;
    const start = now();
    let bytes;
    try {
      if (collected) collected.stats.literalCalls++;
      bytes = candidates ? f.listPaths(tree, candidates, dir) : f.listTree(tree, prefix, dir, probe);
      if (transport && Buffer.isBuffer(bytes)) transport.received = bytes.length;
    } catch (error) {
      if (transport) transport.failure = error.code === "ENOBUFS" ? "buffer" : "git";
      // Only a base probe can suppress later optional listings. This
      // reader belongs to one task and never transfers an uncertain hint.
      if (probe && skipAfterBuffer && error.code === "ENOBUFS") exactOnly = true;
      // An unavailable or oversized listing falls back to the exact lookup.
      if (!probe && error.code === "ENOBUFS") exceeded("bytes");
      listings.invalid++;
      return null;
    } finally {
      listings.ns += Number(now() - start);
    }
    const entries = parseListing(bytes, prefix, () => exceeded("entries"),
      probe ? () => exceeded("bytes") : undefined, probe === "wide");
    if (!entries || (candidates && [...entries.keys()].some((path) => !candidates.includes(path)))) {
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
    if (entry === undefined) {
      entry = individual(args, dir);
      collected?.record(name);
    }
    // Relative clone names stay stable across disposable fixture roots.
    evidence.update(JSON.stringify([relative(f.root, dir), tree, name, entry]) + "\n");
    return entry;
  };
  function prime(tree, prefix, { wide = false, transport } = {}) {
    assert.ok(indexed && !paths && !rememberOverflow && !active);
    assert.match(tree, /^[0-9a-f]{40}$/);
    assert.ok(prefix === "src" || prefix === "source");
    const probe = wide ? "wide" : true;
    if (transport) transport.budget = listingBudget(probe);
    active = { dir: f.repo, tree, prefix, entries: load(f.repo, tree, prefix, probe, transport) };
    if (collectAfterBuffer && transport?.failure === "buffer") {
      collected = taskPaths(prefix);
      stats.collection = collected.stats;
    }
    return overflow.bytes ? "bytes" : overflow.entries ? "entries" : null;
  }
  // The sequence already confirmed overflow. Use the actual base visit
  // for discovery without issuing another directory listing.
  function collectBase(tree, prefix) {
    assert.ok(indexed && !paths && !rememberOverflow && !active);
    assert.match(tree, /^[0-9a-f]{40}$/);
    assert.ok(prefix === "src" || prefix === "source");
    active = { dir: f.repo, tree, prefix, entries: null };
    collected = taskPaths(prefix);
    stats.collection = collected.stats;
  }
  return { reader, stats, overflow, prime, collectBase, finish() { stats.evidence = evidence.digest("hex"); } };
}
