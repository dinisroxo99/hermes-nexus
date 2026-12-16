import assert from "node:assert/strict";
import { isUtf8 } from "node:buffer";
import { batchObjects, batchOutputBytes } from "../../tests/helpers/git-fixture.js";
import { framedBytes, sizedGroups, sizedListing } from "./contract-sized-blobs.mjs";
import { parseListing } from "./contract-tree-reader.mjs";
import { blobId } from "./select-merge-checks.mjs";

const now = process.hrtime.bigint;

// Parse content by byte length. Even a bad delimiter on the last record
// invalidates the first record. No candidate escapes before validation.
export function decodeBlobs(ids, raw) {
  if (!Buffer.isBuffer(raw) || raw.length > batchOutputBytes ||
      ids.length < 2 || ids.length > batchObjects || new Set(ids).size !== ids.length) return null;
  let offset = 0;
  const blobs = new Map();
  for (const id of ids) {
    const newline = raw.indexOf(10, offset);
    if (newline < 0 || newline - offset > 52) return null;
    const header = /^([a-f0-9]{40}) blob (0|[1-9][0-9]{0,5})$/.exec(raw.toString("latin1", offset, newline));
    if (!header || header[1] !== id) return null;
    const end = newline + 1 + Number(header[2]);
    if (raw[end] !== 10) return null;
    const bytes = raw.subarray(newline + 1, end);
    if (!isUtf8(bytes) || bytes.includes(0) || blobId(bytes) !== id) return null;
    blobs.set(id, Buffer.from(bytes));
    offset = end + 1;
  }
  return offset === raw.length ? blobs : null;
}

export const widths = { single: 1, four: 4, batch: 24, cut: 24, trim: 24,
  sized: 24, fence: 24, demand: 24, ends: 24 };

// Wrap only the fixture calls made on cache misses. The existing reader
// still checks each requested object and owns the per-clone byte cache.
export function blobTransport(f, arm, { reconsider = false } = {}) {
  assert.ok(Object.hasOwn(widths, arm));
  const width = widths[arm];
  const stats = { width, layout: [], groups: [], sent: 0, received: 0, removed: 0,
    rejected: 0, fallback: 0, exact: 0, exactBytes: 0, served: 0, servedBytes: 0,
    unused: 0, unusedBytes: 0, batchNs: 0, exactNs: 0 };
  const seen = new Map();
  const sizing = ["sized", "fence", "demand", "ends"].includes(arm) ? { calls: 0, bytes: 0, invalid: 0, splits: 0,
    planned: [], mismatches: 0, blocked: 0 } : null;
  if (sizing) stats.sizing = sizing;
  assert.ok(!reconsider || sizing, "Reconsideration requires a sized listing");
  if (reconsider) stats.reconsider = { blockedGroups: 0, recovered: 0, peak: 0 };
  // Only this task can stop grouping, and only in the affected clone.
  const suspended = arm === "trim" ? new Set() : null;
  if (suspended) stats.individualVisits = 0;
  let active;
  function close() {
    if (!active) return;
    stats.unused += active.pending.size;
    stats.unusedBytes += active.bytes;
    if (active.pending.size || active.failed) suspended?.add(active.dir);
    active = undefined;
  }

  function listPaths(tree, names, dir = f.repo) {
    close();
    let raw, lengths;
    if (sizing) {
      sizing.calls++;
      let long;
      try {
        long = f.listPaths(tree, names, dir, true);
      } catch (error) {
        sizing.invalid++;
        if (Buffer.isBuffer(error.stdout)) sizing.bytes += error.stdout.length;
        throw error;
      }
      if (Buffer.isBuffer(long)) sizing.bytes += long.length;
      const listing = sizedListing(long, names);
      if (!listing) {
        sizing.invalid++;
        return null;
      }
      ({ raw, lengths } = listing);
    } else {
      raw = f.listPaths(tree, names, dir);
    }
    const entries = parseListing(raw, names[0].split("/")[0], () => {});
    if (!entries || [...entries.keys()].some((p) => !names.includes(p))) return raw;
    const ids = [...new Set([...entries.values()].map((line) => line.slice(12, 52)))]
      .filter((id) => !seen.get(dir)?.has(id));
    const sizes = Array(ids.length).fill(null);
    stats.layout.push(sizes);
    active = { dir, pending: new Map(), bytes: 0, groups: new Map(), failed: false, lengths };
    if (sizing) {
      const { groups, splits } = sizedGroups(ids, lengths, arm);
      sizing.splits += splits;
      // Demand and Ends may group non-adjacent objects. Keep the original
      // listing order in the evidence even for skipped singletons.
      const positions = new Map(ids.map((id, i) => [id, i]));
      for (const group of groups) {
        for (const id of group.ids) active.groups.set(id, { group, sizes, index: positions.get(id) });
      }
      return raw;
    }
    const step = suspended?.has(dir) ? 1 : width;
    if (suspended && step === 1) stats.individualVisits++;
    for (let i = 0; i < ids.length; i += step) {
      const group = { ids: ids.slice(i, i + step), attempted: false, failed: false };
      for (const [j, id] of group.ids.entries()) active.groups.set(id, { group, sizes, index: i + j });
    }
    return raw;
  }

  function request(group) {
    group.attempted = true;
    const { ids } = group;
    if (sizing) sizing.planned.push(group.bytes);
    stats.groups.push(ids.length);
    stats.sent += 41 * ids.length;
    const start = now();
    let raw;
    try {
      raw = f.readBlobs(ids, active.dir);
    } catch (error) {
      if (Buffer.isBuffer(error.stdout)) stats.received += error.stdout.length;
      return false;
    } finally {
      stats.batchNs += Number(now() - start);
    }
    if (!Buffer.isBuffer(raw)) return false;
    stats.received += raw.length;
    if (arm === "cut" && stats.groups.length === 1 && raw.length) {
      stats.removed++;
      raw = raw.subarray(0, -1);
    }
    const blobs = decodeBlobs(ids, raw);
    if (!blobs) return false;
    if (sizing && ids.some((id) => blobs.get(id).length !== active.lengths.get(id))) {
      sizing.mismatches++;
      return false;
    }
    let size = 0;
    for (const bytes of blobs.values()) size += bytes.length;
    if (active.bytes + size > batchOutputBytes) return false;
    active.bytes += size;
    if (reconsider) {
      stats.reconsider.peak = Math.max(stats.reconsider.peak, active.bytes);
      if (group.deferred) stats.reconsider.recovered++;
    }
    for (const [id, bytes] of blobs) active.pending.set(id, bytes);
    return true;
  }

  function readBlob(id, dir = f.repo) {
    if (active && active.dir !== dir) close();
    const slot = active?.groups.get(id);
    const group = slot?.group;
    if (group && group.ids.length > 1 && !group.attempted) {
      if (sizing && active.bytes + group.payload > batchOutputBytes) {
        sizing.blocked++;
        if (reconsider) {
          // No batch was sent. Remove only the object read individually
          // and leave the remaining slots pointing at the smaller group.
          if (!group.deferred) stats.reconsider.blockedGroups++;
          group.deferred = true;
          group.ids = group.ids.filter((member) => member !== id);
          const length = active.lengths.get(id);
          group.payload -= length;
          group.bytes -= framedBytes(id, length);
          slot.group = undefined;
        } else {
          group.attempted = true;
        }
      } else if (!request(group)) {
        group.failed = true;
        active.failed = true;
        stats.rejected++;
      }
    }
    let bytes = active?.pending.get(id);
    if (bytes) {
      active.pending.delete(id);
      active.bytes -= bytes.length;
      stats.served++;
      stats.servedBytes += bytes.length;
    } else {
      if (group?.failed) stats.fallback++;
      stats.exact++;
      const start = now();
      try {
        bytes = f.readBlob(id, dir);
      } finally {
        stats.exactNs += Number(now() - start);
      }
      stats.exactBytes += bytes.length;
    }
    if (slot) slot.sizes[slot.index] = bytes.length;
    if (!seen.has(dir)) seen.set(dir, new Set());
    seen.get(dir).add(id);
    return bytes;
  }

  return { fixture: { ...f, listPaths, readBlob }, stats, close };
}
