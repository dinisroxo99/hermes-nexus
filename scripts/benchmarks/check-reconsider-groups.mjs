import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { predictedGroups } from "./check-shrinking-graphs.mjs";
import { policies, primary } from "./replay-import-order.mjs";
import { baseline } from "./replay-reconsider-groups.mjs";
import { distribution } from "./timing-statistics.mjs";

// A member stays pending from admission through its first demand,
// inclusive. Reconstruct those intervals independently of the transport.
export function reconstruct(row, demand, policy, reconsider) {
  const { objects, listingBytes } = row;
  const { groups } = predictedGroups(objects, policy, 24, true);
  const position = new Map(objects.map((entry, i) => [entry, i]));
  const when = new Map(demand.map((index, t) => [index, t]));
  assert.equal(when.size, objects.length);
  assert.equal(demand.length, objects.length);
  const pending = demand.map(() => 0);
  const requests = [], blocked = [];
  const denied = new Set(), admitted = new Set();
  let pipeBytes = listingBytes, recovered = 0;
  for (const [t, index] of demand.entries()) {
    const group = groups.get(objects[index]);
    if (admitted.has(group)) continue;
    const remaining = group.map((entry) => position.get(entry)).filter((i) => when.get(i) >= t);
    const incoming = remaining.reduce((n, i) => n + objects[i][1], 0);
    if (remaining.length > 1 && (reconsider || !denied.has(group))) {
      if (pending[t] + incoming <= 262144) {
        requests.push(remaining);
        admitted.add(group);
        if (denied.has(group)) recovered++;
        let reply = 0;
        for (const i of remaining) {
          const [, size] = objects[i];
          reply += size + 48 + String(size).length;
          for (let k = t; k <= when.get(i); k++) pending[k] += size;
        }
        assert.ok(reply <= 262144 && remaining.length <= 24);
        pipeBytes += 41 * remaining.length + reply;
        continue;
      }
      denied.add(group);
      blocked.push(index);
    }
    requests.push([index]);
    pipeBytes += objects[index][1];
  }
  assert.deepEqual(requests.flat().sort((a, b) => a - b), objects.map((_, i) => i));
  const peak = Math.max(...pending);
  assert.ok(peak <= 262144);
  const trace = { requests, blocked, blockedGroups: denied.size, recovered, peak, pipeBytes };
  const calls = requests.length;
  const extra = calls - new Set(groups.values()).size;
  assert.ok(extra >= 0);
  return { trace, costs: { calls, extra, blockedGroups: denied.size, attempts: blocked.length,
    recovered, peak, pipeBytes } };
}

function summarize(rows) {
  const total = (key) => rows.reduce((n, row) => n + row[key], 0);
  const calls = rows.map((r) => r.calls);
  return { calls: total("calls"), ...distribution(calls), extra: total("extra"),
    blockedGroups: total("blockedGroups"), attempts: total("attempts"), recovered: total("recovered"),
    peak: Math.max(...rows.map((r) => r.peak)), pipeBytes: total("pipeBytes") };
}

function compare(rows) {
  const results = {};
  for (const arm of policies) {
    const pairs = rows.map((r) => r[arm]);
    const fixed = summarize(pairs.map((r) => r.fixed));
    const progressive = summarize(pairs.map((r) => r.progressive));
    const sign = (key, direction) => pairs.filter((r) =>
      Math.sign(r.progressive[key] - r.fixed[key]) === direction).length;
    results[arm] = { fixed, progressive, fewer: sign("calls", -1), same: sign("calls", 0),
      more: sign("calls", 1), higherPeak: sign("peak", 1), higherTraffic: sign("pipeBytes", 1),
      callsSaved: fixed.calls - progressive.calls, addedBytes: progressive.pipeBytes - fixed.pipeBytes };
  }
  return results;
}

export function recoveryReport(raw) {
  const { trace, report, cases } = baseline();
  assert.equal(raw.mode, "synthetic");
  assert.equal(raw.version, 1);
  assert.equal(raw.baselineSha256, report.traceSha256);
  assert.deepEqual(raw.roots.map((r) => r.root), cases.map((r) => r.root));
  const allPrimary = [], allVariants = [];
  const roots = cases.map((row, i) => {
    const prior = trace.roots[i].trials;
    const { trials } = raw.roots[i];
    assert.deepEqual(trials.map((s) => s.order), prior.map((s) => s.order));
    const pairs = trials.map((s, j) => {
      const pair = {};
      assert.deepEqual(Object.keys(s.traces).sort(), [...policies].sort());
      for (const arm of policies) {
        const { demand, traces } = prior[j];
        const fixed = reconstruct(row, demand, arm, false);
        const { requests, blocked, peak } = fixed.trace;
        assert.deepEqual({ requests, blocked, peak }, traces[arm]);
        if (j < primary.length) {
          const expected = report.roots[i].primary[j].costs[arm];
          for (const key of ["calls", "extra", "peak", "pipeBytes"]) assert.equal(fixed.costs[key], expected[key]);
        }
        const progressive = reconstruct(row, demand, arm, true);
        assert.deepEqual(s.traces[arm], progressive.trace);
        pair[arm] = { fixed: fixed.costs, progressive: progressive.costs };
      }
      return pair;
    });
    const main = pairs.slice(0, primary.length), variants = pairs.slice(primary.length);
    allPrimary.push(...main);
    allVariants.push(...variants);
    return { root: row.root, paths: row.paths.length, primary: compare(main), variants: compare(variants) };
  });
  const a = compare(allPrimary), b = compare(allVariants);
  const consistent = policies.filter((arm) => [a, b].every((r) => r[arm].callsSaved > 0 && !r[arm].more));
  const traceSha256 = createHash("sha256").update(JSON.stringify(raw)).digest("hex");
  return { version: 1, mode: raw.mode, baselineSha256: raw.baselineSha256, traceSha256,
    roots, primary: a, variants: b, consistent };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const raw = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(recoveryReport(raw), null, 1));
}
