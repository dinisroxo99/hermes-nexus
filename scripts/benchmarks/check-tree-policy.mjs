import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkSequence } from "./check-alternating-paths.mjs";
import { paired } from "./check-contract-limits.mjs";
import { checkReads } from "./check-path-reuse.mjs";
import { distribution } from "./timing-statistics.mjs";
import { policyCases, referenceSha256, schedule, verifyTrees } from "./tree-policy-cases.mjs";

const sum = (values) => values.reduce((a, b) => a + b, 0);
const arms = ["individual", "recursive", "two"];

export function controls(item, session, evidence) {
  const { references, graphs, visits, cloneBytes } = session;
  const { spec, prior, revision, padded } = item;
  assert.equal(session.id, item.id);
  assert.equal(session.project, spec.project);
  assert.ok(Number.isSafeInteger(cloneBytes) && cloneBytes > 2);
  verifyTrees(item, references, visits);
  assert.equal(graphs.length, 5);
  return [0, 3, 1, 4, 2].map((index, i) => {
    const task = spec.tasks[index];
    const graph = graphs[i];
    const tree = references[i].runs.base.tree;
    assert.equal(task.id, references[i].id);
    assert.deepEqual(graph, { ...prior.graphs[i], revision, tree });
    const tail = JSON.stringify([spec.project, revision, tree, task.suite.entries]);
    const size = cloneBytes + 1 + Buffer.byteLength(tail) + Buffer.byteLength(JSON.stringify(graph.paths));
    const previous = prior.samples[0][0][0][i];
    // The ordered digest includes tree IDs. Padding changes the digest,
    // but neither the blobs nor the number of reads needed to load them.
    assert.equal(evidence[i] !== previous.evidence, padded);
    return { task, graph, size, base: { ...previous, evidence: evidence[i] } };
  });
}

export function checkRecursive(item, samples, expected, { interrupted = false, exactOnly = false } = {}) {
  assert.equal(samples.length, 5);
  const { kind, expectedShape, padded } = item;
  assert.ok(!exactOnly || (interrupted && kind === "bytes"));
  const attempts = exactOnly ? 1 : 5;
  const accepted = padded ? 0 : 5;
  const calls = samples.map((s, i) => {
    const { base } = expected[i];
    const requests = base.entries + base.hits;
    const cost = checkReads(s, "recursive", base, requests, padded ? requests : 0);
    for (const key of ["hit", "size", "discovery", "discoveryCalls", "fallback", "storage"]) {
      assert.equal(s[key], undefined);
    }
    const { ns, ...listing } = s.listings;
    assert.deepEqual(listing, { calls: attempts, invalid: attempts - accepted,
      entries: accepted * expectedShape.entries, bytes: accepted * expectedShape.bytes,
      served: padded ? 0 : requests, missing: 0 });
    // An interrupted base probe cannot confirm overflow. Later visits
    // count either a failed listing or a skipped attempt, never both.
    assert.deepEqual(s.overflow, { entries: kind === "entries" ? 5 : 0,
      bytes: kind === "bytes" ? attempts - Number(interrupted) : 0, skipped: 5 - attempts });
    return cost;
  });
  return { calls, totalCalls: sum(calls) };
}

function summarize(item, session, evidence) {
  const { rounds } = session;
  const expected = controls(item, session, evidence);
  assert.deepEqual(rounds.map((round) => round.map((tasks) => tasks[0].arm)), schedule.orders);
  const metrics = {}, totals = {};
  for (const arm of arms) {
    const elapsed = [], preparation = [], listingTime = [];
    let stats;
    for (const round of rounds) {
      const tasks = round.find((seq) => seq[0].arm === arm);
      const measured = arm === "recursive" ? checkRecursive(item, tasks, expected) :
        checkSequence(arm, tasks, expected);
      const counts = { ...measured, attempts: sum(tasks.map((s) => s.listings.calls)),
        rejected: sum(tasks.map((s) => s.listings.invalid)), exact: sum(tasks.map((s) => s["ls-tree"].calls)) };
      stats ??= counts;
      assert.deepEqual(counts, stats);
      elapsed.push(sum(tasks.map((s) => s.total)));
      preparation.push(sum(tasks.map((s) => s.discovery ?? 0)));
      listingTime.push(sum(tasks.map((s) => s.listings.ns)));
    }
    totals[arm] = elapsed;
    metrics[arm] = { ...stats, total: distribution(elapsed), discovery: distribution(preparation),
      listingTime: distribution(listingTime) };
  }
  return { metrics, twoVsIndividual: paired(totals.individual, totals.two),
    twoVsRecursive: paired(totals.recursive, totals.two),
    recursiveVsIndividual: paired(totals.individual, totals.recursive) };
}

export function policyReport(forward, reverse) {
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  const cases = policyCases();
  for (const session of [forward, reverse]) assert.equal(session.results.length, cases.length);
  const results = cases.map((item, i) => {
    const sessions = [forward.results[i], reverse.results.at(-i - 1)];
    const { id, project, references, visits, graphs } = sessions[0];
    assert.deepEqual(sessions[1].references, references);
    const evidence = sessions[0].rounds[0].find((tasks) => tasks[0].arm === "individual").map((s) => s.evidence);
    const summaries = sessions.map((s) => summarize(item, s, evidence));
    const repeatable = {};
    for (const key of ["twoVsIndividual", "twoVsRecursive", "recursiveVsIndividual"]) {
      repeatable[key] = summaries.every((s) => s[key].passes);
    }
    return { id, project, references, visits, graphs, cloneBytes: sessions.map((s) => s.cloneBytes),
      samples: sessions.map((s) => s.rounds), summaries, repeatable };
  });
  return { version: 1, unit: "ns", referenceSha256, environment: forward.environment,
    byteLimit: schedule.policies.two.byteLimit, results, controlsPass: true };
}

export function replayPolicy({ environment, results }) {
  const session = (order, i) => {
    const raw = results.map(({ id, project, graphs, references, visits, cloneBytes, samples }) => {
      assert.equal(samples.length, 2);
      assert.equal(cloneBytes.length, 2);
      return { id, project, graphs, references, visits, cloneBytes: cloneBytes[i], rounds: samples[i] };
    });
    return { order, environment, results: i ? raw.reverse() : raw };
  };
  return policyReport(session("forward", 0), session("reverse", 1));
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(policyReport(...inputs)));
}
