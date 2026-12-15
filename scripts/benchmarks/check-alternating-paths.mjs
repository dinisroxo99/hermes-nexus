import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { paired } from "./check-contract-limits.mjs";
import { checkSample } from "./check-path-reuse.mjs";
import { byteLimit, experiment } from "./measure-alternating-paths.mjs";
import { sequences } from "./measure-path-reuse.mjs";
import { distribution } from "./timing-statistics.mjs";

const raw = readFileSync(new URL("../../docs/development/path-reuse-results.json", import.meta.url));
const referenceSha256 = createHash("sha256").update(raw).digest("hex");
assert.equal(referenceSha256, "c0709eb381d292d2f1b1fa65a3e90ae78ce9533b5ed78a6c73bcf562b3063846");
const previous = JSON.parse(raw).results;
const arms = ["individual", "one", "two"];
const sum = (values) => values.reduce((a, b) => a + b, 0);

// Derive the alternating order from the original task groups independently
// of the collection harness. Reconstruct sizes without storing local paths.
function controls(spec, prior, cloneBytes) {
  assert.equal(spec.project, prior.project);
  assert.ok(Number.isSafeInteger(cloneBytes) && cloneBytes > 2);
  return [0, 3, 1, 4, 2].map((index) => {
    const task = spec.tasks[index];
    const reference = prior.references[index];
    assert.equal(task.id, reference.id);
    const graph = prior.graphs[index];
    const { project, revision, tree, paths } = graph;
    const tail = JSON.stringify([project, revision, tree, task.suite.entries]);
    const size = cloneBytes + 1 + Buffer.byteLength(tail) + Buffer.byteLength(JSON.stringify(paths));
    return { task, reference, graph, size, base: prior.samples[0][0][0][index] };
  });
}

export function checkSequence(arm, samples, expected) {
  assert.equal(samples.length, 5);
  const individual = arm === "individual";
  const two = arm === "two";
  const calls = [], retained = [];
  let hits = 0, evictions = 0;
  for (const [i, s] of samples.entries()) {
    const { task, graph, size, base } = expected[i];
    const hit = two && i >= 2;
    calls.push(checkSample(s, arm, base, graph, i, task.added, hit));
    if (individual) {
      assert.equal(s.storage, undefined);
      retained.push(0);
      continue;
    }
    assert.equal(s.size, size);
    const both = two && i > 0;
    const bytes = both ? expected[0].size + expected[1].size : size;
    assert.ok(bytes <= byteLimit);
    assert.deepEqual(s.storage, { count: both ? 2 : 1, retained: bytes,
      evictions: !two && i > 0 ? 1 : 0, admitted: true });
    hits += Number(s.hit);
    evictions += s.storage.evictions;
    retained.push(s.storage.retained);
  }
  return { calls, totalCalls: sum(calls), hits, evictions, retained, peakBytes: Math.max(...retained) };
}

function summarize(spec, prior, session) {
  const { project, references, graphs, rounds, cloneBytes } = session;
  assert.equal(project, spec.project);
  const expected = controls(spec, prior, cloneBytes);
  assert.deepEqual(references, expected.map((c) => c.reference));
  assert.deepEqual(graphs, expected.map((c) => c.graph));
  assert.deepEqual(rounds.map((r) => r.map((s) => s[0].arm)), experiment.orders);
  const metrics = {}, totals = {};
  for (const arm of arms) {
    const times = [], discovery = [];
    let stats;
    for (const round of rounds) {
      const tasks = round.find((seq) => seq[0].arm === arm);
      const measured = checkSequence(arm, tasks, expected);
      stats ??= measured;
      assert.deepEqual(measured, stats);
      let elapsed = 0;
      times.push(tasks.map((s) => (elapsed += s.total)));
      discovery.push(sum(tasks.map((s) => s.discovery ?? 0)));
    }
    totals[arm] = times.map((row) => row.at(-1));
    metrics[arm] = { ...stats, discovery: distribution(discovery),
      cumulative: expected.map((_, i) => distribution(times.map((row) => row[i]))) };
  }
  return { metrics, individual: paired(totals.individual, totals.two), one: paired(totals.one, totals.two) };
}

export function alternatingReport(forward, reverse) {
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  const specs = sequences();
  for (const s of [forward, reverse]) assert.equal(s.results.length, specs.length);
  const results = specs.map((spec, i) => {
    const sessions = [forward.results[i], reverse.results.at(-i - 1)];
    const summaries = sessions.map((s) => summarize(spec, previous[i], s));
    const { project, references, graphs } = sessions[0];
    const repeatable = {};
    for (const arm of ["individual", "one"]) repeatable[arm] = summaries.every((s) => s[arm].passes);
    return { project, references, graphs, cloneBytes: sessions.map((s) => s.cloneBytes),
      samples: sessions.map((s) => s.rounds), summaries, repeatable };
  });
  return { version: 1, unit: "ns", referenceSha256, environment: forward.environment,
    byteLimit, results, controlsPass: true };
}

export function replayAlternating({ environment, results }) {
  const session = (order, i) => {
    const raw = results.map(({ project, graphs, references, cloneBytes, samples }) => {
      assert.equal(samples.length, 2);
      assert.equal(cloneBytes.length, 2);
      return { project, graphs, references, cloneBytes: cloneBytes[i], rounds: samples[i] };
    });
    return { order, environment, results: i ? raw.reverse() : raw };
  };
  return alternatingReport(session("forward", 0), session("reverse", 1));
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(alternatingReport(...inputs), null, 1));
}
