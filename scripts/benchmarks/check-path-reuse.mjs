import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paired } from "./check-contract-limits.mjs";
import { maxBytes, maxEntries } from "./contract-blob-reader.mjs";
import { checkReference, orders, referenceSha256, sequences } from "./measure-path-reuse.mjs";
import { distribution } from "./timing-statistics.mjs";

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const prefix = (xs) => xs.map((_, i) => sum(xs.slice(0, i + 1)));
function count(n, min = 0) {
  assert.ok(Number.isSafeInteger(n) && n >= min);
}

export function checkReads(s, arm, base, requested, queries) {
  assert.equal(s.arm, arm);
  assert.match(s.evidence, /^[0-9a-f]{64}$/);
  for (const k of ["entries", "bytes", "hits", "evidence"]) assert.equal(s[k], base[k]);
  count(s.entries, 1);
  count(s.bytes, 1);
  count(s.hits);
  assert.ok(s.entries <= maxEntries && s.bytes <= maxBytes);
  assert.equal(s.bypass, 0);
  assert.equal(s.blob.calls, s.entries);
  assert.equal(s.entries + s.hits, requested);
  assert.equal(s["rev-parse"].calls, 3);
  assert.equal(s["write-tree"].calls, 2);
  assert.equal(s["ls-tree"].calls, queries);
  const work = [s.listings, s.blob, s["ls-tree"], s["rev-parse"], s["write-tree"]];
  for (const op of work) {
    count(op.calls);
    count(op.ns);
    assert.equal(op.calls > 0, op.ns > 0);
  }
  count(s.total, 1);
  assert.ok(s.total > sum(work.map((op) => op.ns)) + (s.discovery ?? 0));
  return sum(work.map((op) => op.calls));
}

export function checkSample(s, arm, base, graph, index, added, expectedHit) {
  const hints = arm !== "individual";
  const hit = expectedHit ?? (arm === "reuse" && [1, 2, 4].includes(index));
  const names = graph.paths;
  const extra = added ? (graph.project === "ramda" ?
    ["source/identity.js", "source/internal/_identity.js"] : ["src/identity.js"]) : [];
  const fallback = extra.length * 3;
  const requested = names.length * 5 + fallback;
  let git = checkReads(s, arm, base, requested, hints ? fallback : requested);
  const { ns, ...listing } = s.listings;
  const calls = hints ? 5 : 0;
  assert.deepEqual(listing, { calls, invalid: 0, entries: names.length * calls,
    bytes: calls * sum(names.map((p) => Buffer.byteLength(p) + 54)),
    served: names.length * calls, missing: hints ? fallback : 0 });
  assert.deepEqual(s.overflow, { entries: 0, bytes: 0, skipped: 0 });
  if (hints) {
    assert.equal(s.hit, hit);
    assert.deepEqual(s.fallback, extra);
    count(s.size, Buffer.byteLength(JSON.stringify(names)) + 80);
    count(s.discovery, 1);
    const reads = hit ? 0 : names.length;
    assert.deepEqual(s.discoveryCalls, { revisions: 2, queries: reads, blobs: reads });
    git += 2 + 2 * reads;
  } else {
    for (const key of ["hit", "size", "discovery", "discoveryCalls", "fallback"]) assert.equal(s[key], undefined);
  }
  return git;
}

function summarize(spec, graphs, rounds, baseline) {
  assert.deepEqual(rounds.map((r) => r.map((seq) => seq[0].arm)), orders);
  const metrics = {}, totals = {};
  for (const arm of orders[0]) {
    const times = [], discovery = [];
    let counts, sizes;
    for (const round of rounds) {
      const tasks = round.find((seq) => seq[0].arm === arm);
      assert.equal(tasks.length, 5);
      const git = tasks.map((s, i) => checkSample(s, arm, baseline[i], graphs[i], i, spec.tasks[i].added));
      const bytes = tasks.map((s) => s.size ?? 0);
      counts ??= git;
      sizes ??= bytes;
      assert.deepEqual(git, counts);
      assert.deepEqual(bytes, sizes);
      times.push(prefix(tasks.map((s) => s.total)));
      discovery.push(sum(tasks.map((s) => s.discovery ?? 0)));
    }
    totals[arm] = times.map((row) => row.at(-1));
    metrics[arm] = { calls: counts, totalCalls: sum(counts), sizes,
      discovery: distribution(discovery), cumulative: counts.map((_, i) => distribution(times.map((row) => row[i]))) };
  }
  assert.deepEqual(metrics.fresh.sizes, metrics.reuse.sizes);
  return { metrics, individual: paired(totals.individual, totals.reuse), fresh: paired(totals.fresh, totals.reuse) };
}

function compare(spec, a, b) {
  const { project, references, graphs } = a;
  assert.equal(project, spec.project);
  assert.equal(b.project, project);
  checkReference(spec, references);
  assert.deepEqual(b.references, references);
  assert.deepEqual(b.graphs, graphs);
  assert.equal(graphs.length, 5);
  for (const [i, graph] of graphs.entries()) {
    const { paths } = graph;
    assert.deepEqual(graph, { project, revision: spec.revision, tree: references[i].runs.base.tree,
      paths: [...new Set(paths)].sort() });
    assert.ok(paths.length <= 96);
    for (const name of paths) assert.match(name, /^(?:src|source)\/(?:internal\/)?[a-zA-Z0-9_-]+\.js$/);
    for (const name of spec.tasks[i].suite.entries) assert.ok(paths.includes(name));
    if (i !== 0 && i !== 3) assert.deepEqual(graph, graphs[i - 1]);
  }
  const samples = [a.rounds, b.rounds];
  const summaries = samples.map((rounds) => summarize(spec, graphs, rounds, a.rounds[0][0]));
  const repeatable = {};
  for (const key of ["individual", "fresh"]) repeatable[key] = summaries.every((s) => s[key].passes);
  return { project, references, graphs, samples, summaries, repeatable };
}

export function reuseReport(forward, reverse) {
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  const cases = sequences();
  for (const s of [forward, reverse]) assert.equal(s.results.length, cases.length);
  const results = cases.map((spec, i) => compare(spec, forward.results[i], reverse.results.at(-i - 1)));
  return { version: 1, unit: "ns", referenceSha256, environment: forward.environment, results, controlsPass: true };
}

export function replayReuse({ environment, results }) {
  const session = (order, i) => {
    const raw = results.map(({ project, graphs, references, samples }) => {
      assert.equal(samples.length, 2);
      return { project, graphs, references, rounds: samples[i] };
    });
    return { order, environment, results: i ? raw.reverse() : raw };
  };
  return reuseReport(session("forward", 0), session("reverse", 1));
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const input = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(reuseReport(...input), null, 1));
}
