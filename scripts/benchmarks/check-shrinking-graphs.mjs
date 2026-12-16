import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { comparison } from "./check-overflow-switch.mjs";
import { checkReads } from "./check-path-reuse.mjs";
import { frozenCases, orders, referenceSha256 } from "./measure-shrinking-graphs.mjs";
import { distribution } from "./timing-statistics.mjs";

const widths = { single: 1, four: 4, batch: 24, trim: 24 };
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const large = ([, n]) => n >= 65536;

// Reuse the reference partition for independent admission checks.
export function predictedGroups(fresh, arm, step, sized) {
  assert.ok(Number.isInteger(step) && step > 0);
  let splits = 0;
  const groups = new Map();
  let queue = fresh;
  if (arm === "ends") {
    // Stable rank from the independent object lengths. Keep a lone
    // large object in its original slot, including on later visits.
    const big = fresh.filter(large);
    if (big.length > 1) {
      const rank = (entry) => entry === big[0] ? -1 : entry === big.at(-1) ? 1 : 0;
      queue = [...fresh].sort((a, b) => rank(a) - rank(b));
    }
  }
  if (arm === "demand") {
    queue = fresh.filter((entry) => !large(entry));
    for (const entry of fresh.filter(large)) groups.set(entry, [entry]);
  }
  for (let i = 0; i < queue.length;) {
    // Start with a full-width prefix and shorten it against the
    // independent reference, without trusting the measured planner.
    const group = queue.slice(i, i + step);
    if (arm === "fence") {
      const stop = group.findIndex(large);
      if (stop >= 0) group.length = Math.max(1, stop);
    }
    if (sized) {
      const before = group.length;
      while (group.length > 1 && sum(group.map(([, n]) => n + 48 + String(n).length)) > 262144) group.pop();
      if (group.length < before) splits++;
    }
    for (const entry of group) groups.set(entry, group);
    i += group.length;
  }
  return { groups, splits };
}

// Reconstruct each process request from an exact, untimed import trace.
// Only demanded objects enter the model's per-clone store. A prefetched
// object left over at the end of one visit must be requested again.
export function predictGraphRequests(ref, arm, width) {
  const digest = createHash("sha256");
  const stores = new Map(), disabled = new Set(), failures = [];
  const pressure = { triggers: [], individual: 0, peak: 0 };
  const t = { width, layout: [], groups: [], sent: 0, received: 0, removed: 0,
    rejected: 0, fallback: 0, exact: 0, exactBytes: 0, served: 0, servedBytes: 0,
    unused: 0, unusedBytes: 0 };
  if (arm === "trim") t.individualVisits = 0;
  if (["sized", "fence", "demand", "ends"].includes(arm)) {
    const calls = ref.visits.length;
    const bytes = calls * sum(ref.graph.paths.map((name) => Buffer.byteLength(name) + 62));
    t.sizing = { calls, bytes, invalid: 0, splits: 0, planned: [], mismatches: 0, blocked: 0 };
  }
  let requested = 0;
  for (const { clone, objects, demand } of ref.visits) {
    if (!stores.has(clone)) stores.set(clone, new Set());
    const seen = stores.get(clone);
    const fresh = objects.filter(([oid]) => !seen.has(oid));
    const needed = demand.map((i) => objects[i]);
    const used = new Set(needed);
    const step = disabled.has(clone) ? 1 : width;
    if (disabled.has(clone)) t.individualVisits++;
    t.layout.push(fresh.map((entry) => used.has(entry) ? entry[1] : null));
    const { groups, splits } = predictedGroups(fresh, arm, step, Boolean(t.sizing));
    if (t.sizing) t.sizing.splits += splits;
    const record = (ids) => digest.update(JSON.stringify([clone, ids]) + "\n");
    const attempted = new Set(), blocked = new Set(), pending = new Set();
    requested += needed.length;
    for (const entry of needed) {
      const [id, length] = entry;
      if (seen.has(id)) continue;
      seen.add(id);
      const group = groups.get(entry);
      const size = sum(group.map(([, n]) => n + 48 + String(n).length));
      // Reconstruct the unconsumed portion of earlier replies from
      // demand order. The pending cap counts payload only. Once blocked,
      // a group stays individual for the rest of this visit.
      if (t.sizing && group.length > 1 && !attempted.has(group) &&
          sum([...pending, ...group].map(([, n]) => n)) > 262144) {
        attempted.add(group);
        blocked.add(group);
        t.sizing.blocked++;
        pressure.triggers.push(id);
      }
      if (group.length > 1 && !attempted.has(group)) {
        if (arm === "fence" || arm === "demand") assert.ok(!group.some(large));
        attempted.add(group);
        record(group.map(([oid]) => oid));
        t.groups.push(group.length);
        t.sent += group.length * 41;
        if (t.sizing) {
          assert.ok(size <= 262144);
          t.sizing.planned.push(size);
        }
        if (size > 262144) {
          failures.push(size);
          t.rejected++;
          if (arm === "trim") disabled.add(clone);
        } else {
          t.received += size;
          if (t.sizing) {
            for (const member of group) pending.add(member);
            pressure.peak = Math.max(pressure.peak, sum([...pending].map(([, n]) => n)));
          }
          const unused = group.filter((member) => !used.has(member));
          t.unused += unused.length;
          t.unusedBytes += sum(unused.map(([, n]) => n));
          if (arm === "trim" && unused.length) disabled.add(clone);
        }
      }
      if (group.length === 1 || size > 262144 || blocked.has(group)) {
        record([id]);
        if (blocked.has(group)) pressure.individual++;
        t.fallback += Number(group.length > 1 && !blocked.has(group));
        t.exact++;
        t.exactBytes += length;
      } else {
        pending.delete(entry);
        t.served++;
        t.servedBytes += length;
      }
    }
  }
  return { t, requests: digest.digest("hex"), requested, failures, pressure };
}

function check(ref, arm, prediction, s, includeListings) {
  const { t, requests, requested, failures } = prediction;
  assert.equal(s.requests, requests);
  assert.equal(s.errors.length, failures.length);
  const captured = sum(s.errors.map(({ code, captured }, i) => {
    assert.equal(code, "ENOBUFS");
    assert.ok(Number.isSafeInteger(captured) && captured > 262144 && captured <= failures[i]);
    return captured;
  }));
  const { exactNs, batchNs } = s.transport;
  for (const [ns, calls] of [[exactNs, t.exact], [batchNs, t.groups.length]]) {
    assert.ok(Number.isSafeInteger(ns) && (calls ? ns > 0 : ns === 0));
  }
  assert.ok(exactNs + batchNs <= s.blob.ns);
  assert.deepEqual(s.transport, { ...t, received: t.received + captured, exactNs, batchNs });
  const entries = t.exact + t.served;
  const bytes = t.exactBytes + t.servedBytes;
  const base = { evidence: ref.evidence, entries, bytes, hits: requested - entries };
  const logical = checkReads(s, arm, base, requested, 0);
  assert.deepEqual(s.fallback, []);
  assert.deepEqual(s.overflow, { entries: 0, bytes: 0, skipped: 0 });
  const names = ref.graph.paths;
  assert.deepEqual(s.listings, { calls: 5, ns: s.listings.ns, invalid: 0, missing: 0, served: requested,
    entries: 5 * names.length, bytes: 5 * sum(names.map((name) => Buffer.byteLength(name) + 54)) });
  const blobCalls = t.exact + t.groups.length;
  const listing = includeListings ? {
    listingNs: s.listings.ns, listingBytes: t.sizing?.bytes ?? s.listings.bytes,
    splits: t.sizing?.splits ?? 0, largestPlan: Math.max(0, ...(t.sizing?.planned ?? []))
  } : {};
  return { calls: logical - entries + blobCalls, blobCalls, batches: t.groups.length,
    exact: t.exact, served: t.served, fallback: t.fallback, rejected: t.rejected,
    individualVisits: t.individualVisits ?? 0, unused: t.unused, unusedBytes: t.unusedBytes,
    sent: t.sent, accepted: t.received, exactBytes: t.exactBytes, neededBytes: bytes,
    rejectedFull: sum(failures), captured, stdout: t.received + captured + t.exactBytes,
    blobNs: exactNs + batchNs, total: s.total, ...listing };
}

// A diagnostic can check one real execution without fabricating a
// timing session or adding it to a frozen comparison.
export function checkGraphSample(ref, arm, width, sample) {
  return check(ref, arm, predictGraphRequests(ref, arm, width), sample, true);
}

function summarize(session, ref, study) {
  assert.equal(session.id, ref.id);
  assert.deepEqual(session.rounds.map((r) => r.map((s) => s.arm)), study.orders);
  const metrics = {}, totals = {};
  for (const [arm, width] of Object.entries(study.widths)) {
    const prediction = predictGraphRequests(ref, arm, width);
    const samples = session.rounds.map((r) =>
      check(ref, arm, prediction, r.find((s) => s.arm === arm), study.includeListings));
    totals[arm] = samples.map((s) => s.total);
    const metric = {};
    for (const key of Object.keys(samples[0])) {
      const values = samples.map((s) => s[key]);
      if (["total", "blobNs", "listingNs"].includes(key)) metric[key] = distribution(values);
      else if (["captured", "stdout"].includes(key)) {
        metric[key] = { min: Math.min(...values), max: Math.max(...values), sum: sum(values) };
      } else {
        assert.ok(values.every((v) => v === values[0]));
        metric[key] = values[0];
      }
    }
    metrics[arm] = metric;
  }
  const results = {};
  for (const [key, before, after] of study.comparisons) results[key] = comparison(totals[before], totals[after]);
  return { metrics, results };
}

export function compareGraphs(forward, reverse, study) {
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  for (const key of ["git", "node", "v8", "platform", "arch"]) {
    assert.ok(typeof forward.environment[key] === "string" && forward.environment[key].length);
  }
  const cases = study.cases ?? frozenCases();
  const digest = study.referenceSha256 ?? referenceSha256;
  for (const s of [forward, reverse]) {
    assert.ok(!s.failure, "Rejected measurement");
    assert.equal(s.referenceSha256, digest);
    assert.equal(s.results.length, cases.length);
  }
  const results = cases.map(({ reference }, i) => {
    const summaries = [forward.results[i], reverse.results.at(-i - 1)].map((s) => summarize(s, reference, study));
    const repeatable = {};
    for (const key of Object.keys(summaries[0].results)) {
      repeatable[key] = summaries.every((s) => s.results[key].passes);
    }
    return { id: reference.id, summaries, repeatable };
  });
  const sessionSha256 = [forward, reverse].map((s) =>
    createHash("sha256").update(JSON.stringify(s)).digest("hex"));
  return { version: 1, unit: "ns", referenceSha256: digest, sessionSha256,
    environment: forward.environment, widths: study.widths, results, controlsPass: true };
}

export function shrinkingReport(forward, reverse) {
  const comparisons = [["trimVsBatch", "batch", "trim"]];
  for (const arm of ["four", "batch", "trim"]) comparisons.push([arm, "single", arm]);
  return compareGraphs(forward, reverse, { orders, widths, comparisons });
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(shrinkingReport(...inputs), null, 1));
}
