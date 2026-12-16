import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { confirmedPathsReport } from "../scripts/benchmarks/check-confirmed-paths.mjs";
import { seededBatch } from "../scripts/benchmarks/contract-confirmed-paths.mjs";
import { createSwitch } from "../scripts/benchmarks/contract-overflow-switch.mjs";
import { pathSlot } from "../scripts/benchmarks/contract-path-slot.mjs";

const binding = { project: "demo", revision: "f".repeat(40), tree: "a".repeat(40) };
const source = "src/api.js";
const suite = { entries: [source] };
const slot = (byteLimit = 2048) => pathSlot({ capacity: 2, byteLimit });
const fixture = { repo: process.cwd(), git(args) {
  assert.equal(args[0], "rev-parse");
  return args[1] === "HEAD" ? binding.revision : binding.tree;
} };

function lookup(paths, entries, collect = () => [...entries].sort(), f = fixture) {
  const calls = { revisions: 0, queries: 0, blobs: 0 };
  return paths(f, binding, { entries }, calls, collect).then((result) => {
    assert.deepEqual(calls, { revisions: 2, queries: 0, blobs: 0 });
    return result;
  });
}

test("only complete lists survive and repeated lookups refresh recency", async () => {
  const paths = slot();
  const a = [source], b = [source, "src/b.js"], c = [...b].reverse();
  const names = [source, "src/helper.js"];
  const first = await lookup(paths, a, () => names);
  assert.equal(first.hit, false);
  names.pop();
  first.graph.paths.push("src/edited.js");
  assert.equal((await lookup(paths, b)).hit, false);
  const again = await lookup(paths, a, assert.fail);
  assert.equal(again.hit, true);
  assert.deepEqual(again.graph.paths, [source, "src/helper.js"]);
  const third = await lookup(paths, c);
  assert.equal(third.hit, false);
  assert.equal(third.storage.evictions, 1);
  assert.equal((await lookup(paths, a, assert.fail)).hit, true);
  assert.equal((await lookup(paths, b)).hit, false);
  const other = { ...fixture, repo: join(fixture.repo, "another") };
  assert.equal((await lookup(paths, b, () => b, other)).hit, false);
});

test("incomplete, invalid and oversized candidates cannot prime another task", async () => {
  const paths = slot();
  const a = [source];
  const empty = await lookup(paths, a, () => null);
  assert.deepEqual(empty.storage, { count: 0, evictions: 0, retained: 0, admitted: false });
  for (const names of [[], [source, source], ["src/other.js"], [source, "src/../other.js"],
    ["src/z.js", source], ["source/a.js", source], [source, "src/" + "a".repeat(250) + ".js"],
    [source, ...Array.from({ length: 96 }, (_, i) => "src/x" + i + ".js")].sort(),
    [source, ...Array.from({ length: 20 }, (_, i) => "src/" + "x".repeat(100) + i + ".js")].sort()]) {
    await assert.rejects(lookup(paths, a, () => names));
  }
  const { size, hit } = await lookup(paths, a);
  assert.equal(hit, false);
  const tight = slot(size - 1);
  assert.equal((await lookup(tight, a)).storage.admitted, false);
  assert.equal((await lookup(tight, a)).hit, false);
  const exact = slot(size);
  assert.equal((await lookup(exact, a)).storage.retained, size);
  assert.equal((await lookup(exact, a, assert.fail)).hit, true);
  assert.equal((await lookup(exact, ["src/xyz.js"])).storage.evictions, 1);
});

test("a stale checkout fails before using or collecting a path list", async () => {
  for (const ref of ["HEAD", binding.revision + "^{tree}"]) {
    const paths = slot();
    const stale = { ...fixture, git: (args) => args[1] === ref ? "0".repeat(40) : fixture.git(args) };
    for (const hit of [false, true]) {
      if (hit) await lookup(paths, suite.entries);
      let attempted = false;
      await assert.rejects(lookup(paths, suite.entries, () => { attempted = true; return [source]; }, stale));
      assert.equal(attempted, false);
    }
  }
});

test("failed contract grading preserves the rejected sample and prevents admission", async () => {
  const paths = slot();
  const progress = {};
  await lookup(paths, ["src/other.js"]);
  const trial = { groups: [], expected: [{ missing: true }] };
  await assert.rejects(seededBatch(fixture, binding, suite, trial, progress, undefined, paths),
    /Changed checks or tree/);
  assert.equal(progress.rejected.completedGroups, 0);
  assert.equal(progress.rejected.sample.arm, "seed");
  assert.equal(progress.rejected.seedTiming.admission, 0);
  assert.deepEqual(progress.rejected.discoveryCalls, { revisions: 2, queries: 0, blobs: 0 });
  assert.equal((await lookup(paths, suite.entries)).hit, false);
  assert.equal((await lookup(paths, ["src/other.js"])).hit, false);
});

test("interrupted or invalid probes cannot prime a later task", () => {
  const policy = createSwitch({ arm: "seed" });
  let calls = 0;
  let mode = "invalid";
  const f = { ...fixture, listTree() {
    calls++;
    if (mode === "invalid") return Buffer.alloc(73728);
    if (mode === "complete") return Buffer.from(Array.from({ length: 513 }, (_, i) =>
      "100644 blob " + binding.tree + "\tsrc/api" + i + ".js\0").join(""));
    throw Object.assign(Error(), { code: "ENOBUFS" });
  } };
  assert.equal(policy.select(f, binding, suite).mode, "recursive");
  mode = "interrupted";
  for (let i = 0; i < 2; i++) {
    const plan = policy.select(f, binding, suite);
    assert.equal(plan.mode, "collect");
    assert.equal(plan.slot, undefined);
  }
  mode = "complete";
  const first = policy.select(f, binding, suite);
  assert.equal(first.reason, "entries");
  assert.equal(first.mode, "seed");
  assert.equal(policy.select(f, binding, suite).slot, first.slot);
  assert.equal(calls, 4);
  const next = policy.select(f, { ...binding, revision: "c".repeat(40) }, suite);
  assert.notEqual(next.slot, first.slot);
  assert.equal(calls, 5);
});

const load = (name) => JSON.parse(readFileSync(new URL(
  "../docs/development/confirmed-paths-" + name + ".json", import.meta.url)));

test("paired periods keep raw times, discarded probes and changed imports", () => {
  const sessions = [load("forward"), load("reverse")];
  const report = confirmedPathsReport(...sessions);
  assert.deepEqual(report, load("results"));
  for (const [k, session] of sessions.entries()) {
    for (const record of session.results) {
      const row = report.results.find((item) => item.id === record.id);
      const full = row.summaries[k].metrics;
      if (row.shape.bytes === 73728) {
        assert.equal(full.seed.calls, full.collect.calls - full.seed.baseReads - 2);
        assert.equal(full.seed.hits, 3);
        assert.equal(full.seed.literalCalls, 8);
        assert.equal(full.seed.exact, full.seed.baseReads + (record.project === "ramda" ? 6 : 3));
        assert.equal(row.periods.later.summaries[k].metrics.collect.calls,
          row.periods.later.summaries[k].metrics.seed.calls);
      } else {
        assert.equal(full.seed.calls, full.collect.calls);
        assert.equal(full.seed.hits, 0);
      }
      for (const [period, indexes] of [[row, [0, 1, 2, 3, 4]], [row.periods.first, [0]],
        [row.periods.pair, [0, 1]], [row.periods.later, [2, 3, 4]], [row.periods.changed, [4]]]) {
        const { metrics, results } = period.summaries[k];
        const times = {};
        for (const arm of Object.keys(metrics)) {
          times[arm] = record.rounds.map((round) => {
            const tasks = round.find((seq) => seq[0].arm === arm);
            let total = 0, calls = 0;
            for (const i of indexes) {
              const s = tasks[i];
              total += s.total;
              for (const op of ["listings", "ls-tree", "rev-parse", "write-tree", "blob"]) calls += s[op].calls;
              for (const n of Object.values(s.discoveryCalls ?? {})) calls += n;
              if (s.decision && row.shape.bytes === 73728 && i === 0) calls++;
            }
            assert.equal(calls, metrics[arm].calls);
            return total;
          });
          const sorted = [...times[arm]].sort((a, b) => a - b);
          assert.deepEqual(metrics[arm].total, { median: (sorted[3] + sorted[4]) / 2, p95: sorted[7] });
        }
        for (const [arm, stats] of Object.entries(results)) {
          const differences = times[arm].map((n, i) => n - times.seed[i]);
          assert.equal(stats.saving, differences.reduce((a, b) => a + b, 0));
          assert.equal(stats.wins, differences.filter((n) => n > 0).length);
          assert.equal(stats.passes, stats.wins >= 7 && stats.saving > 0);
          assert.equal(period.repeatable[arm], period.summaries.every((s) => s.results[arm].passes));
        }
      }
    }
  }
});

test("replay rejects missing checks, premature hits, duplicate work and uncharged time", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (s) => { s[0].collection.names.pop(); },
    (s) => { s[0].collection.bytes++; },
    (s) => { s[0].collection.rejected = true; },
    (s) => { s[0].collection.ns = s[0].total; },
    (s) => { s[0].decision.mode = "two"; },
    (s) => { s[0].decision.probe.listings.calls--; },
    (s) => { s[0].decision.probe.transport.received++; },
    (s) => { s[0].seedTiming.admission = 0; },
    (s) => { s[1].seedTiming.lookup--; },
    (s) => { s[1].hit = true; },
    (s) => { s[1].storage.retained++; },
    (s) => { s[1].discoveryCalls.blobs++; },
    (s) => { s[1].collection.literalCalls--; },
    (s) => { s[2].collection = s[0].collection; },
    (s) => { s[2].seedTiming.admission = 1; },
    (s) => { s[3].discoveryCalls.revisions--; },
    (s) => { s[4]["ls-tree"].calls--; },
    (s) => { s[4].fallback = []; },
    (s) => { s[4].evidence = "0".repeat(64); }
  ]) {
    const forward = load("forward");
    const record = forward.results.find((x) => x.id === "ramda-73728");
    mutate(record.rounds[0].find((seq) => seq[0].arm === "seed"));
    assert.throws(() => confirmedPathsReport(forward, reverse));
  }
  assert.throws(() => confirmedPathsReport({ failure: {} }, reverse), /Rejected/);
});
