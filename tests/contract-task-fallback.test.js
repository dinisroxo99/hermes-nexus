import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { confirmationCases } from "../scripts/benchmarks/bounded-confirmation-cases.mjs";
import { createSwitch } from "../scripts/benchmarks/contract-overflow-switch.mjs";
import { taskReport } from "../scripts/benchmarks/check-task-fallback.mjs";

const entries = ["src/api.js", "src/caller.js"];
const suite = { entries };
const binding = { project: "demo", revision: "f".repeat(40), tree: "a".repeat(40) };
const entry = (path) => "100644 blob " + "c".repeat(40) + "\t" + path;
const valid = Buffer.from(entries.map(entry).join("\0") + "\0");
const fail = (code) => { throw Object.assign(Error(code), { code }); };
const policy = () => createSwitch({ arm: "task" });

// Both merges have the same tree ID and separate clones. Count visits,
// including a repeated merge tree, independently of the module count.
function run(select, listTree, git = (args) => entry(args[3])) {
  const root = process.cwd();
  const repo = join(root, "base"), left = join(root, "left"), right = join(root, "right");
  const f = { root, repo, listTree, git };
  const plan = select(f, binding, suite);
  assert.equal(plan.reason, null);
  const { reader, stats, overflow } = plan.recursive;
  for (const [i, dir] of [repo, left, right, left, right].entries()) {
    for (const path of entries) {
      assert.equal(reader.git(["ls-tree", "abcdd"[i].repeat(40), "--", path], dir), entry(path));
    }
  }
  return { plan, stats, overflow };
}

test("a full base buffer suppresses four visits, then the same base gets another probe", () => {
  const { select } = policy();
  const calls = [];
  for (let i = 0; i < 2; i++) {
    const { plan, stats, overflow } = run(select, (tree, prefix, dir, probe) => {
      calls.push(probe);
      return fail("ENOBUFS");
    });
    assert.equal(plan.mode, "exact");
    assert.equal(plan.slot, undefined);
    assert.deepEqual(plan.probe.transport, { received: null, failure: "buffer", budget: 73728 });
    assert.deepEqual(stats.listings, plan.probe.listings);
    assert.equal(stats["ls-tree"].calls, 10);
    assert.deepEqual(overflow, { entries: 0, bytes: 0, skipped: 4 });
  }
  assert.deepEqual(calls, ["wide", "wide"]);
  const retry = run(select, () => valid);
  assert.equal(retry.plan.mode, "recursive");
  assert.equal(retry.stats.listings.calls, 5);
  assert.equal(retry.stats.listings.served, 10);
  assert.equal(retry.stats["ls-tree"].calls, 0);
});

test("transient errors, incomplete data and an interrupted edited tree do not suppress later visits", () => {
  for (const bad of [() => fail("EAGAIN"), () => fail("ETIMEDOUT"), () => valid.subarray(0, -1),
    () => Buffer.from("malformed\0"), () => Buffer.alloc(73729)]) {
    const { select } = policy();
    const { plan, stats, overflow } = run(select, (tree, prefix, dir, probe) => probe ? bad() : valid);
    assert.equal(plan.mode, "recursive");
    assert.equal(stats.listings.calls, 5);
    assert.equal(stats.listings.invalid, 1);
    assert.equal(stats["ls-tree"].calls, 2);
    assert.equal(overflow.skipped, 0);
    assert.equal(run(select, () => valid).stats["ls-tree"].calls, 0);
  }
  const { select } = policy();
  const edited = run(select, (tree) => tree === "b".repeat(40) ? fail("ENOBUFS") : valid);
  assert.equal(edited.stats.listings.calls, 5);
  assert.equal(edited.stats["ls-tree"].calls, 2);
  assert.deepEqual(edited.overflow, { entries: 0, bytes: 1, skipped: 0 });
});

test("failed exact lookup aborts and cannot suppress a later probe or prevent confirmed switching", () => {
  const { select } = policy();
  assert.throws(() => run(select, () => fail("ENOBUFS"), () => fail("exact failed")), /exact failed/);
  const over = Buffer.from(Array.from({ length: 513 }, (_, i) => entry("src/m" + i + ".js")).join("\0") + "\0");
  const f = { repo: join(process.cwd(), "base"), listTree: () => over };
  const confirmed = select(f, binding, suite);
  assert.equal(confirmed.reason, "entries");
  assert.equal(confirmed.mode, "two");
  assert.equal(select(f, binding, suite).probe, null);
  const changed = select({ ...f, listTree: () => valid }, { ...binding, revision: "e".repeat(40) }, suite);
  assert.equal(changed.mode, "recursive");
  assert.equal(changed.probe.listings.calls, 1);
});

const load = (name) => JSON.parse(readFileSync(
  new URL("../docs/development/task-fallback-" + name + ".json", import.meta.url)));

test("mixed-size controls bind every visit to the corresponding frozen tree", () => {
  const cases = confirmationCases();
  const controls = load("controls");
  assert.deepEqual(controls.map((r) => r.base), ["d3-array-73729", "d3-array-original", "ramda-73729", "ramda-original"]);
  for (const result of controls) {
    const base = cases.find((item) => item.id === result.base);
    const edited = cases.find((item) => item.id === result.project + (base.padded ? "-original" : "-73729"));
    assert.equal(result.project, base.spec.project);
    assert.deepEqual(result.visits, ["base", "left", "right", "forward", "reverse"].map((stage, i) =>
      ({ stage, tree: (i ? edited : base).reference.references[2].runs[stage].tree })));
    const n = base.reference.graphs[2].paths.length;
    const { individual, wide, task } = result.observations;
    assert.equal(individual.exact, n * 5);
    assert.equal(wide.exact, base.padded ? n : 4 * n);
    assert.equal(task.exact, base.padded ? n * 5 : 4 * n);
    assert.equal(task.skipped, base.padded ? 4 : 0);
    assert.equal(task.calls + task.skipped, 5);
    if (!base.padded) assert.deepEqual(task, wide);
    for (const arm of [wide, task]) {
      assert.equal(arm.blobs, individual.blobs);
      assert.equal(arm.served + arm.exact, individual.exact);
    }
  }
});

test("observed skipping preserves exact reads, probe costs and paired statistics", () => {
  const sessions = [load("forward"), load("reverse")];
  const report = taskReport(...sessions);
  assert.deepEqual(report, load("results"));
  for (const [k, session] of sessions.entries()) {
    assert.equal(createHash("sha256").update(JSON.stringify(session)).digest("hex"), report.sessionSha256[k]);
    for (const record of session.results) {
      const result = report.results.find((item) => item.id === record.id);
      const { metrics, results } = result.summaries[k];
      const totals = {};
      for (const [arm, metric] of Object.entries(metrics)) {
        totals[arm] = record.rounds.map((round) => {
          const tasks = round.find((seq) => seq[0].arm === arm);
          let calls = 0, skipped = 0;
          for (const s of tasks) {
            for (const op of ["listings", "ls-tree", "rev-parse", "write-tree", "blob"]) calls += s[op].calls;
            for (const count of Object.values(s.discoveryCalls ?? {})) calls += count;
            if (s.decision?.reason) calls += s.decision.probe.listings.calls;
            skipped += s.overflow.skipped;
          }
          assert.equal(calls, metric.calls);
          assert.equal(skipped, metric.skipped);
          return tasks.reduce((n, s) => n + s.total, 0);
        });
      }
      if (result.shape.bytes > 73728) {
        assert.equal(metrics.task.calls, metrics.individual.calls + 5);
        assert.equal(metrics.wide.calls - metrics.task.calls, 20);
        assert.equal(metrics.task.skipped, 20);
        assert.equal(metrics.task.exact, metrics.individual.exact);
      } else assert.equal(metrics.task.skipped, 0);
      for (const [arm, stats] of Object.entries(results)) {
        const differences = totals[arm].map((n, i) => n - totals.task[i]);
        assert.equal(stats.saving, differences.reduce((a, b) => a + b, 0));
        assert.equal(stats.wins, differences.filter((n) => n > 0).length);
        assert.equal(stats.passes, stats.wins >= 7 && stats.saving > 0);
      }
    }
  }
});

test("replay rejects invented skips, missing probes, omitted lookups and evidence drift", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (s) => { s[0].decision.probe.transport.failure = "git"; },
    (s) => { s[0].decision.probe.listings.calls++; },
    (s) => { s[0].listings.ns++; },
    (s) => { s[0].overflow.bytes++; },
    (s) => { s[1].decision.probe = null; },
    (s) => { s[1].decision.mode = "recursive"; },
    (s) => { s[1].total = s[1].decision.ns; },
    (s) => { s[2].overflow.skipped--; },
    (s) => { s[3]["ls-tree"].calls--; },
    (s) => { s[4].evidence = "0".repeat(64); },
    (_, r) => { r.rounds.pop(); },
    (_, r) => { r.visits[0].base.shape.bytes--; },
    (_, r) => { r.rounds[0].find((seq) => seq[0].arm === "wide")[0].overflow.skipped++; }
  ]) {
    const forward = load("forward");
    const record = forward.results.find((x) => x.id === "d3-array-73729");
    mutate(record.rounds[0].find((seq) => seq[0].arm === "task"), record);
    assert.throws(() => taskReport(forward, reverse));
  }
  assert.throws(() => taskReport({ failure: {} }, reverse), /Rejected/);
});
