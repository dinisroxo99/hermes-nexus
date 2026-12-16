import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blobTransport } from "../scripts/benchmarks/contract-batch-blobs.mjs";
import { sizedGroups } from "../scripts/benchmarks/contract-sized-blobs.mjs";
import { predictGraphRequests } from "../scripts/benchmarks/check-shrinking-graphs.mjs";
import { demandReport } from "../scripts/benchmarks/check-demand-blobs.mjs";
import { pairedCases } from "../scripts/benchmarks/measure-demand-blobs.mjs";
import { verifyPair } from "../scripts/benchmarks/demand-blob-cases.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

const cutoff = 65536;
const tree = "a".repeat(40);
const load = (name) => JSON.parse(readFileSync(new URL(
  "../docs/development/demand-blobs-" + name + ".json", import.meta.url)));

test("the cutoff applies to payload, and only Demand packs small objects across gaps", () => {
  const lengths = new Map([["a", cutoff - 1], ["b", cutoff], ["c", cutoff + 1], ["d", 3]]);
  const plan = (arm) => sizedGroups([...lengths.keys()], lengths, arm).groups.map((g) => g.ids);
  assert.deepEqual(plan("sized"), [["a", "b", "c", "d"]]);
  assert.deepEqual(plan("fence"), [["a"], ["b"], ["c"], ["d"]]);
  assert.deepEqual(plan("demand"), [["a", "d"], ["b"], ["c"]]);
});

test("resuming a small group respects both the reply budget and the 24-object cap", () => {
  for (const [size, width] of [[cutoff - 1, 3], [1, 24]]) {
    const ids = Array.from({ length: 60 }, (_, i) => String(i));
    const lengths = new Map(ids.map((id, i) => [id, i % 2 ? cutoff : size]));
    const { groups } = sizedGroups(ids, lengths, "demand");
    const small = groups.filter((g) => g.payload !== cutoff);
    assert.deepEqual(small.flatMap((g) => g.ids), ids.filter((_, i) => i % 2 === 0));
    assert.equal(small[0].ids.length, width);
    assert.ok(groups.every((g) => g.ids.length <= width && g.bytes <= 262144));
  }
});

function setup(arm, fault) {
  const names = ["src/a.js", "src/b.js", "src/c.js", "src/d.js"];
  const sources = [7, cutoff, 5, cutoff + 1].map((n, i) => Buffer.alloc(n, 65 + i));
  const ids = sources.map(blobId);
  const calls = [];
  const f = {
    repo: "left",
    listPaths(_, paths, dir, long) {
      assert.equal(long, true);
      return Buffer.from(paths.map((path, i) => {
        const length = sources[i].length + Number(fault === "length" && i === 2);
        return "100644 blob " + ids[i] + " " + String(length).padStart(7) + "\t" + path + "\0";
      }).join(""));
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
      return fault === "truncated" ? raw.subarray(0, -1) : raw;
    }
  };
  const { fixture, stats, close } = blobTransport(f, arm);
  return { calls, stats, close, visit(dir, requested) {
    fixture.listPaths(tree, names, dir);
    for (const i of requested) assert.deepEqual(fixture.readBlob(ids[i], dir), sources[i]);
  } };
}

test("singletons are never prefetched and a gap does not reorder the measured layout", () => {
  for (const arm of ["demand", "fence"]) {
    const { visit, calls, close, stats } = setup(arm);
    visit("left", [2, 1, 0]);
    close();
    assert.deepEqual(calls, arm === "demand"
      ? [["left", 0, 2], ["left", 1]]
      : [["left", 2], ["left", 1], ["left", 0]]);
    assert.deepEqual(stats.layout, [[7, cutoff, 5, null]]);
    assert.equal(stats.unusedBytes, 0);
  }
  const onlyLarge = setup("demand");
  onlyLarge.visit("left", [3]);
  onlyLarge.close();
  assert.deepEqual(onlyLarge.calls, [["left", 3]]);
});

test("discarded small objects and demanded singletons never leak across clones or tasks", () => {
  for (let i = 0; i < 2; i++) {
    const { visit, calls, close, stats } = setup("demand");
    visit("left", [2, 1]);
    visit("right", [0, 1]);
    visit("left", [0]);
    close();
    assert.equal(stats.unusedBytes, 12);
    assert.deepEqual(calls, [["left", 0, 2], ["left", 1], ["right", 0, 2], ["right", 1], ["left", 0]]);
  }
});

test("a faulty batch spanning a gap serves no bytes and retries only demanded objects", () => {
  for (const fault of ["length", "truncated"]) {
    const { visit, calls, close, stats } = setup("demand", fault);
    visit("left", [0, 3, 2]);
    close();
    assert.deepEqual(calls, [["left", 0, 2], ["left", 0], ["left", 3], ["left", 2]]);
    assert.equal(stats.served, 0);
    assert.equal(stats.rejected, 1);
    assert.equal(stats.fallback, 2);
    assert.equal(stats.sizing.mismatches, Number(fault === "length"));
  }
});

test("replay subtracts served payload and keeps a blocked group individual until the next visit", () => {
  function replay(extra, demand) {
    const objects = [120000, 140000, 121144 + extra, 1000].map((n, i) => [String(i), n]);
    const visits = [{ clone: "one", objects, demand }];
    return predictGraphRequests({ graph: { paths: objects.map((_, i) => "src/" + i + ".js") }, visits }, "sized", 24).t;
  }
  const fits = replay(0, [0, 2, 1, 3]);
  assert.equal(fits.sizing.blocked, 0);
  assert.deepEqual(fits.groups, [2, 2]);
  const blocked = replay(1, [0, 2, 1, 3]);
  assert.equal(blocked.sizing.blocked, 1);
  assert.deepEqual(blocked.groups, [2]);
  assert.equal(blocked.exact, 2);
  assert.equal(blocked.fallback, 0);
  assert.equal(blocked.unusedBytes, 0);
  assert.deepEqual(replay(1, [0, 1, 2, 3]).groups, [2, 2]);
});

test("retained imports preserve every base, regression and merge outcome", () => {
  const cases = pairedCases();
  assert.equal(cases.length, 12);
  for (let i = 0; i < cases.length; i += 2) {
    const { item, reference } = cases[i + 1];
    const original = cases[i].reference;
    verifyPair(item, reference, original);
    const changed = structuredClone(reference);
    changed.visits[1].demand.reverse();
    assert.throws(() => verifyPair(item, changed, original));
    assert.ok(original.visits.some((v) => v.demand.length < original.graph.paths.length));
  }
});

test("the separate internal-gap probe exercises different request orders and pending limits", () => {
  const gaps = load("gaps");
  assert.deepEqual(gaps.map((r) => r.id), ["ramda-132-gaps", "ramda-132-gaps-retained"]);
  for (const [i, row] of gaps.entries()) {
    const { sized, fence, demand } = row.metrics;
    assert.equal(sized.blocked, 3);
    assert.equal(fence.blocked + demand.blocked, 0);
    assert.notEqual(fence.requests, demand.requests);
    assert.equal(sized.neededBytes, demand.neededBytes);
    assert.equal(fence.neededBytes, demand.neededBytes);
    assert.equal(demand.calls, i ? 21 : 19);
    assert.ok(demand.calls < fence.calls && fence.calls < sized.calls);
    assert.ok(i ? demand.unusedBytes === 0 : fence.unusedBytes < demand.unusedBytes);
    const original = pairedCases()[10 + i].reference;
    for (const [key, run] of Object.entries(original.runs)) assert.deepEqual(row.runs[key].results, run.results);
  }
});

test("replay includes every listing, request, identity, response and paired comparison", () => {
  const sessions = [load("forward"), load("reverse")];
  const report = demandReport(...sessions);
  assert.deepEqual(report, load("results"));
  assert.equal(report.results.filter((x) => x.primary).length, 2);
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
          const listing = s.listings.bytes + (arm === "single" ? 0 : s.listings.entries * 8);
          assert.equal(metric.pipeBytes, overhead + listing + t.sent + t.received + t.exactBytes);
          assert.equal(t.rejected + t.fallback, 0);
          if (arm === "demand") assert.equal(s.requests, r.find((x) => x.arm === "fence").requests);
          return s.total;
        });
      }
      for (const [arm, result] of Object.entries(results)) {
        const delta = totals[arm].map((t, i) => t - totals.demand[i]);
        assert.equal(result.saving, delta.reduce((a, b) => a + b));
        assert.equal(result.wins, delta.filter((n) => n > 0).length);
        assert.equal(result.passes, result.wins >= 7 && result.saving > 0);
      }
      if (row.primary) {
        assert.ok(row.vsSized.unusedSaved > 0 && row.vsSized.pipeSaved > 0);
        assert.equal(row.vsSized.extraCalls, 2);
      }
    }
  }
});

test("replay rejects altered traces, skipped controls and hidden traffic", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (f) => { f.referenceSha256 = "0".repeat(64); },
    (f) => { f.results.pop(); },
    (_, s) => { s.requests = "0".repeat(64); },
    (_, s) => { s.transport.sizing.blocked++; },
    (_, s) => { s.transport.sizing.bytes--; },
    (_, s) => { s.transport.exactBytes--; },
    (_, s) => { s.transport.unusedBytes--; },
    (_, s) => { s.transport.sent--; }
  ]) {
    const forward = load("forward");
    const row = forward.results.find((x) => x.id === "ramda-132");
    mutate(forward, row.rounds[0].find((s) => s.arm === "demand"));
    assert.throws(() => demandReport(forward, reverse));
  }
});
