import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareProbes } from "./check-bounded-confirmation.mjs";
import { orders } from "./measure-task-fallback.mjs";

const study = { orders, comparators: ["individual", "two", "wide"],
  candidate: "task", budgets: { wide: 73728, task: 73728 } };

export function taskReport(forward, reverse) {
  return compareProbes(forward, reverse, study);
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(taskReport(...inputs), null, 1));
}
