import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mixedVisits } from "./probe-task-fallback.mjs";

if (process.argv[1] === import.meta.filename) {
  const prior = JSON.parse(readFileSync(new URL("../../docs/development/task-fallback-controls.json", import.meta.url)));
  const results = await mixedVisits(process.argv[2], ["individual", "wide", "task", "collect"]);
  const baseline = structuredClone(results);
  for (const row of baseline) delete row.observations.collect;
  assert.deepEqual(baseline, prior);
  console.log(JSON.stringify(results, null, 1));
}
