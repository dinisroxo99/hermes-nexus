import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { positionCases, verifyPosition } from "../scripts/benchmarks/blob-position-cases.mjs";
import { blobTransport } from "../scripts/benchmarks/contract-batch-blobs.mjs";
import { sizedGroups } from "../scripts/benchmarks/contract-sized-blobs.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";
import { matchedPositions } from "../scripts/benchmarks/measure-blob-position.mjs";
import { positionReport } from "../scripts/benchmarks/check-blob-position.mjs";

const load = (name) => JSON.parse(readFileSync(new URL(
  "../docs/development/blob-position-" + name + ".json", import.meta.url)));

test("Ends moves only the first and last large objects without mutating listing order", () => {
  for (const [sizes, expected] of [
    [[], []], [[9, 6, 8], [0, 1, 2]], [[9, 65536, 8, 65535], [0, 1, 2, 3]],
    [[65536, 2, 65537], [0, 1, 2]], [[3, 65536, 2, 65536, 1], [1, 0, 2, 4, 3]],
    [[3, 65537, 2, 120000, 6, 65536, 5], [1, 0, 2, 3, 4, 6, 5]]
  ]) {
    const ids = Object.freeze(sizes.map((_, i) => String(i)));
    const lengths = new Map(ids.map((id, i) => [id, sizes[i]]));
    const { groups } = sizedGroups(ids, lengths, "ends");
    assert.deepEqual(groups.flatMap((g) => g.ids.map(Number)), expected);
    assert.ok(groups.every((g) => g.bytes <= 262144));
  }
});

test("reordered groups still split on exact reply and object limits", () => {
  for (const extra of [0, 1]) {
    // The four headers each contain a full SHA-1 object ID.
    const [a, b, c, d] = [..."abcd"].map((char) => char.repeat(40));
    const lengths = new Map([[a, 1], [b, 130000], [c, 131936 + extra], [d, 1]]);
    const { groups } = sizedGroups([...lengths.keys()], lengths, "ends");
    assert.deepEqual(groups.map((g) => g.ids), extra ? [[b, a, d], [c]] : [[b, a, d, c]]);
    if (!extra) assert.equal(groups[0].bytes, 262144);
  }
  const ids = Array.from({ length: 42 }, (_, i) => String(i));
  const lengths = new Map(ids.map((id, i) => [id, [1, 3].includes(i) ? 65536 : 1]));
  const { groups } = sizedGroups(ids, lengths, "ends");
  assert.deepEqual(groups.map((g) => g.ids.length), [24, 18]);
  assert.equal(groups[0].ids[0], "1");
  assert.equal(groups[1].ids.at(-1), "3");
});

function setup(corrupt) {
  const sources = [7, 136000, 3, 137000, 2].map((n, i) => Buffer.alloc(n, 65 + i));
  const ids = sources.map(blobId);
  const names = sources.map((_, i) => "source/file" + i + ".js");
  const calls = [];
  const f = {
    repo: "base",
    listPaths(_, paths, dir, long) {
      assert.equal(long, true);
      return Buffer.from(paths.map((path, i) =>
        "100644 blob " + ids[i] + " " + String(sources[i].length).padStart(7) + "\t" + path + "\0").join(""));
    },
    readBlob(id, dir) {
      calls.push([dir, ids.indexOf(id)]);
      return sources[ids.indexOf(id)];
    },
    readBlobs(group, dir) {
      calls.push([dir, ...group.map((id) => ids.indexOf(id))]);
      const raw = Buffer.concat(group.map((id) => {
        const bytes = sources[ids.indexOf(id)];
        return Buffer.concat([Buffer.from(id + " blob " + bytes.length + "\n"), bytes, Buffer.from("\n")]);
      }));
      return corrupt ? raw.subarray(0, -1) : raw;
    }
  };
  const { fixture, stats, close } = blobTransport(f, "ends");
  return { calls, stats, close, visit(dir, requested) {
    fixture.listPaths("a".repeat(40), names, dir);
    for (const i of requested) assert.deepEqual(fixture.readBlob(ids[i], dir), sources[i]);
  } };
}

test("reordered replies preserve layout, clone boundaries and the expiry of unused contents", () => {
  const { visit, calls, close, stats } = setup(false);
  visit("left", [2, 1, 0]);
  visit("right", [3, 4]);
  visit("left", [4]);
  close();
  assert.deepEqual(calls, [
    ["left", 1, 0, 2, 4], ["right", 3], ["right", 1, 0, 2, 4], ["left", 3, 4]
  ]);
  assert.deepEqual(stats.layout, [[7, 136000, 3, null, null], [null, null, null, 137000, 2], [null, 2]]);
  assert.equal(stats.unusedBytes, 2 + 136010 + 137000);
});

test("a truncated reordered reply never serves a member and retries only requested objects", () => {
  const { visit, calls, close, stats } = setup(true);
  visit("left", [4, 0]);
  close();
  assert.deepEqual(calls, [["left", 1, 0, 2, 4], ["left", 4], ["left", 0]]);
  assert.equal(stats.rejected, 1);
  assert.equal(stats.fallback, 2);
  assert.equal(stats.served + stats.unusedBytes, 0);
});

test("all placements preserve the unpadded edit and detect altered path, demand or object evidence", () => {
  const cases = matchedPositions();
  const specs = positionCases();
  assert.equal(cases.length, 12);
  for (const [i, { item, reference }] of cases.entries()) {
    verifyPosition(specs[i], reference);
    assert.equal(item.kib, i < 6 ? 96 : 132);
    assert.equal(item.position, ["outer", "gaps", "used"][Math.floor(i / 2) % 3]);
    const used = reference.visits[3].demand.map((j) => reference.graph.paths[j]);
    assert.deepEqual(item.padded.map((p) => used.includes(p)), Array(2).fill(Boolean(item.retain || item.position === "used")));
  }
  for (const mutate of [
    (r) => { r.graph.paths.reverse(); },
    (r) => { r.visits[1].demand.reverse(); },
    (r) => { r.visits[3].objects[3][1]--; },
    (r) => { r.visits[4].objects[0][0] = "1".repeat(40); },
    (r) => { r.runs.forward.results.even = true; }
  ]) {
    const changed = structuredClone(cases[8].reference);
    mutate(changed);
    assert.throws(() => verifyPosition(specs[8], changed));
  }
});

test("replay reconstructs calls, pending blocks, pipe bytes and paired savings in both orders", () => {
  const sessions = [load("forward"), load("reverse")];
  const report = positionReport(...sessions);
  assert.deepEqual(report, load("results"));
  assert.equal(report.results.filter((r) => r.primary).length, 2);
  for (const [i, session] of sessions.entries()) {
    for (const { id, rounds } of session.results) {
      const row = report.results.find((x) => x.id === id);
      const { metrics, results } = row.summaries[i];
      const totals = {};
      for (const [arm, metric] of Object.entries(metrics)) {
        totals[arm] = rounds.map((r) => {
          const s = r.find((x) => x.arm === arm);
          const t = s.transport;
          assert.equal(metric.calls, t.exact + t.groups.length + 10);
          const overhead = 41 * (s["rev-parse"].calls + s["write-tree"].calls);
          const listing = s.listings.bytes + s.listings.entries * 8;
          assert.equal(metric.pipeBytes, overhead + listing + t.sent + t.received + t.exactBytes);
          assert.equal(metric.blocked, t.sizing.blocked);
          assert.equal(metric.unusedBytes, t.unusedBytes);
          assert.equal(t.rejected + t.fallback, 0);
          assert.ok(t.sizing.planned.every((n) => n <= 262144));
          if (row.position === "outer" && arm === "ends") {
            assert.equal(s.requests, r.find((x) => x.arm === "sized").requests);
          }
          return s.total;
        });
      }
      for (const [key, result] of Object.entries(results)) {
        const [after, other] = key.split("Vs");
        const before = other.toLowerCase();
        const delta = totals[before].map((t, i) => t - totals[after][i]);
        assert.equal(result.saving, delta.reduce((a, b) => a + b));
        assert.equal(result.wins, delta.filter((n) => n > 0).length);
        assert.equal(result.passes, result.wins >= 7 && result.saving > 0);
        assert.equal(row.repeatable[key], row.summaries.every((r) => r.results[key].passes));
      }
      if (row.primary) {
        assert.equal(metrics.sized.blocked, 3);
        assert.equal(metrics.sized.calls, row.retained ? 54 : 43);
        assert.equal(metrics.demand.calls, row.retained ? 21 : 19);
        for (const arm of ["demand", "ends"]) {
          assert.equal(metrics[arm].blocked, 0);
          assert.ok(row.vsSized[arm].fewerBlocks && row.vsSized[arm].fewerCalls);
        }
      }
    }
  }
});

test("replay rejects altered positions, missing visits, uncharged bytes and reordered requests", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (f) => { f.referenceSha256 = "0".repeat(64); },
    (f) => { f.results.reverse(); },
    (_, s) => { s.requests = "0".repeat(64); },
    (_, s) => { s.transport.sizing.blocked++; },
    (_, s) => { s.transport.sizing.bytes--; },
    (_, s) => { s.transport.layout.pop(); },
    (_, s) => { s.transport.unusedBytes--; },
    (_, s) => { s.transport.sent--; }
  ]) {
    const forward = load("forward");
    const row = forward.results.find((x) => x.id === "ramda-132-gaps");
    mutate(forward, row.rounds[0].find((s) => s.arm === "ends"));
    assert.throws(() => positionReport(forward, reverse));
  }
});
