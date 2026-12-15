import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { confirmationCases, referenceSha256 } from "./bounded-confirmation-cases.mjs";
import { summarizeSwitch } from "./check-overflow-switch.mjs";
import { orders } from "./measure-bounded-confirmation.mjs";
import { schedule } from "./tree-policy-cases.mjs";

const study = { orders, comparators: ["individual", "two", "switch"],
  candidate: "wide", budgets: { switch: 65537, wide: 73728 } };

export function compareProbes(forward, reverse, study) {
  assert.ok(!forward.failure && !reverse.failure, "Rejected measurement");
  assert.deepEqual([forward.order, reverse.order], ["forward", "reverse"]);
  assert.deepEqual(forward.environment, reverse.environment);
  for (const name of ["git", "node", "v8", "platform", "arch"]) {
    assert.ok(typeof forward.environment[name] === "string" && forward.environment[name].length > 0);
  }
  const cases = confirmationCases();
  for (const session of [forward, reverse]) assert.equal(session.results.length, cases.length);
  const results = cases.map((item, i) => {
    const sessions = [forward.results[i], reverse.results.at(-i - 1)];
    const summaries = sessions.map((s) => summarizeSwitch(item, s, item.reference, study));
    const repeatable = {};
    for (const arm of study.comparators) repeatable[arm] = summaries.every((s) => s.results[arm].passes);
    return { id: item.id, shape: item.expectedShape, summaries, repeatable };
  });
  const sessionSha256 = [forward, reverse].map((s) =>
    createHash("sha256").update(JSON.stringify(s)).digest("hex"));
  return { version: 1, unit: "ns", referenceSha256, sessionSha256,
    environment: forward.environment, pathBytes: schedule.policies.two.byteLimit, budgets: study.budgets,
    results, controlsPass: true };
}

export function confirmationReport(forward, reverse) {
  return compareProbes(forward, reverse, study);
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(confirmationReport(...inputs), null, 1));
}
