import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareGraphs } from "./check-shrinking-graphs.mjs";
import { matchedPositions, orders, positionSha256 } from "./measure-blob-position.mjs";

const widths = { sized: 24, ends: 24, fence: 24, demand: 24 };
const comparisons = [
  ["demandVsSized", "sized", "demand"], ["endsVsSized", "sized", "ends"],
  ["demandVsFence", "fence", "demand"], ["demandVsEnds", "ends", "demand"]
];

export function positionReport(forward, reverse) {
  const cases = matchedPositions();
  const report = compareGraphs(forward, reverse, {
    cases, referenceSha256: positionSha256, orders, widths, comparisons, includeListings: true
  });
  const prior = JSON.parse(readFileSync(new URL("../../docs/development/demand-blobs-gaps.json", import.meta.url)));
  for (const [i, row] of report.results.entries()) {
    const { item } = cases[i];
    row.position = item.position;
    row.retained = Boolean(item.retain);
    row.primary = item.position === "gaps" && item.kib === 132;
    const diagnostic = prior.find((r) => r.id === row.id);
    assert.equal(Boolean(diagnostic), row.primary);
    // compareGraphs already verified every request digest and transport
    // counter in all 16 rounds against the exact traces for this tree.
    const samples = forward.results[i].rounds[0];
    const sample = (arm) => samples.find((s) => s.arm === arm);
    if (item.position === "outer") assert.equal(sample("ends").requests, sample("sized").requests);
    for (const { metrics } of row.summaries) {
      for (const [arm, m] of Object.entries(metrics)) {
        const s = sample(arm);
        assert.equal(m.rejected + m.fallback, 0);
        assert.equal(m.neededBytes, metrics.sized.neededBytes);
        assert.equal(m.stdout.min, m.stdout.max);
        if (row.retained) assert.equal(m.unusedBytes, 0);
        m.blocked = s.transport.sizing.blocked;
        m.pipeBytes = m.listingBytes + m.stdout.max + m.sent + 5 * 41;
        if (diagnostic && arm !== "ends") {
          assert.deepEqual(diagnostic.metrics[arm], {
            requests: s.requests, calls: m.calls, groups: s.transport.groups, exact: m.exact,
            neededBytes: m.neededBytes, unusedBytes: m.unusedBytes, sent: m.sent,
            stdout: m.stdout.max, blocked: m.blocked, listingBytes: m.listingBytes
          });
        }
      }
    }
    const { sized, ends, demand } = row.summaries[0].metrics;
    const againstSized = (m) => ({
      fewerBlocks: m.blocked < sized.blocked, fewerCalls: m.calls < sized.calls,
      callsSaved: sized.calls - m.calls, pipeSaved: sized.pipeBytes - m.pipeBytes,
      unusedSaved: sized.unusedBytes - m.unusedBytes
    });
    row.vsSized = { ends: againstSized(ends), demand: againstSized(demand) };
  }
  return report;
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(positionReport(...inputs), null, 1));
}
