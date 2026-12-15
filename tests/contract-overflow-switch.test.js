import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createSwitch } from "../scripts/benchmarks/contract-overflow-switch.mjs";
import { switchReport } from "../scripts/benchmarks/check-overflow-switch.mjs";

const load = (name, prefix = "observed-") => JSON.parse(readFileSync(
  new URL("../docs/development/overflow-switch-" + prefix + name + ".json", import.meta.url)));
const binding = { project: "demo", revision: "a".repeat(40), tree: "b".repeat(40) };
const source = "src/api.js";
const suite = { entries: [source] };
const entry = (path) => "100644 blob " + "c".repeat(40) + "\t" + path;
const listing = (rows) => Buffer.from(rows.join("\0") + "\0");
const rows = Array.from({ length: 512 }, (_, i) => entry("src/m" + i + ".js"));

test("base changes discard the switch and both path hints without sharing check state", () => {
  const script = fileURLToPath(new URL("./helpers/probe-overflow-switch.mjs", import.meta.url));
  execFileSync(process.execPath, ["--experimental-vm-modules", script], { timeout: 30000, stdio: "pipe" });
});

test("inconclusive listings use exact reads and never make the next task skip its probe", () => {
  const valid = listing([entry(source)]);
  for (const bad of [
    () => { throw Object.assign(Error("busy"), { code: "EAGAIN" }); },
    () => { throw Object.assign(Error("truncated"), { code: "ENOBUFS" }); },
    () => valid.subarray(0, -1),
    () => listing([...rows, rows[0]]),
    () => listing([...rows, entry("src/../other.js")]),
    () => listing([...rows, entry(source), "malformed"]),
    () => Buffer.alloc(65537, 1),
    () => listing([entry("src/other.js")])
  ]) {
    const policy = createSwitch();
    let attempts = 0;
    const f = { root: process.cwd(), repo: process.cwd(), git: () => entry(source), listTree() {
      return ++attempts === 1 ? bad() : valid;
    } };
    for (const exact of [1, 0]) {
      const plan = policy.select(f, binding, suite);
      assert.equal(plan.mode, "recursive");
      assert.equal(plan.reason, null);
      const { reader, stats } = plan.recursive;
      assert.equal(reader.git(["ls-tree", binding.tree, "--", source]), entry(source));
      assert.equal(stats["ls-tree"].calls, exact);
      assert.equal(stats.listings.calls, 1);
    }
    assert.equal(attempts, 2);
  }
});

test("probe reuses a complete 512-entry response but rejects an extra valid entry", () => {
  const f = { root: process.cwd(), repo: process.cwd(), listTree: () => listing([entry(source), ...rows.slice(1)]) };
  const policy = createSwitch();
  const first = policy.select(f, binding, suite);
  assert.equal(first.mode, "recursive");
  assert.equal(first.recursive.reader.git(["ls-tree", binding.tree, "--", source]), entry(source));
  assert.equal(first.recursive.stats.listings.calls, 1);
  assert.equal(first.recursive.stats.listings.served, 1);
  assert.equal(first.probe.listings.served, 0);
  assert.equal(first.probe.listings.entries, 512);
  f.listTree = () => listing([entry(source), ...rows]);
  const rejected = policy.select(f, binding, suite);
  assert.equal(rejected.reason, "entries");
  assert.equal(rejected.probe.listings.calls, 1);
  assert.equal(rejected.probe.listings.invalid, 1);
  assert.equal(rejected.probe.overflow.entries, 1);
  const reused = policy.select(f, binding, suite);
  assert.equal(reused.probe, null);
  assert.equal(reused.probeNs, 0);
  assert.equal(policy.select({ ...f, repo: f.repo + "/clone" }, binding, suite).reason, "entries");
});

test("the detection byte cannot serve an entry or convert malformed data into an overflow", () => {
  const contents = Array.from({ length: 512 }, (_, i) => entry(("src/m" + i + "-").padEnd(74, "x")));
  const at = listing(contents);
  const over = listing([...contents.slice(0, -1), contents.at(-1) + "x"]);
  const invalid = Buffer.from(over);
  invalid[invalid.length - 2] = 0xff;
  assert.equal(at.length, 65536);
  assert.equal(over.length, 65537);
  const policy = createSwitch();
  const plan = (bytes) => policy.select({ repo: process.cwd(), listTree: () => bytes }, binding, suite);
  assert.equal(plan(at).recursive.stats.listings.entries, 512);
  assert.equal(plan(invalid).recursive.stats.listings.entries, 0);
  assert.equal(plan(Buffer.concat([over, Buffer.from([0])])).mode, "recursive");
  const switched = plan(over);
  assert.equal(switched.reason, "bytes");
  assert.equal(switched.probe.overflow.bytes, 1);
  assert.equal(switched.probe.listings.invalid, 1);
  assert.equal(switched.recursive, undefined);
});

test("replay the raw processes and verify that the switch costs exactly one extra call after overflow", () => {
  const forward = load("forward"), reverse = load("reverse");
  const report = switchReport(forward, reverse);
  assert.deepEqual(report, load("results"));
  for (const [i, result] of report.results.entries()) {
    const padded = !result.id.endsWith("-original");
    for (const [j, s] of result.summaries.entries()) {
      const session = j ? reverse.results.at(-i - 1) : forward.results[i];
      const totals = (arm) => session.rounds.map((r) =>
        r.find((seq) => seq[0].arm === arm).reduce((n, sample) => n + sample.total, 0));
      const after = totals("switch");
      const expected = s.metrics[padded ? "two" : "recursive"];
      assert.equal(s.metrics.switch.calls, expected.calls + Number(padded));
      assert.equal(s.metrics.switch.rejected, Number(padded));
      for (const round of session.rounds) {
        const tasks = round.find((seq) => seq[0].arm === "switch");
        let calls = 0, rejected = 0;
        for (const sample of tasks) {
          const { probe } = sample.decision;
          if (probe?.listings.invalid) {
            calls += probe.listings.calls;
            rejected += probe.listings.invalid;
          }
          for (const op of ["listings", "ls-tree", "rev-parse", "write-tree", "blob"]) {
            calls += sample[op].calls;
          }
          for (const count of Object.values(sample.discoveryCalls ?? {})) calls += count;
          rejected += sample.listings.invalid;
        }
        assert.equal(calls, s.metrics.switch.calls);
        assert.equal(rejected, s.metrics.switch.rejected);
      }
      for (const [arm, actual] of Object.entries(s.results)) {
        const differences = totals(arm).map((value, k) => value - after[k]);
        assert.equal(actual.saving, differences.reduce((x, y) => x + y, 0));
        assert.equal(actual.wins, differences.filter((n) => n > 0).length);
        assert.equal(actual.passes, actual.saving > 0 && actual.wins >= 7);
      }
    }
  }
});

test("reject free probes, repeated misses, incorrect switch reasons, order and reference drift", () => {
  const reverse = load("reverse");
  for (const mutate of [
    (s) => { s[0].decision.ns = 0; },
    (s) => { s[0].decision.probeNs = 0; },
    (s) => { delete s[0].decision.probe; },
    (s) => { s[0].decision.probe.listings.calls++; },
    (s) => { s[0].decision.probe.listings.invalid = 0; },
    (s) => { s[0].decision.probe.listings.ns--; },
    (s) => { s[0].decision.probe.overflow.bytes = 0; },
    (s) => { s[0].decision.probe.listings.served++; },
    (s) => { s[1].decision.probe = s[0].decision.probe; },
    (s) => { s[1].decision.reason = "entries"; },
    (s) => { s[2].decision.probeNs = 1; },
    (s) => { s[3].hit = false; },
    (s) => { s[4].fallback.pop(); },
    (s) => { s[4].decision.mode = "recursive"; },
    (s) => { s[1].total = s[1].decision.ns + s[1].discovery; },
    (s, r) => { r.rounds.pop(); },
    (s, r) => { r.visits[0].base.tree = "0".repeat(40); }
  ]) {
    const forward = load("forward");
    const result = forward.results.find((s) => s.id === "d3-array-bytes");
    mutate(result.rounds[0].find((tasks) => tasks[0].arm === "switch"), result);
    assert.throws(() => switchReport(forward, reverse));
  }
  assert.throws(() => switchReport({ failure: {} }, {}), /Rejected/);
});

test("the initial observations cannot certify rejected probe counts", () => {
  const initial = load("results", "");
  assert.equal(initial.version, 1);
  assert.throws(() => switchReport(load("forward", ""), load("reverse", "")), /probe counters/);
});
