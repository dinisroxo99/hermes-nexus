import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createSwitch } from "../scripts/benchmarks/contract-overflow-switch.mjs";
import { pathCollectionReport } from "../scripts/benchmarks/check-task-paths.mjs";

const source = "src/api.js";
const extra = "src/new.js";
const binding = { project: "demo", revision: "f".repeat(40), tree: "a".repeat(40) };
const entry = (tree, name) => "100644 blob " + tree + "\t" + name;
const listing = (tree, names) => Buffer.from(names.map((name) => entry(tree, name)).join("\0") + "\0");
const policy = () => createSwitch({ arm: "collect" });

function setup({ select = policy().select, probe, literal, exact } = {}) {
  const root = process.cwd();
  const repo = join(root, "base");
  const queries = [];
  const f = {
    root, repo,
    listTree(tree) {
      if (probe) return probe(tree);
      throw Object.assign(Error("limit"), { code: "ENOBUFS", stdout: listing(tree, [extra]) });
    },
    listPaths(tree, names, dir) {
      queries.push({ tree, names: [...names], dir });
      return literal ? literal(tree, names) : listing(tree, names);
    },
    git(args) { return exact ? exact(args) : entry(args[1], args[3]); }
  };
  const plan = select(f, binding, { entries: [source] });
  const { reader, stats, overflow } = plan.recursive;
  function read(stage, names) {
    const tree = "abcdd"[stage].repeat(40);
    const dir = join(root, ["base", "left", "right", "left", "right"][stage]);
    for (const name of names) {
      assert.equal(reader.git(["ls-tree", tree, "--", name], dir), entry(tree, name));
    }
  }
  return { plan, stats, overflow, read, queries };
}

test("collect only exact base names, resolve all visits separately and retry new imports exactly", () => {
  const select = policy().select;
  const { read, stats, plan, queries } = setup({ select });
  assert.equal(plan.mode, "collect");
  read(0, ["src/z.js", source, source]);
  for (let i = 1; i < 5; i++) read(i, [source, extra]);
  assert.deepEqual(queries.map((q) => q.tree[0]), ["b", "c", "d", "d"]);
  assert.notEqual(queries[2].dir, queries[3].dir);
  for (const q of queries) assert.deepEqual(q.names, [source, "src/z.js"]);
  assert.equal(stats.collection.baseReads, 3);
  assert.equal(stats.collection.literalCalls, 4);
  assert.equal(stats.collection.laterExact, 4);
  assert.equal(stats.listings.missing, 4);
  assert.equal(stats["ls-tree"].calls, 7);
  const next = setup({ select });
  next.read(0, [source]);
  next.read(1, [source]);
  assert.deepEqual(next.queries[0].names, [source]);
  const small = setup({ select, probe: (tree) => listing(tree, [source]) });
  assert.equal(small.plan.mode, "recursive");
  assert.equal(small.stats.collection, undefined);
});

test("enforce the 96-name and 2,048-byte limits independently with no partial hints", () => {
  const short = Array.from({ length: 96 }, (_, i) => "src/m" + i + ".js");
  const long = short.slice(0, 16).map((name) => name.slice(0, -3).padEnd(124, "x") + ".js");
  assert.equal(long.reduce((n, name) => n + Buffer.byteLength(name) + 1, 0), 2048);
  const tooLong = [...long.slice(1), "src/a" + long[0].slice(4)];
  for (const [names, reject] of [[long, false], [short, false], [tooLong, true], [[...short, extra], true]]) {
    const { read, queries, stats, overflow } = setup();
    read(0, [...names, names[0]]);
    read(1, [names[0]]);
    assert.equal(stats.collection.rejected, reject);
    assert.equal(queries.length, reject ? 0 : 1);
    assert.equal(stats.collection.names.length, reject ? 0 : names.length);
    assert.equal(stats.collection.bytes, reject ? 0 : names.reduce((n, name) => n + name.length + 1, 0));
    assert.equal(overflow.skipped, Number(reject));
    assert.equal(stats.collection.laterExact, Number(reject));
  }
});

test("absent paths, malformed and unavailable literal results fall back without changing the list", () => {
  for (const bad of [
    (t) => listing(t, [source]),
    (t) => listing(t, [source, source]),
    (t) => listing(t, [source, "src/unrequested.js"]),
    (t) => listing(t, [source, extra]).subarray(0, -1),
    () => { throw Object.assign(Error("busy"), { code: "EAGAIN" }); }
  ]) {
    const input = setup({ literal: (t, names) => t.startsWith("b") ? bad(t) : listing(t, names) });
    input.read(0, [source, extra]);
    input.read(1, [extra]);
    input.read(2, [extra]);
    assert.equal(input.stats.collection.laterExact, 1);
    assert.equal(input.stats.listings.served, 1);
    assert.deepEqual(input.queries[0].names, input.queries[1].names);
  }
  const input = setup({ exact: () => { throw Error("missing module"); } });
  assert.throws(() => input.read(0, [source]), /missing module/);
  assert.equal(input.stats.collection.baseReads, 0);
});

test("transient or malformed base responses cannot start collection", () => {
  for (const probe of [
    () => { throw Object.assign(Error("busy"), { code: "EAGAIN" }); },
    () => Buffer.from("invalid\0")
  ]) {
    const { read, plan, stats, queries } = setup({ probe });
    read(0, [source]);
    read(1, [source]);
    assert.equal(plan.mode, "recursive");
    assert.equal(stats.collection, undefined);
    assert.equal(stats.listings.calls, 2);
    assert.equal(queries.length, 0);
  }
});

const load = (name) => JSON.parse(readFileSync(new URL("../docs/development/" + name + ".json", import.meta.url)));

test("mixed visits keep prior tree identities and match Wide's number of Git calls", () => {
  const previous = load("task-fallback-controls");
  const rows = load("task-paths-controls");
  assert.equal(rows.length, 4);
  for (const [i, row] of rows.entries()) {
    const { collect, ...baseline } = row.observations;
    assert.deepEqual({ ...row, observations: baseline }, previous[i]);
    const { collection, ...reads } = collect;
    assert.deepEqual(reads, baseline.wide);
    if (row.base.endsWith("-original")) assert.equal(collection, undefined);
    else {
      assert.equal(collection.literalCalls, 4);
      assert.equal(collection.baseReads, reads.exact);
      assert.equal(collection.laterExact, 0);
      assert.equal(collection.rejected, false);
    }
  }
});

test("replay verifies calls, candidate size, contract evidence and paired comparisons", () => {
  const sessions = [load("task-paths-forward"), load("task-paths-reverse")];
  const report = pathCollectionReport(...sessions);
  assert.deepEqual(report, load("task-paths-results"));
  for (const [k, session] of sessions.entries()) {
    assert.equal(createHash("sha256").update(JSON.stringify(session)).digest("hex"), report.sessionSha256[k]);
    for (const record of session.results) {
      const result = report.results.find((item) => item.id === record.id);
      const { metrics, results } = result.summaries[k];
      const totals = {};
      for (const [arm, metric] of Object.entries(metrics)) {
        totals[arm] = record.rounds.map((round) => {
          const tasks = round.find((seq) => seq[0].arm === arm);
          let calls = 0;
          for (const s of tasks) {
            for (const op of ["listings", "ls-tree", "rev-parse", "write-tree", "blob"]) calls += s[op].calls;
            for (const count of Object.values(s.discoveryCalls ?? {})) calls += count;
            if (s.decision?.reason) calls += s.decision.probe.listings.calls;
          }
          assert.equal(calls, metric.calls);
          return tasks.reduce((n, s) => n + s.total, 0);
        });
      }
      const m = metrics.collect;
      if (result.shape.bytes > 73728) {
        assert.equal(m.literalCalls, 20);
        assert.equal(m.exact, m.baseReads + m.laterExact);
        assert.equal(m.peakPayload, Math.max(...record.graphs.map((g) =>
          g.paths.reduce((n, path) => n + Buffer.byteLength(path) + 1, 0))));
        assert.equal(m.calls, metrics.task.calls - 4 * m.baseReads + 20);
      } else assert.equal(m.peakPayload, 0);
      for (const [arm, stats] of Object.entries(results)) {
        const differences = totals[arm].map((n, i) => n - totals.collect[i]);
        assert.equal(stats.saving, differences.reduce((a, b) => a + b, 0));
        assert.equal(stats.wins, differences.filter((n) => n > 0).length);
        assert.equal(stats.passes, stats.wins >= 7 && stats.saving > 0);
      }
    }
  }
});

test("reject altered paths, hidden discovery, uncharged work and missing exact queries", () => {
  const reverse = load("task-paths-reverse");
  for (const mutate of [
    (s) => { s[0].collection.names.reverse(); },
    (s) => { s[0].collection.bytes++; },
    (s) => { s[0].collection.ns = s[0].total; },
    (s) => { s[0].collection.baseReads--; },
    (s) => { s[1].collection.literalCalls--; },
    (s) => { s[1].decision.mode = "exact"; },
    (s) => { s[1].decision.probe.transport.failure = "git"; },
    (s) => { s[2].discovery = 1; },
    (s) => { s[2].listings.invalid++; },
    (s) => { s[3].collection.rejected = true; },
    (s) => { s[4]["ls-tree"].calls--; },
    (s) => { s[4].collection.laterExact--; },
    (s) => { s[4].evidence = "0".repeat(64); }
  ]) {
    const forward = load("task-paths-forward");
    const record = forward.results.find((x) => x.id === "ramda-73729");
    mutate(record.rounds[0].find((seq) => seq[0].arm === "collect"));
    assert.throws(() => pathCollectionReport(forward, reverse));
  }
  assert.throws(() => pathCollectionReport({ failure: {} }, reverse), /Rejected/);
});
