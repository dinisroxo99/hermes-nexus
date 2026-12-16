import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { blobTransport } from "../scripts/benchmarks/contract-batch-blobs.mjs";
import { reconstruct, recoveryReport } from "../scripts/benchmarks/check-reconsider-groups.mjs";
import { replayGroups } from "../scripts/benchmarks/replay-reconsider-groups.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

function setup(sizes, { reconsider = true, corrupt = false } = {}) {
  const buffers = sizes.map((n, i) => Buffer.alloc(n, 65 + i));
  const names = sizes.map((_, i) => "src/f" + i + ".js");
  const ids = buffers.map(blobId);
  const listing = Buffer.from(names.map((path, i) =>
    "100644 blob " + ids[i] + " " + String(sizes[i]).padStart(7) + "\t" + path + "\0").join(""));
  const calls = [];
  const { fixture, stats, close } = blobTransport({
    repo: "left",
    listPaths() { return listing; },
    readBlob(id) {
      const i = ids.indexOf(id);
      calls.push([i]);
      return buffers[i];
    },
    readBlobs(group) {
      const indices = group.map((id) => ids.indexOf(id));
      calls.push(indices);
      const raw = Buffer.concat(indices.flatMap((i) => [
        Buffer.from(ids[i] + " blob " + sizes[i] + "\n"), buffers[i], Buffer.from("\n")
      ]));
      return corrupt && calls.length === 3 ? raw.subarray(0, -1) : raw;
    }
  }, "sized", { reconsider });
  function visit(order, dir) {
    fixture.listPaths("a".repeat(40), names, dir);
    for (const i of order) assert.ok(fixture.readBlob(ids[i], dir).equals(buffers[i]));
  }
  const row = { objects: ids.map((id, i) => [id, sizes[i]]), listingBytes: listing.length };
  return { calls, stats, visit, close, row };
}

test("only sized transports can reconsider a blocked request", () => {
  assert.throws(() => blobTransport({}, "batch", { reconsider: true }), /sized listing/);
  assert.equal(blobTransport({}, "sized").stats.reconsider, undefined);
});

test("admit exactly at the pending limit and recompute framing one byte over it", () => {
  for (const extra of [0, 1]) {
    const sizes = [120000, 140000, 50000, 50000, 22144 + extra];
    const { visit, calls, stats, close } = setup(sizes);
    visit([0, 3, 1, 2, 4]);
    close();
    assert.deepEqual(calls, extra ? [[0, 1], [3], [2, 4]] : [[0, 1], [2, 3, 4]]);
    assert.equal(stats.sizing.planned[1], extra ? 72145 + 2 * 53 : 122144 + 3 * 53);
    assert.deepEqual(stats.layout, [sizes]);
    assert.deepEqual(stats.reconsider, { blockedGroups: extra, recovered: extra,
      peak: extra ? 260000 : 262144 });
    assert.equal(stats.unused, 0);
  }
});

test("a second denial removes another member while preserving the original order", () => {
  const { visit, calls, stats } = setup([120000, 140000, 10000, 10000, 50000, 70000]);
  visit([0, 3, 2, 5, 4, 1]);
  assert.deepEqual(calls, [[0, 1], [3], [2], [4, 5]]);
  assert.equal(stats.sizing.blocked, 2);
  assert.deepEqual(stats.reconsider, { blockedGroups: 1, recovered: 1, peak: 260000 });
});

test("a damaged recovered reply fails the entire request without another batch", () => {
  const { visit, calls, stats } = setup([120000, 140000, 50000, 50000, 22145], { corrupt: true });
  visit([0, 3, 1, 2, 4]);
  assert.deepEqual(calls, [[0, 1], [3], [2, 4], [2], [4]]);
  assert.equal(stats.rejected, 1);
  assert.equal(stats.fallback, 2);
  assert.equal(stats.reconsider.recovered, 0);
});

test("abandon deferred and pending state when moving to another clone", () => {
  const { visit, calls, stats, close } = setup([120000, 140000, 50000, 50000, 22145]);
  visit([0, 3, 3]);
  visit([4, 3, 2, 1, 0], "right");
  close();
  assert.deepEqual(calls, [[0, 1], [3], [3], [2, 3, 4], [0, 1]]);
  assert.equal(stats.unusedBytes, 140000);
  assert.equal(stats.reconsider.recovered, 0);
});

test("recovering a group can displace a larger group and cost two additional reads", () => {
  const sizes = [90000, 150000, 130000, 1000, 70000, 62000, 1000, 1000, 140000];
  const order = [0, 2, 1, 3, 6, 7, 5, 8, 4];
  for (const reconsider of [false, true]) {
    const { visit, calls, stats, row } = setup(sizes, { reconsider });
    visit(order);
    const expected = reconsider ? [[0, 1], [2], [3, 4], [6], [7], [5], [8]]
      : [[0, 1], [2], [3], [5, 6, 7, 8], [4]];
    assert.deepEqual(calls, expected);
    const { trace } = reconstruct(row, order, "sized", reconsider);
    assert.deepEqual(trace.requests, expected);
    assert.deepEqual(trace.blocked, reconsider ? [2, 6, 7, 5] : [2]);
    assert.equal(stats.sizing.blocked, trace.blocked.length);
    assert.equal(stats.unused, 0);
  }
});

function saved(kind) {
  return JSON.parse(readFileSync(new URL("../docs/development/reconsider-groups-" + kind + ".json", import.meta.url)));
}

test("replay preserved orders and independently verify both admission policies", () => {
  const raw = saved("traces");
  assert.deepEqual(replayGroups(), raw);
  const result = recoveryReport(raw);
  assert.deepEqual(result, saved("results"));
  assert.deepEqual(result.consistent.toSorted(), ["demand", "ends", "fence", "sized"]);
  for (const [set, cases] of [[result.primary, 28], [result.variants, 448]]) {
    for (const pair of Object.values(set)) {
      assert.equal(pair.fewer + pair.same + pair.more, cases);
      assert.equal(pair.more, 0);
      assert.ok(pair.addedBytes > 0 && pair.higherPeak > 0 && pair.progressive.peak <= 262144);
    }
  }
});

test("reject changed identity, order, admissions, occupancy and traffic", () => {
  for (const mutate of [
    (raw) => { raw.baselineSha256 = "0".repeat(64); },
    (_, trial) => { trial.order = "other"; },
    (_, __, trace) => { trace.requests[0].pop(); },
    (_, __, trace) => { trace.blocked.push(0); },
    (_, __, trace) => { trace.peak++; },
    (_, __, trace) => { trace.pipeBytes++; }
  ]) {
    const raw = saved("traces");
    const trial = raw.roots[0].trials[0];
    mutate(raw, trial, trial.traces.sized);
    assert.throws(() => recoveryReport(raw), assert.AssertionError);
  }
});
