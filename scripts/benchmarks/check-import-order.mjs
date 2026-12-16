import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { predictGraphRequests } from "./check-shrinking-graphs.mjs";
import { frozenGraphs, policies, primary, variants } from "./replay-import-order.mjs";
import { distribution } from "./timing-statistics.mjs";

function verifyOrder(nodes, { root, paths }, { order, demand }) {
  assert.equal(demand.length, paths.length);
  assert.deepEqual([...demand].sort((a, b) => a - b), paths.map((_, i) => i));
  const names = demand.map((i) => paths[i]);
  if (typeof order === "string") {
    const seen = new Set();
    function children(path) {
      const edges = nodes.get(path).next;
      return order.endsWith("-reverse") ? [...edges].reverse() : edges;
    }
    function depth(path) {
      if (seen.has(path)) return;
      seen.add(path);
      children(path).forEach(depth);
    }
    if (order.startsWith("depth")) depth(root);
    else {
      seen.add(root);
      for (const path of seen) for (const next of children(path)) seen.add(next);
    }
    assert.deepEqual(names, [...seen]);
    return;
  }
  // Recover the eligible paths from the prefix, independently of
  // the generator's priority queue.
  const rank = new Map(paths.map((path) => [path, createHash("sha256")
    .update(JSON.stringify([order, root, path])).digest("hex") + path]));
  const ranked = [...paths].sort((a, b) => rank.get(a) < rank.get(b) ? -1 : 1);
  const discovered = new Set([root]), visited = new Set();
  for (const name of names) {
    assert.equal(name, ranked.find((p) => discovered.has(p) && !visited.has(p)));
    visited.add(name);
    for (const next of nodes.get(name).next) discovered.add(next);
  }
}

// The earlier predictor shortens candidate prefixes independently of
// the measured planner and tracks unconsumed members in a set.
function checkTrace(row, demand, policy, trace) {
  const { paths, objects, listingBytes, payload } = row;
  const visit = { clone: "static", objects, demand };
  const predicted = predictGraphRequests({ graph: { paths }, visits: [visit] }, policy, 24);
  const { t, pressure } = predicted;
  assert.deepEqual(predicted.failures, []);
  assert.equal(t.unused + t.rejected + t.fallback, 0);
  assert.equal(t.exactBytes + t.servedBytes, payload);
  assert.equal(t.sizing.bytes, listingBytes);
  const { requests, blocked, peak } = trace;
  const digest = createHash("sha256");
  let sent = 0, stdout = 0;
  for (const group of requests) {
    assert.ok(group.length >= 1 && group.length <= 24);
    const ids = group.map((i) => objects[i][0]);
    digest.update(JSON.stringify([visit.clone, ids]) + "\n");
    if (group.length > 1) sent += 41 * group.length;
    let reply = 0;
    for (const index of group) {
      const [id, length] = objects[index];
      reply += length;
      if (group.length > 1) reply += Buffer.byteLength(id + " blob " + length + "\n\n");
    }
    assert.ok(reply <= 262144);
    stdout += reply;
  }
  assert.deepEqual(requests.flat().sort((a, b) => a - b), paths.map((_, i) => i));
  assert.equal(digest.digest("hex"), predicted.requests);
  assert.equal(sent, t.sent);
  assert.equal(stdout, t.exactBytes + t.received);
  assert.equal(peak, pressure.peak);
  assert.ok(peak <= 262144);
  assert.deepEqual(blocked, pressure.triggers.map((id) => objects.findIndex(([oid]) => oid === id)));
  assert.equal(blocked.length, t.sizing.blocked);
  return { calls: requests.length, blocked: blocked.length, extra: pressure.individual - blocked.length,
    peak, pipeBytes: sent + stdout + listingBytes };
}

const range = (xs) => [Math.min(...xs), Math.max(...xs)];
function summarize(trials) {
  const stats = {};
  for (const policy of policies) {
    const rows = trials.map((t) => t.costs[policy]);
    const calls = rows.map((r) => r.calls);
    const minima = trials.filter((t) => t.best.includes(policy));
    const total = (key) => rows.reduce((n, r) => n + r[key], 0);
    stats[policy] = {
      calls: range(calls), ...distribution(calls), total: total("calls"),
      blocked: total("blocked"), affected: rows.filter((r) => r.blocked).length, extra: total("extra"),
      peak: range(rows.map((r) => r.peak)), pipeBytes: range(rows.map((r) => r.pipeBytes)),
      best: minima.length, sole: minima.filter((t) => t.best.length === 1).length
    };
  }
  return stats;
}

export function orderReport(raw) {
  const { inventorySha256, nodes, cases } = frozenGraphs();
  assert.equal(raw.version, 1);
  assert.equal(raw.mode, "static");
  assert.equal(raw.inventorySha256, inventorySha256);
  assert.deepEqual(raw.roots.map((r) => r.root), cases.map((r) => r.root));
  const allPrimary = [], allVariants = [];
  const roots = cases.map((row, i) => {
    const { paths, trials } = raw.roots[i];
    assert.deepEqual(paths, row.paths);
    assert.deepEqual(trials.map((t) => t.order), [...primary, ...Array.from({ length: variants }, (_, i) => i)]);
    const checked = trials.map((trial) => {
      verifyOrder(nodes, row, trial);
      assert.deepEqual(Object.keys(trial.traces).sort(), [...policies].sort());
      const costs = {};
      for (const arm of policies) costs[arm] = checkTrace(row, trial.demand, arm, trial.traces[arm]);
      const minimum = Math.min(...policies.map((arm) => costs[arm].calls));
      return { order: trial.order, costs, best: policies.filter((arm) => costs[arm].calls === minimum) };
    });
    const main = checked.slice(0, primary.length), probes = checked.slice(primary.length);
    allPrimary.push(...main);
    allVariants.push(...probes);
    const distinct = (rows) => new Set(rows.map((r) => JSON.stringify(r.demand))).size;
    return { root: row.root, paths: paths.length, distinctPrimary: distinct(trials.slice(0, primary.length)),
      distinctVariants: distinct(trials.slice(primary.length)), primary: main, variants: summarize(probes) };
  });
  const traceSha256 = createHash("sha256").update(JSON.stringify(raw)).digest("hex");
  return { version: 1, mode: "static", inventorySha256, traceSha256, roots,
    primary: summarize(allPrimary), variants: summarize(allVariants) };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const raw = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(orderReport(raw), null, 1));
}
