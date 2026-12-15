import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gitFixture } from "./helpers/git-fixture.js";
import { discoverPaths, pathReader } from "../scripts/benchmarks/contract-path-reader.mjs";
import { explicitBatch } from "../scripts/benchmarks/measure-contract-paths.mjs";
import { moduleSource } from "../scripts/benchmarks/merge-contract-runner.mjs";
import { pathReport, replayPaths } from "../scripts/benchmarks/check-contract-paths.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/explicit-path-results.json", import.meta.url)));
const path = "src/api.js";
const extra = "src/extra.js";
const source = "export default x => x;\n";

function fixture(t) {
  const f = gitFixture(t, { committed: false });
  f.write(path, source);
  f.write(extra, source);
  f.write("src/apiXjs", "unrelated");
  const revision = f.commit();
  const tree = f.git(["rev-parse", "HEAD^{tree}"]);
  const binding = { project: "demo", revision, tree };
  return { f, binding, candidates: { ...binding, paths: [path] } };
}

test("query literal module names and fall back for additional imports without mutating candidates", (t) => {
  const { f, binding, candidates } = fixture(t);
  const bytes = f.listPaths(binding.tree, [path, "src/absent.js"]);
  assert.equal(bytes.toString().split("\0").length, 2);
  assert.ok(bytes.toString().endsWith("\t" + path + "\0"));
  const { reader, stats, finish } = pathReader(f, binding, candidates);
  candidates.paths.push(extra);
  for (const name of [path, extra]) assert.equal(moduleSource(reader, f.repo, binding.tree, name), source);
  finish();
  assert.equal(stats.listings.calls, 1);
  assert.equal(stats.listings.served, 1);
  assert.equal(stats["ls-tree"].calls, 1);
  assert.deepEqual(stats.fallback, [extra]);
});

test("reject path expressions, duplicates, escaping paths and oversized arguments", (t) => {
  const { f, binding } = fixture(t);
  for (const names of [[], [path, path], ["src/*.js"], ["src/../other.js"], [":(glob)src/*.js"],
    ["src/x\0.js"], ["--help"], ["src/" + "a".repeat(252) + ".js"],
    Array.from({ length: 97 }, (_, i) => "src/m" + i + ".js"),
    Array.from({ length: 96 }, (_, i) => "src/" + "p".repeat(180) + i + ".js")]) {
    assert.throws(() => f.listPaths(binding.tree, names), /Invalid literal/);
  }
  assert.throws(() => f.listPaths("HEAD", [path]), /Invalid literal/);
});

test("a missing or stale graph cannot supply even a single tree entry", (t) => {
  const { f, binding, candidates } = fixture(t);
  for (const bad of [null, { ...candidates, project: "other" }, { ...candidates, paths: [] },
    { ...candidates, tree: "0".repeat(40) }, { ...candidates, revision: "0".repeat(40) }]) {
    const { reader, stats } = pathReader(f, binding, bad);
    assert.equal(moduleSource(reader, f.repo, binding.tree, path), source);
    assert.equal(stats.listings.calls, 0);
    assert.equal(stats["ls-tree"].calls, 1);
  }
});

test("discard a response containing an unrequested entry and reject absent modules", (t) => {
  const { f, binding, candidates } = fixture(t);
  const broken = { ...f, listPaths: () => f.listPaths(binding.tree, [path, extra]) };
  const { reader, stats } = pathReader(broken, binding, candidates);
  assert.equal(moduleSource(reader, f.repo, binding.tree, path), source);
  assert.equal(stats.listings.invalid, 1);
  assert.equal(stats["ls-tree"].calls, 1);
  assert.throws(() => moduleSource(reader, f.repo, binding.tree, "src/absent.js"), /regular module/);
});

test("an original name always resolves in the requested Git tree", (t) => {
  const { f, binding, candidates } = fixture(t);
  const changed = "export default x => x + 1;\n";
  f.write(path, changed);
  f.commit();
  const edited = f.git(["rev-parse", "HEAD^{tree}"]);
  f.write(path, "dirty");
  const { reader, stats } = pathReader(f, binding, candidates);
  assert.equal(moduleSource(reader, f.repo, binding.tree, path), source);
  assert.equal(moduleSource(reader, f.repo, edited, path), changed);
  f.git(["update-index", "--force-remove", path]);
  assert.throws(() => moduleSource(reader, f.repo, f.git(["write-tree"]), path), /regular module/);
  assert.equal(stats.listings.calls, 3);
  assert.equal(stats["ls-tree"].calls, 1);
});

test("a failed discovery preserves the partial Git counts and elapsed time", async (t) => {
  const { f, binding } = fixture(t);
  const progress = { rounds: [[]] };
  const broken = { ...f, readBlob() { throw new Error("Unreadable original"); } };
  await assert.rejects(explicitBatch(progress, undefined,
    (calls) => discoverPaths(broken, binding, { entries: [path] }, calls),
    () => assert.fail("Cannot start execution")), /Unreadable original/);
  const { sample } = progress.rejected;
  assert.ok(sample.discovery > 0);
  assert.equal(sample.total, sample.discovery);
  assert.deepEqual(sample.discoveryCalls, { revisions: 2, queries: 1, blobs: 1 });
  assert.deepEqual(progress.rounds, [[]]);
});

test("retain rejected executions and completed samples with changed graphs", async () => {
  const graph = { paths: [path] };
  for (const interrupted of [true, false]) {
    const progress = { rounds: [[]] };
    const sample = { arm: "explicit", total: 99 };
    await assert.rejects(explicitBatch(progress, { paths: [extra] }, () => ({ graph }), () => {
      if (interrupted) {
        progress.rejected = { sample, results: [], completedGroups: 0 };
        throw new Error("Execution interrupted");
      }
      return sample;
    }), interrupted ? /Execution interrupted/ : /Discovery changed/);
    assert.deepEqual(progress.rounds, [[]]);
    assert.deepEqual(progress.rejected.graph, graph);
    assert.equal(progress.rejected.sample, sample);
    assert.ok(sample.discovery > 0);
    assert.equal(sample.total, 99 + sample.discovery);
    if (interrupted) assert.equal(progress.rejected.completedGroups, 0);
  }
});

test("both processes replay the full reference and charge discovery once per explicit batch", () => {
  assert.deepEqual(replayPaths(data), data);
  assert.equal(data.results.length, 12);
  for (const item of data.results) {
    for (const [i, rounds] of item.samples.entries()) {
      const explicit = rounds.map((r) => r.find((s) => s.arm === "explicit"));
      const { discovery, execution, total } = item.summaries[i].metrics.explicit.calls;
      assert.equal(discovery.queries, item.original.paths.length);
      assert.equal(discovery.blobs, item.original.paths.length);
      for (const key of Object.keys(total)) assert.equal(total[key], execution[key] + discovery[key]);
      const actual = item.summaries[i].results;
      for (const comparator of ["individual", "recursive"]) {
        const durations = rounds.map((r) => r.find((s) => s.arm === comparator).total);
        const delta = durations.map((n, j) => n - explicit[j].total);
        const sum = (ns) => ns.reduce((a, b) => a + b, 0);
        assert.equal(actual[comparator].saving, sum(delta));
        assert.equal(actual[comparator + "WithoutDiscovery"].saving, sum(delta) + sum(explicit.map((s) => s.discovery)));
        assert.equal(actual[comparator].passes, sum(delta) > 0 && delta.filter((n) => n > 0).length >= 5);
      }
    }
  }
});

test("reject changed graphs, missed dependencies, invalid costs and interrupted sessions", () => {
  for (const mutate of [
    (item) => { item.original.paths.pop(); },
    (item) => { item.original.tree = "0".repeat(40); },
    (item) => { item.reference.runs.right.tree = item.reference.runs.base.tree; },
    (item, s) => { s.fallback.length = 0; },
    (item, s) => { s.listings.calls--; },
    (item, s) => { s.discovery = s.total; },
    (item, s) => { s.discoveryCalls.queries--; },
    (item, s) => { s.discoveryCalls.blobs++; },
    (item, s) => { s.evidence = "0".repeat(64); },
    (item, s) => { s["ls-tree"].calls--; }
  ]) {
    const copy = structuredClone(data);
    const item = copy.results.find((r) => r.id.endsWith("-import"));
    mutate(item, item.samples[0][0][2]);
    assert.throws(() => replayPaths(copy));
  }
  assert.throws(() => pathReport({ failure: {} }, {}), /Rejected/);
});
