import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blobTransport } from "../scripts/benchmarks/contract-batch-blobs.mjs";
import { orderReport } from "../scripts/benchmarks/check-import-order.mjs";
import { frozenGraphs, policies, primary, replayOrders, simulate, visitOrder } from "../scripts/benchmarks/replay-import-order.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

const load = (name) => JSON.parse(readFileSync(new URL(
  "../docs/development/import-order-" + name + ".json", import.meta.url)));

test("depth, breadth and priority visits respect discovery, shared children and cycles", () => {
  const edges = { a: ["b", "c"], b: ["d", "a"], c: ["d", "e"], d: ["c"], e: [] };
  const nodes = new Map(Object.entries(edges).map(([name, next]) => [name, { next }]));
  assert.deepEqual(primary.map((order) => visitOrder(nodes, "a", order).join("")),
    ["abdce", "acedb", "abcde", "acbed"]);
  for (let seed = 0; seed < 64; seed++) {
    const order = visitOrder(nodes, "a", seed);
    const ready = new Set(["a"]);
    for (const name of order) {
      assert.ok(ready.has(name));
      for (const child of edges[name]) ready.add(child);
    }
    assert.deepEqual([...order].sort(), [...nodes.keys()]);
    assert.deepEqual(order, visitOrder(nodes, "a", seed));
  }
  assert.throws(() => visitOrder(nodes, "a", -1));
  assert.throws(() => visitOrder(nodes, "a", "unknown"));
});

test("one byte of pressure changes the full group even after earlier members drain", () => {
  const plan = (extra, order) => simulate([120000, 140000, 121144 + extra, 1000]
    .map((n, i) => [String(i).repeat(40), n]), order, "sized");
  assert.deepEqual(plan(0, [0, 2, 1, 3]),
    { requests: [[0, 1], [2, 3]], blocked: [], peak: 262144 });
  assert.deepEqual(plan(1, [0, 2, 1, 3]),
    { requests: [[0, 1], [2], [3]], blocked: [2], peak: 260000 });
  assert.deepEqual(plan(1, [0, 1, 2, 3]),
    { requests: [[0, 1], [2, 3]], blocked: [], peak: 260000 });
  for (const order of [[0, 1, 2], [0, 1, 2, 2], [0, 1, 2, -1], [0, 1, 2, 4]]) {
    assert.throws(() => plan(0, order));
  }
  assert.throws(() => simulate([["a", 1], ["a", 1]], [0, 1], "sized"));
});

// Use synthetic payloads and unrelated flat fixture names. No PDF.js
// source or unsupported path reaches the transport or any module loader.
function fixture(objects) {
  const bytes = objects.map(([, n], i) => Buffer.alloc(n, 65 + i));
  const ids = bytes.map(blobId);
  const names = ids.map((_, i) => "src/file" + String(i).padStart(2, "0") + ".js");
  const long = Buffer.from(names.map((path, i) =>
    "100644 blob " + ids[i] + " " + String(bytes[i].length).padStart(7) + "\t" + path + "\0").join(""));
  const records = ids.map((id, i) => Buffer.concat([
    Buffer.from(id + " blob " + bytes[i].length + "\n"), bytes[i], Buffer.from("\n")
  ]));
  return (policy, order, expected) => {
    const requests = [];
    const { fixture: reader, stats, close } = blobTransport({
      repo: "fixture",
      listPaths(_, paths, dir, sized) {
        assert.equal(sized, true);
        assert.deepEqual(paths, names);
        return long;
      },
      readBlob(id) {
        const i = ids.indexOf(id);
        requests.push([i]);
        return bytes[i];
      },
      readBlobs(group) {
        const indices = group.map((id) => ids.indexOf(id));
        requests.push(indices);
        return Buffer.concat(indices.map((i) => records[i]));
      }
    }, policy);
    reader.listPaths("f".repeat(40), names);
    for (const i of order) assert.ok(reader.readBlob(ids[i]).equals(bytes[i]));
    close();
    assert.deepEqual(requests, expected.requests);
    assert.equal(stats.sizing.blocked, expected.blocked.length);
    assert.equal(stats.exact + stats.served, bytes.length);
    assert.equal(stats.unusedBytes + stats.rejected + stats.fallback, 0);
  };
}

test("all primary predictions match synthetic transport calls and delivered bytes", () => {
  const { cases } = frozenGraphs();
  const raw = load("traces");
  for (const [i, { objects }] of cases.entries()) {
    const run = fixture(objects);
    for (const trial of raw.roots[i].trials.slice(0, 4)) {
      for (const arm of policies) run(arm, trial.demand, trial.traces[arm]);
    }
  }
});

test("replay reproduces every cold order, with no accumulated visit state", () => {
  const raw = load("traces");
  assert.deepEqual(replayOrders(), raw);
  const report = orderReport(raw);
  assert.deepEqual(report, load("results"));
  assert.equal(report.mode, "static");
  assert.equal(report.roots.length, 7);
  for (const [i, row] of report.roots.entries()) {
    assert.equal(row.distinctPrimary, 4);
    assert.equal(row.distinctVariants, 64);
    for (const [j, trial] of row.primary.entries()) {
      const expected = raw.roots[i].trials[j].traces;
      const minimum = Math.min(...policies.map((arm) => expected[arm].requests.length));
      assert.deepEqual(trial.best, policies.filter((arm) => expected[arm].requests.length === minimum));
    }
  }
});

test("the largest closure favors Fence and reversing stamp imports changes the minimum", () => {
  const report = load("results");
  const largest = report.roots.find((r) => r.paths === 29);
  assert.equal(largest.variants.fence.sole, 64);
  assert.deepEqual(largest.variants.demand.calls, [17, 17]);
  assert.deepEqual(largest.variants.fence.calls, [11, 11]);
  const stamp = report.roots.find((r) => r.root.endsWith("/stamp.js"));
  assert.deepEqual(stamp.primary.map((t) => t.best), [
    ["demand"], ["sized", "ends"], ["demand"], ["sized", "ends"]
  ]);
  assert.equal(report.primary.demand.best, 18);
  assert.equal(report.primary.demand.sole, 16);
});

test("the checker rejects inconsistent roots, schedules, triggers, requests and peak usage", () => {
  for (const mutate of [
    (s) => { s.mode = "observed"; },
    (s) => { s.inventorySha256 = "0".repeat(64); },
    (s) => { s.roots.reverse(); },
    (_, r) => { r.paths.reverse(); },
    (_, r) => { r.trials.pop(); },
    (_, r) => { r.trials[4].order++; },
    (_, r) => { r.trials[4].demand.reverse(); },
    (_, r) => { r.trials[0].demand.reverse(); },
    (_, r, t) => { t.blocked.push(1); },
    (_, r, t) => { t.requests[0].reverse(); },
    (_, r, t) => { t.peak--; }
  ]) {
    const raw = load("traces");
    const row = raw.roots[0];
    mutate(raw, row, row.trials[0].traces.sized);
    assert.throws(() => orderReport(raw));
  }
});
