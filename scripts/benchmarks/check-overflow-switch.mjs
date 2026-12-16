import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { checkSequence } from "./check-alternating-paths.mjs";
import { checkRecursive, controls } from "./check-tree-policy.mjs";
import { orders } from "./measure-overflow-switch.mjs";
import { distribution } from "./timing-statistics.mjs";
import { policyCases, schedule } from "./tree-policy-cases.mjs";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const raw = readFileSync(new URL("../../docs/development/tree-policy-results.json", import.meta.url));
const referenceSha256 = hash(raw);
assert.equal(referenceSha256, "35783ab2526c3b92d12f7e8e27d87d7cfe64431be7c37006761b785fb8e909fb");
const previous = JSON.parse(raw).results;
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);
const fixed = ["individual", "recursive", "two"];

export function normalized(item, arm, samples, budget) {
  assert.equal(samples.length, 5);
  const { entries, bytes } = item.expectedShape;
  const interrupted = budget !== undefined && bytes > budget;
  const confirmed = item.padded && !interrupted;
  const exactOnly = arm === "task" && interrupted;
  const collecting = (arm === "collect" || arm === "seed") && interrupted;
  const seeded = arm === "seed" && confirmed;
  const mode = confirmed ? "two" : "recursive";
  return samples.map((s, i) => {
    assert.equal(s.arm, arm);
    if (!collecting && !(seeded && i < 2)) assert.equal(s.collection, undefined);
    if (!seeded) assert.equal(s.seedTiming, undefined);
    if (!["switch", "wide", "task", "collect", "seed"].includes(arm)) {
      assert.equal(s.decision, undefined);
      return s;
    }
    const { ns, probeNs, probe, reason } = s.decision;
    assert.equal(s.decision.mode, seeded ? "seed" : collecting ? "collect" : exactOnly ? "exact" : mode);
    assert.equal(reason, confirmed && !i ? item.kind : null);
    assert.ok(Number.isSafeInteger(ns) && ns > 0 && ns < s.total);
    assert.ok(Number.isSafeInteger(probeNs) && probeNs >= 0 && ns > probeNs);
    assert.equal(probeNs > 0, !confirmed || !i);
    if (probeNs > 0) {
      const transport = budget === undefined ? {} : { transport: {
        budget, received: interrupted ? null : bytes, failure: interrupted ? "buffer" : null
      } };
      assert.deepEqual(probe, {
        ...transport,
        listings: { calls: 1, ns: probeNs, invalid: Number(item.padded),
          bytes: item.padded ? 0 : bytes, entries: item.padded ? 0 : entries, served: 0, missing: 0 },
        overflow: { entries: Number(reason === "entries"), bytes: Number(reason === "bytes"), skipped: 0 }
      }, "Missing or inconsistent probe counters");
    } else assert.equal(probe, null);
    if (exactOnly) assert.deepEqual(s.listings, probe.listings);
    else if (mode === "recursive") assert.ok(s.listings.ns > probeNs);
    // Verify that the remaining time still covers the fixed reader's
    // Git and discovery work. A successful probe is one of its listings.
    const total = s.total - ns + (mode === "recursive" ? probeNs : 0);
    return { ...s, arm: mode, total };
  });
}

export function comparison(before, after) {
  const delta = before.map((n, i) => n - after[i]);
  const saving = sum(delta);
  const wins = delta.filter((n) => n > 0).length;
  return { wins, medianSaving: distribution(delta).median, saving,
    fraction: saving / sum(before), passes: wins >= 7 && saving > 0 };
}

export function summarizeSwitch(item, session, prior, study) {
  assert.equal(session.id, prior.id);
  for (const key of ["references", "graphs", "visits"]) assert.deepEqual(session[key], prior[key]);
  const evidence = prior.evidence ?? prior.samples[0][0].find((tasks) => tasks[0].arm === "individual").map((s) => s.evidence);
  const expected = controls(item, session, evidence);
  assert.deepEqual(session.rounds.map((r) => r.map((tasks) => tasks[0].arm)), study.orders);
  const metrics = {}, times = {}, results = {};
  for (const arm of [...study.comparators, study.candidate]) {
    const budget = study.budgets?.[arm];
    const totals = [], decisions = [], probes = [], discovery = [], collection = [];
    let counts;
    for (const round of session.rounds) {
      const tasks = round.find((seq) => seq[0].arm === arm);
      const samples = normalized(item, arm, tasks, budget);
      const mode = samples[0].arm;
      const interrupted = budget !== undefined && item.expectedShape.bytes > budget;
      const exactOnly = arm === "task" && interrupted;
      const stats = (arm === "collect" || arm === "seed") && interrupted ? study.checkCollected(samples, expected) :
        arm === "seed" && mode === "two" ? study.checkSeeded(samples, expected) :
        mode === "recursive" ? checkRecursive(item, samples, expected, { interrupted, exactOnly }) :
        checkSequence(mode, samples, expected);
      // The recursive reader already includes its own successful probe.
      // Only a discarded reader has separate listing work.
      const discarded = tasks.flatMap(({ decision }) =>
        ["two", "seed"].includes(decision?.mode) && decision.probe ? [decision.probe.listings] : []);
      const extra = sum(discarded.map((listing) => listing.calls));
      const observed = {
        calls: stats.totalCalls + extra, attempts: sum(samples.map((s) => s.listings.calls)) + extra,
        rejected: sum(samples.map((s) => s.listings.invalid)) + sum(discarded.map((listing) => listing.invalid)),
        exact: sum(samples.map((s) => s["ls-tree"].calls)), hits: stats.hits ?? 0,
        peakBytes: stats.peakBytes ?? 0
      };
      if (budget !== undefined) {
        const probes = tasks.flatMap((s) => s.decision.probe ? [s.decision.probe] : []);
        observed.baseCalls = sum(probes.map((p) => p.listings.calls));
        observed.interrupted = probes.filter((p) => p.transport.failure === "buffer").length;
        observed.completeBytes = sum(probes.map((p) => p.transport.received ?? 0));
      }
      if (["task", "collect", "seed"].includes(study.candidate)) {
        observed.skipped = sum(samples.map((s) => s.overflow.skipped));
      }
      if (arm === "collect" || arm === "seed") {
        const traces = samples.flatMap((s) => s.collection ? [s.collection] : []);
        for (const key of ["literalCalls", "baseReads", "laterExact"]) {
          observed[key] = sum(traces.map((s) => s[key]));
        }
        observed.peakPayload = Math.max(0, ...traces.map((s) => s.bytes));
        collection.push(sum(traces.map((s) => s.ns)));
      }
      counts ??= observed;
      assert.deepEqual(observed, counts);
      totals.push(sum(tasks.map((s) => s.total)));
      decisions.push(sum(tasks.map((s) => s.decision?.ns ?? 0)));
      probes.push(sum(tasks.map((s) => s.decision?.probeNs ?? 0)));
      discovery.push(sum(tasks.map((s) => s.discovery ?? 0)));
    }
    times[arm] = totals;
    metrics[arm] = { ...counts, total: distribution(totals), decision: distribution(decisions),
      probe: distribution(probes), discovery: distribution(discovery) };
    if (arm === "collect" || arm === "seed") metrics[arm].collection = distribution(collection);
  }
  for (const arm of study.comparators) results[arm] = comparison(times[arm], times[study.candidate]);
  return { metrics, results };
}

export function switchReport(forward, reverse) {
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  const cases = policyCases();
  for (const s of [forward, reverse]) assert.equal(s.results.length, cases.length);
  const results = cases.map((item, i) => {
    const sessions = [forward.results[i], reverse.results.at(-i - 1)];
    const study = { orders, comparators: fixed, candidate: "switch" };
    const summaries = sessions.map((session) => summarizeSwitch(item, session, previous[i], study));
    const repeatable = {};
    for (const arm of fixed) repeatable[arm] = summaries.every((s) => s.results[arm].passes);
    return { id: item.id, summaries, repeatable };
  });
  const sessionSha256 = [forward, reverse].map((s) => hash(JSON.stringify(s)));
  return { version: 2, unit: "ns", referenceSha256, sessionSha256,
    environment: forward.environment, byteLimit: schedule.policies.two.byteLimit, results, controlsPass: true };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(switchReport(...inputs), null, 1));
}
