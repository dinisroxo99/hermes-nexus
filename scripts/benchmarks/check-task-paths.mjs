import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareProbes } from "./check-bounded-confirmation.mjs";
import { checkReads } from "./check-path-reuse.mjs";
import { orders } from "./measure-task-paths.mjs";

export function checkCollected(samples, expected) {
  const calls = samples.map((s, i) => {
    const { graph, task, base } = expected[i];
    const names = graph.paths;
    const bytes = names.reduce((n, name) => n + Buffer.byteLength(name) + 1, 0);
    const laterExact = task.added ? (graph.project === "ramda" ? 6 : 3) : 0;
    const { ns } = s.collection;
    assert.ok(names.length > 0 && names.length <= 96 && bytes <= 2048);
    assert.ok(Number.isSafeInteger(ns) && ns > 0);
    assert.deepEqual(s.collection, { names, bytes, ns, rejected: false,
      literalCalls: 4, baseReads: names.length, laterExact });
    const { ns: io, ...listing } = s.listings;
    assert.deepEqual(listing, { calls: 5, invalid: 1, entries: 4 * names.length,
      bytes: 4 * (bytes + 53 * names.length), served: 4 * names.length, missing: laterExact });
    assert.deepEqual(s.overflow, { entries: 0, bytes: 0, skipped: 0 });
    for (const key of ["hit", "size", "discovery", "discoveryCalls", "fallback", "storage"]) {
      assert.equal(s[key], undefined);
    }
    // The timer already includes collection. Git work must fit after
    // accounting for it, without charging the base probe twice.
    return checkReads({ ...s, total: s.total - ns }, "recursive", base,
      5 * names.length + laterExact, names.length + laterExact);
  });
  return { totalCalls: calls.reduce((a, b) => a + b, 0) };
}

const study = { orders, comparators: ["individual", "two", "task"],
  candidate: "collect", budgets: { task: 73728, collect: 73728 }, checkCollected };

export function pathCollectionReport(forward, reverse) {
  return { ...compareProbes(forward, reverse, study), nameLimit: 96, payloadLimit: 2048 };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4);
  const inputs = process.argv.slice(2).map((name) => JSON.parse(readFileSync(name, "utf8")));
  console.log(JSON.stringify(pathCollectionReport(...inputs), null, 1));
}
