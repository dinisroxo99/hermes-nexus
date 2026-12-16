import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { referenceSha256 } from "./bounded-confirmation-cases.mjs";
import { checkSeeded } from "./check-confirmed-paths.mjs";
import { comparison, normalized } from "./check-overflow-switch.mjs";
import { controls } from "./check-tree-policy.mjs";
import { cases, orders } from "./measure-batch-blobs.mjs";
import { distribution } from "./timing-statistics.mjs";

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const widths = { single: 1, four: 4, batch: 24, cut: 24 };
const candidates = ["four", "batch", "cut"];
const windows = { all: [0, 5], firstTwo: [0, 2], later: [2, 5], changed: [4, 5] };
const trace = readFileSync(new URL("../../docs/development/batch-blobs-order.json", import.meta.url));
const orderSha256 = createHash("sha256").update(trace).digest("hex");
assert.equal(orderSha256, "5ae77c735426cf72a1fec6daf2b0f59840747557dc5a406b967e70c05cd2dbfc");
const imports = JSON.parse(trace);

// Reconstruct groups independently using the uncached sizes recorded by
// Single in literal Git order. Separate framing from actual source bytes.
function transport(s, layout, n, index, positions) {
  const { arm, blob, entries, bytes } = s;
  const width = widths[arm];
  assert.deepEqual(layout.map((v) => v.length), index < 2 ? [n, n, 1, 1] : [n, n, n, 1, 1]);
  assert.ok(layout.flat().every((v) => Number.isSafeInteger(v) && v > 0));
  assert.ok(sum(layout.flat()) <= bytes);
  assert.deepEqual([...positions].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
  const groups = [];
  let sent = 0, received = 0, framing = 0, served = 0, servedBytes = 0, fallback = 0;
  for (const visit of layout) {
    // Chunks follow Git order, but the first import in each chunk
    // determines when that request actually starts.
    if (visit.length === 1) continue;
    const starts = new Set(positions.map((i) => i - i % width));
    for (const i of starts) {
      const sizes = visit.slice(i, i + width);
      if (sizes.length === 1) continue;
      const headers = sum(sizes.map((size) => 48 + String(size).length));
      const size = headers + sum(sizes);
      assert.ok(size <= 262144);
      groups.push(sizes.length);
      framing += headers;
      sent += 41 * sizes.length;
      received += size;
      if (arm === "cut" && groups.length === 1) fallback = sizes.length;
      else {
        served += sizes.length;
        servedBytes += sum(sizes);
      }
    }
  }
  const exact = entries - served, exactBytes = bytes - servedBytes;
  const rejected = Number(arm === "cut");
  const { exactNs, batchNs } = s.transport;
  assert.ok(Number.isSafeInteger(exactNs) && exactNs > 0);
  assert.ok(Number.isSafeInteger(batchNs) && (groups.length ? batchNs > 0 : batchNs === 0));
  assert.ok(exactNs + batchNs <= blob.ns);
  assert.deepEqual(s.transport, { width, layout, groups, sent, received, removed: rejected,
    rejected, fallback, exact, exactBytes, served, servedBytes, unused: 0, unusedBytes: 0, batchNs, exactNs });
  // blob.calls counts logical cache misses. Replace just those calls
  // with observed individual invocations and batch subprocesses.
  const blobCalls = exact + groups.length;
  const calls = sum(["rev-parse", "write-tree", "ls-tree", "listings"].map((k) => s[k].calls))
    + s.discoveryCalls.revisions + (s.decision.probe?.listings.calls ?? 0) + blobCalls;
  const redundant = received - framing - servedBytes;
  assert.equal(redundant, rejected ? sum(layout[0]) : 0);
  return { calls, blobCalls, batches: groups.length, exact, served, rejected, fallback,
    bytes, exactBytes, sent, received, framing, redundant, unused: s.transport.unused,
    unusedBytes: s.transport.unusedBytes, total: s.total, blobNs: exactNs + batchNs, exactNs, batchNs };
}

function summarize(rows, [start, end]) {
  const metrics = {}, totals = {}, results = {};
  for (const arm of Object.keys(widths)) {
    const samples = rows.map((row) => row[arm].slice(start, end));
    const metric = {};
    for (const key of Object.keys(samples[0][0])) {
      const values = samples.map((tasks) => sum(tasks.map((s) => s[key])));
      if (key === "total") totals[arm] = values;
      if (["total", "blobNs", "exactNs", "batchNs"].includes(key)) metric[key] = distribution(values);
      else {
        assert.ok(values.every((v) => v === values[0]));
        metric[key] = values[0];
      }
    }
    metrics[arm] = metric;
  }
  for (const arm of candidates) results[arm] = comparison(totals.single, totals[arm]);
  return { metrics, results };
}

function verify(item, session, layouts, order) {
  const { reference } = item;
  for (const key of ["id", "references", "visits", "graphs"]) assert.deepEqual(session[key], reference[key]);
  const expected = controls(item, session, reference.evidence);
  assert.deepEqual(session.rounds.map((r) => r.map((tasks) => tasks[0].arm)), orders);
  return session.rounds.map((round) => {
    const row = {};
    for (const tasks of round) {
      const arm = tasks[0].arm;
      assert.ok(tasks.every((s) => s.arm === arm));
      const seed = tasks.map((s) => ({ ...s, arm: "seed" }));
      const logical = checkSeeded(normalized(item, "seed", seed, 73728), expected);
      row[arm] = tasks.map((s, i) => transport(s, layouts[i], expected[i].graph.paths.length, i, order[i]));
      assert.equal(sum(row[arm].map((s, i) => s.calls - s.blobCalls + tasks[i].entries)),
        logical.totalCalls + 1);
    }
    return row;
  });
}

export function batchReport(forward, reverse) {
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  for (const key of ["git", "node", "v8", "platform", "arch"]) {
    assert.ok(typeof forward.environment[key] === "string" && forward.environment[key].length);
  }
  const items = cases();
  assert.equal(items.length, 2);
  for (const session of [forward, reverse]) assert.equal(session.results.length, items.length);
  const results = items.map((item, i) => {
    const sessions = [forward.results[i], reverse.results.at(-i - 1)];
    const layouts = sessions[0].rounds[0].find((seq) => seq[0].arm === "single").map((s) => s.transport.layout);
    assert.equal(imports[i].id, item.id);
    const rows = sessions.map((s) => verify(item, s, layouts, imports[i].orders));
    const periods = {};
    for (const [name, bounds] of Object.entries(windows)) {
      const summaries = rows.map((r) => summarize(r, bounds));
      const repeatable = {};
      for (const arm of candidates) repeatable[arm] = summaries.every((s) => s.results[arm].passes);
      periods[name] = { summaries, repeatable };
    }
    return { id: item.id, periods };
  });
  const sessionSha256 = [forward, reverse].map((s) =>
    createHash("sha256").update(JSON.stringify(s)).digest("hex"));
  return { version: 1, unit: "ns", referenceSha256, orderSha256, sessionSha256,
    environment: forward.environment, widths, results, controlsPass: true };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(batchReport(...inputs), null, 1));
}
