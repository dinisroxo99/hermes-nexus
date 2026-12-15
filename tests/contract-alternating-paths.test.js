import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { alternatingReport, replayAlternating } from "../scripts/benchmarks/check-alternating-paths.mjs";
import { pathSlot } from "../scripts/benchmarks/contract-path-slot.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/alternating-path-results.json", import.meta.url)));

test("enforce total UTF-8 bytes, recency, exact fallback and changed Git bases", () => {
  const script = fileURLToPath(new URL("./helpers/probe-alternating-paths.mjs", import.meta.url));
  execFileSync(process.execPath, ["--experimental-vm-modules", script], { timeout: 30000, stdio: "pipe" });
});

test("reject invalid slot counts and unbounded two-slot budgets", () => {
  for (const capacity of [0, -1, 1.5, 3]) assert.throws(() => pathSlot({ capacity, byteLimit: 1024 }));
  for (const byteLimit of [0, -1, 1.5, Infinity, NaN, undefined]) {
    assert.throws(() => pathSlot({ capacity: 2, byteLimit }));
  }
});

test("all alternating samples match the pinned outcomes and include the full cost of reuse", () => {
  assert.deepEqual(replayAlternating(data), data);
  assert.equal(data.byteLimit, 2048);
  for (const result of data.results) {
    for (const [i, rounds] of result.samples.entries()) {
      const summary = result.summaries[i];
      const totals = (arm) => rounds.map((r) =>
        r.find((tasks) => tasks[0].arm === arm).reduce((n, s) => n + s.total, 0));
      const two = totals("two");
      assert.deepEqual([summary.metrics.one.evictions, summary.metrics.two.evictions], [4, 0]);
      assert.deepEqual([summary.metrics.one.hits, summary.metrics.two.hits], [0, 3]);
      for (const arm of ["individual", "one"]) {
        const differences = totals(arm).map((value, j) => value - two[j]);
        const actual = summary[arm];
        assert.equal(actual.saving, differences.reduce((a, b) => a + b));
        assert.equal(actual.wins, differences.filter((n) => n > 0).length);
        assert.equal(actual.passes, actual.saving > 0 && actual.wins >= 5);
      }
    }
  }
});

test("reject changed identity, evidence, budget accounting, discoveries, order and imports", () => {
  for (const mutate of [
    (s) => { s[1].storage.retained--; },
    (s) => { s[1].storage.evictions++; },
    (s) => { s[2].hit = false; },
    (s) => { s[2].discoveryCalls.queries++; },
    (s) => { s[3].size++; },
    (s) => { s[4].fallback.pop(); },
    (s) => { s[1].total = s[1].discovery; },
    (s, r) => { r.cloneBytes[0]++; },
    (s, r) => { r.graphs[0].paths[0] = "src/wrong.js"; },
    (s, r) => { r.references.reverse(); },
    (s, r) => { r.samples[0][0].reverse(); },
    (s, r) => { for (const tasks of r.samples[0][0]) tasks[1].evidence = "0".repeat(64); }
  ]) {
    const copy = structuredClone(data);
    const result = copy.results[0];
    mutate(result.samples[0][0].find((tasks) => tasks[0].arm === "two"), result);
    assert.throws(() => replayAlternating(copy));
  }
  assert.throws(() => alternatingReport({ failure: {} }, {}), /Rejected/);
});
