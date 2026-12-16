// Predictions from frozen metadata only. An order describes one cold
// visit, with no executable modules, Git processes or shared reader state.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { batchOutputBytes } from "../../tests/helpers/git-fixture.js";
import { graphOf, naturalReport } from "./check-natural-graphs.mjs";
import { sizedGroups } from "./contract-sized-blobs.mjs";

export const policies = ["sized", "ends", "fence", "demand"];
export const primary = ["depth", "depth-reverse", "breadth", "breadth-reverse"];
export const variants = 64;

export function visitOrder(nodes, root, order) {
  const seen = new Set();
  if (Number.isInteger(order)) {
    assert.ok(order >= 0 && order < variants);
    const ready = new Map();
    function discover(path) {
      if (seen.has(path) || ready.has(path)) return;
      const key = createHash("sha256").update(JSON.stringify([order, root, path])).digest("hex");
      ready.set(path, key + path);
    }
    discover(root);
    while (ready.size) {
      const first = [...ready.keys()].reduce((a, b) => ready.get(a) < ready.get(b) ? a : b);
      ready.delete(first);
      seen.add(first);
      for (const child of nodes.get(first).next) discover(child);
    }
  } else {
    assert.ok(primary.includes(order));
    const reverse = order.endsWith("-reverse");
    const queue = [root];
    while (queue.length) {
      const name = queue.shift();
      if (seen.has(name)) continue;
      seen.add(name);
      const children = nodes.get(name).next;
      const next = reverse ? [...children].reverse() : children;
      if (order.startsWith("depth")) queue.unshift(...next);
      else queue.push(...next);
    }
  }
  return [...seen];
}

export function frozenGraphs() {
  const raw = readFileSync(new URL("../../docs/development/natural-graphs-inventory.json", import.meta.url));
  const { inventorySha256, results } = naturalReport(raw);
  const index = results.findIndex((r) => r.repo === "mozilla/pdf.js");
  const source = JSON.parse(raw).records[index];
  const nodes = graphOf(source);
  const graphs = results[index].candidates.filter((r) => !r.issues.length && !r.limits.length);
  assert.equal(graphs.length, 7);
  const cases = graphs.map(({ root, paths: count, objects: distinct, payload, listingBytes, unsupported }) => {
    assert.ok(unsupported > 0);
    const reachable = new Set(visitOrder(nodes, root, "breadth"));
    const paths = source.paths.map(([p]) => p).filter((p) => reachable.has(p));
    assert.equal(paths.length, count);
    assert.equal(distinct, count);
    const objects = paths.map((p) => [nodes.get(p).id, nodes.get(p).length]);
    assert.equal(new Set(objects.map(([id]) => id)).size, count);
    assert.equal(objects.reduce((n, [, size]) => n + size, 0), payload);
    return { root, paths, objects, listingBytes, payload };
  });
  return { inventorySha256, nodes, cases };
}

// Each request is an array of zero-based positions in the original
// listing. A blocked group is charged as separate calls, never a retry.
export function simulate(objects, demand, policy) {
  assert.ok(policies.includes(policy));
  const lengths = new Map(objects);
  const ids = [...lengths.keys()];
  assert.equal(ids.length, objects.length);
  assert.equal(demand.length, ids.length);
  assert.equal(new Set(demand).size, ids.length);
  const positions = new Map(ids.map((id, i) => [id, i]));
  const { groups } = sizedGroups(ids, lengths, policy);
  const slots = new Map();
  for (const group of groups) {
    for (const id of group.ids) slots.set(id, group);
  }
  const requests = [], blocked = [];
  let pending = 0, peak = 0;
  for (const index of demand) {
    assert.ok(Number.isInteger(index) && index >= 0 && index < ids.length);
    const id = ids[index];
    const group = slots.get(id);
    if (group.ids.length > 1 && group.accepted === undefined) {
      group.accepted = pending + group.payload <= batchOutputBytes;
      if (group.accepted) {
        requests.push(group.ids.map((member) => positions.get(member)));
        pending += group.payload;
        peak = Math.max(peak, pending);
      } else {
        blocked.push(index);
      }
    }
    if (group.accepted) pending -= lengths.get(id);
    else requests.push([index]);
    assert.ok(pending >= 0);
  }
  assert.equal(pending, 0);
  return { requests, blocked, peak };
}

export function replayOrders() {
  const { inventorySha256, nodes, cases } = frozenGraphs();
  const schedules = [...primary, ...Array.from({ length: variants }, (_, i) => i)];
  const roots = cases.map(({ root, paths, objects }) => {
    const trials = schedules.map((order) => {
      const demand = visitOrder(nodes, root, order).map((name) => paths.indexOf(name));
      const traces = Object.fromEntries(policies.map((arm) => [arm, simulate(objects, demand, arm)]));
      return { order, demand, traces };
    });
    return { root, paths, trials };
  });
  return { version: 1, mode: "static", inventorySha256, roots };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 2);
  console.log(JSON.stringify(replayOrders()));
}
