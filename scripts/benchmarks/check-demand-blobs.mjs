import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareGraphs } from "./check-shrinking-graphs.mjs";
import { corpusSha256, orders, pairedCases } from "./measure-demand-blobs.mjs";

const widths = { single: 1, sized: 24, fence: 24, demand: 24 };
const comparisons = ["single", "sized", "fence"].map((arm) => [arm, arm, "demand"]);

export function demandReport(forward, reverse) {
  const cases = pairedCases();
  const report = compareGraphs(forward, reverse, {
    cases, referenceSha256: corpusSha256, orders, widths, comparisons, includeListings: true
  });
  for (const [i, row] of report.results.entries()) {
    const { item } = cases[i];
    row.retained = Boolean(item.retain);
    row.primary = !row.retained && item.kib === 132;
    for (const { metrics } of row.summaries) {
      for (const m of Object.values(metrics)) {
        assert.equal(m.rejected, 0);
        assert.equal(m.stdout.min, m.stdout.max);
        assert.equal(m.neededBytes, metrics.single.neededBytes);
        if (row.retained) assert.equal(m.unusedBytes, 0);
        // Three rev-parse and two write-tree replies, each a SHA-1 and LF.
        m.pipeBytes = m.listingBytes + m.stdout.max + m.sent + 5 * 41;
      }
    }
    const [first, second] = row.summaries;
    for (const key of Object.keys(widths)) {
      for (const field of ["calls", "pipeBytes", "unusedBytes"]) {
        assert.equal(first.metrics[key][field], second.metrics[key][field]);
      }
    }
    const { sized, demand } = first.metrics;
    row.vsSized = {
      unusedSaved: sized.unusedBytes - demand.unusedBytes,
      pipeSaved: sized.pipeBytes - demand.pipeBytes,
      extraCalls: demand.calls - sized.calls
    };
  }
  return report;
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(demandReport(...inputs), null, 1));
}
