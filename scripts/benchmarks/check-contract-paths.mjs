import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { maxBytes, maxEntries } from "./contract-blob-reader.mjs";
import { paired } from "./check-contract-limits.mjs";
import { verifyReference } from "./contract-limit-cases.mjs";
import { arms, pathCases, pathOrders } from "./measure-contract-paths.mjs";
import { distribution } from "./timing-statistics.mjs";

const raw = readFileSync(new URL("../../docs/development/limit-results.json", import.meta.url));
const referenceSha256 = createHash("sha256").update(raw).digest("hex");
assert.equal(referenceSha256, "37cc789b9e9475b3cdd2648b68b72e36ef3d729b21c8b09e5fe5613c01de0de6");
const prior = JSON.parse(raw);

function count(n) {
  assert.ok(Number.isSafeInteger(n) && n >= 0);
}

function checkInputs({ spec, mode }, reference, graph) {
  const previous = prior.results.find((r) => r.id === spec.id);
  verifyReference(spec, reference);
  assert.equal(new Set(Object.values(reference.runs).map((r) => r.tree)).size, 4);
  if (mode === "import") {
    assert.equal(reference.revision, previous.reference.revision);
    assert.deepEqual(reference.runs.base, previous.reference.runs.base);
    assert.deepEqual(reference.runs.left, previous.reference.runs.left);
    assert.notEqual(reference.runs.right.tree, previous.reference.runs.right.tree);
  } else assert.deepEqual(reference, previous.reference);
  const original = previous.samples[0][0][0];
  assert.deepEqual([graph.project, graph.revision, graph.tree],
    [spec.fixture.project, reference.revision, reference.runs.base.tree]);
  assert.equal(graph.paths.length, original["ls-tree"].calls / 10);
  assert.deepEqual(graph.paths, [...new Set(graph.paths)].sort());
  assert.ok(spec.suite.entries.every((name) => graph.paths.includes(name)));
  assert.ok(!graph.paths.includes(spec.prefix + "/identity.js"));
}

function checkSample({ spec, mode }, graph, shape, s, baseline) {
  const explicit = s.arm === "explicit";
  const recursive = s.arm === "recursive";
  assert.equal(s.evidence, baseline.evidence, "Lookup evidence changed");
  assert.match(s.evidence, /^[a-f0-9]{64}$/);
  for (const key of ["entries", "bytes", "hits", "bypass"]) {
    count(s[key]);
    assert.equal(s[key], baseline[key]);
  }
  assert.ok(s.bytes > 0 && s.bytes <= maxBytes && s.entries > 0 && s.entries <= maxEntries);
  assert.equal(s.bypass, 0);
  assert.equal(s.blob.calls, s.entries);
  assert.equal(s["rev-parse"].calls, 3);
  assert.equal(s["write-tree"].calls, 2);

  const names = graph.paths;
  const paths = s.blob.calls + s.hits;
  const extra = paths - 5 * names.length;
  if (mode === "import") assert.ok(extra > 0 && extra % 3 === 0);
  else assert.equal(extra, 0);
  const attempted = recursive || (explicit && mode !== "stale");
  const failed = recursive && spec.over;
  const listings = s.listings;
  assert.equal(listings.calls, attempted ? 5 : 0);
  assert.equal(listings.invalid, failed ? 5 : 0);
  const candidates = names.filter((p) => mode !== "missing" || p !== spec.suite.entries[1]);
  const bytes = candidates.reduce((n, p) => n + 54 + Buffer.byteLength(p), 0);
  const accepted = attempted && !failed ? 5 : 0;
  assert.equal(listings.entries, accepted * (explicit ? candidates.length : shape.entries));
  assert.equal(listings.bytes, accepted * (explicit ? bytes : shape.bytes));
  assert.deepEqual(s.overflow, { entries: failed && spec.dimension === "entries" ? 5 : 0,
    bytes: failed && spec.dimension === "bytes" ? 5 : 0, skipped: 0 });
  const missing = explicit ? (mode === "missing" ? 5 : extra) : 0;
  assert.equal(listings.missing, missing);
  assert.equal(listings.served, attempted && !failed ? paths - missing : 0);
  assert.equal(s["ls-tree"].calls, paths - listings.served);
  if (explicit) {
    count(s.discovery);
    assert.ok(s.discovery > 0);
    assert.deepEqual(s.discoveryCalls, { revisions: 2, queries: names.length, blobs: names.length });
    if (mode === "import") {
      assert.deepEqual(s.fallback, spec.prefix === "src" ? ["src/identity.js"] :
        ["source/identity.js", "source/internal/_identity.js"]);
      assert.equal(s.fallback.length * 3, extra);
      assert.ok(s.fallback.every((path) => !names.includes(path)));
    } else {
      const expected = mode === "stale" ? names : mode === "missing" ? [spec.suite.entries[1]] : [];
      assert.deepEqual(s.fallback, expected);
    }
  } else {
    assert.equal(s.discovery, undefined);
    assert.equal(s.discoveryCalls, undefined);
  }
  count(s.total);
  let cost = s.discovery ?? 0;
  for (const op of [listings, s["ls-tree"], s.blob, s["rev-parse"], s["write-tree"]]) {
    count(op.calls);
    count(op.ns);
    assert.equal(op.calls > 0, op.ns > 0);
    cost += op.ns;
  }
  assert.ok(s.total > cost);
}

function gitCalls(sample) {
  const execution = { revisions: sample["rev-parse"].calls, writes: sample["write-tree"].calls,
    queries: sample["ls-tree"].calls, listings: sample.listings.calls, blobs: sample.blob.calls };
  const discovery = { revisions: 0, writes: 0, queries: 0, listings: 0, blobs: 0, ...sample.discoveryCalls };
  const total = {};
  for (const key of Object.keys(execution)) total[key] = execution[key] + discovery[key];
  return { execution, discovery, total };
}

function summarize(item, graph, shape, rounds, baseline) {
  assert.deepEqual(rounds.map((r) => r.map((s) => s.arm)), pathOrders);
  const metrics = {}, times = {};
  for (const arm of arms) {
    const samples = rounds.map((r) => r.find((s) => s.arm === arm));
    for (const s of samples) checkSample(item, graph, shape, s, baseline);
    const calls = gitCalls(samples[0]);
    for (const s of samples) assert.deepEqual(gitCalls(s), calls);
    times[arm] = samples.map((s) => s.total);
    metrics[arm] = { total: distribution(times[arm]), calls };
    if (arm === "explicit") {
      times.execution = samples.map((s) => s.total - s.discovery);
      metrics.explicit.discovery = distribution(samples.map((s) => s.discovery));
      metrics.explicit.execution = distribution(times.execution);
    }
  }
  const results = {};
  for (const method of ["individual", "recursive"]) {
    results[method] = paired(times[method], times.explicit);
    results[method + "WithoutDiscovery"] = paired(times[method], times.execution);
  }
  return { metrics, results };
}

function compare(item, first, second) {
  const { id, reference, original } = first;
  assert.deepEqual([id, second.id], [item.id, item.id]);
  assert.deepEqual(second.reference, reference);
  assert.deepEqual(second.original, original);
  checkInputs(item, reference, original);
  const samples = [first.rounds, second.rounds];
  const summaries = samples.map((r) => summarize(item, original, reference.shapes[0], r, first.rounds[0][0]));
  const repeatable = {};
  for (const k of Object.keys(summaries[0].results)) repeatable[k] = summaries.every((s) => s.results[k].passes);
  return { id, reference, original, samples, summaries, repeatable };
}

export function pathReport(forward, reverse) {
  const cases = pathCases();
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement session");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  for (const s of [forward, reverse]) assert.equal(s.results.length, cases.length);
  const results = cases.map((item, i) => compare(item, forward.results[i], reverse.results.at(-i - 1)));
  for (const result of results) {
    const stale = results.find((r) => r.original.project === result.original.project && r.id.endsWith("-stale"));
    const exact = stale.samples[0][0].find((s) => s.arm === "explicit").fallback;
    assert.deepEqual(result.original.paths, exact, "Original graph differs from exact lookups");
  }
  return { version: 1, baselineRevision: "2e0f1f4bd88fab8ba2ea4fec566f6df4a5b5765f", referenceSha256,
    environment: forward.environment, unit: "ns", results, controlsPass: true };
}

export function replayPaths({ environment, results }) {
  const session = (order, i) => {
    const raw = results.map(({ id, reference, original, samples }) => {
      assert.equal(samples.length, 2);
      return { id, reference, original, rounds: samples[i] };
    });
    return { order, environment, results: i ? raw.reverse() : raw };
  };
  return pathReport(session("forward", 0), session("reverse", 1));
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4, "Pass forward and reverse process outputs");
  const report = pathReport(...process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8"))));
  console.log(JSON.stringify(report, null, 1));
}
