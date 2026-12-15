import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { replayReuse, reuseReport } from "../scripts/benchmarks/check-path-reuse.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/path-reuse-results.json", import.meta.url)));

test("bind only original path hints and isolate VM and byte state on every hit", () => {
  const file = fileURLToPath(new URL("./helpers/probe-path-slot.mjs", import.meta.url));
  execFileSync(process.execPath, ["--experimental-vm-modules", file], { timeout: 30000, stdio: "pipe" });
});

test("replay independent five-task sequences and recompute the full paired savings", () => {
  assert.deepEqual(replayReuse(data), data);
  for (const { samples, summaries } of data.results) {
    for (const [i, rounds] of samples.entries()) {
      const sums = (arm) => rounds.map((r) =>
        r.find((tasks) => tasks[0].arm === arm).reduce((n, s) => n + s.total, 0));
      const reuse = sums("reuse");
      for (const arm of ["fresh", "individual"]) {
        const differences = sums(arm).map((value, j) => value - reuse[j]);
        const actual = summaries[i][arm];
        assert.equal(actual.saving, differences.reduce((a, b) => a + b));
        assert.equal(actual.wins, differences.filter((n) => n > 0).length);
        assert.equal(actual.passes, actual.saving > 0 && actual.wins >= 5);
      }
    }
  }
});

test("reject reused bytes, wrong hints, altered contracts, missing imports and invalid timings", () => {
  for (const mutate of [
    (s) => { s[1].blob.calls--; },
    (s) => { s[4].discoveryCalls.blobs++; },
    (s) => { s[3].hit = true; },
    (s) => { s[1].size = 1; },
    (s) => { s[2].fallback.pop(); },
    (s) => { s[2].total = s[2].discovery; },
    (s) => { s[1].evidence = "0".repeat(64); },
    (s, r) => { r.references[2].runs.forward.results = {}; },
    (s, r) => { r.graphs[1].paths.pop(); },
    (s, r) => { r.samples[1].pop(); }
  ]) {
    const copy = structuredClone(data);
    const result = copy.results[0];
    mutate(result.samples[0][0][2], result);
    assert.throws(() => replayReuse(copy));
  }
  assert.throws(() => reuseReport({ failure: {} }, {}), /Rejected/);
});
