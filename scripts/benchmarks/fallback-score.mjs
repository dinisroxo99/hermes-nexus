import assert from "node:assert/strict";
import { classify } from "./check-merge-contracts.mjs";
import { affectedSuites, chooseSuite, coverageRecord } from "./coverage-fallback.mjs";

export const scenarios = ["intact", "stale", "partial", "emptied"];
export const policies = ["plain", "verified"];

function scenario(original, condition, { damage, omit, other }) {
  const record = structuredClone(original);
  if (condition === "stale") record.revision = other;
  if (damage && condition === "partial") delete record.hits[omit];
  if (damage && condition === "emptied") {
    for (const path of Object.keys(record.hits[omit])) record.hits[omit][path] = [];
  }
  return record;
}

export function planChecks(index, catalogue, sides, { omit, other }) {
  const names = affectedSuites(index, sides);
  assert.ok(names.length, "Unmapped task paths");
  const plan = {};
  for (const name of names) {
    const contract = index[name];
    const original = coverageRecord(catalogue, name);
    assert.ok(Object.hasOwn(original.hits, omit[name]));
    const withheld = chooseSuite(null, original, sides, true);
    assert.deepEqual(withheld, { state: "unknown", names: [] });
    const suite = { full: contract.names, withheld: withheld.state };
    for (const condition of scenarios) {
      const current = scenario(original, condition, { damage: name === names.at(-1), omit: omit[name], other });
      const plain = chooseSuite(contract, current, sides, false);
      const verified = chooseSuite(contract, current, sides, true);
      suite[condition] = { plain, verified };
    }
    plan[name] = suite;
  }
  return plan;
}

export function subsets(suite) {
  const distinct = new Map();
  for (const condition of scenarios) {
    for (const policy of policies) {
      const { names } = suite[condition][policy];
      assert.ok(names.length && names.every((name) => suite.full.includes(name)));
      if (names.length !== suite.full.length) distinct.set(JSON.stringify(names), names);
    }
  }
  return [...distinct.values()];
}

function classifySubset(git, runs, names) {
  const subset = {};
  for (const [key, { tree, results }] of Object.entries(runs)) {
    subset[key] = { tree, results: Object.fromEntries(names.map((name) => [name, results[name]])) };
  }
  return classify(git, subset, names);
}

function combine(labels) {
  const sides = (side) => labels.includes(side) || labels.includes("both");
  if (sides("left") && sides("right")) return "both";
  return ["left", "right", "interaction", "compatible"].find((label) => labels.includes(label));
}

export function evaluatePolicy(row, condition, policy) {
  const labels = [];
  let checks = 0, fallbacks = 0;
  for (const [name, suite] of Object.entries(row.plan)) {
    const choice = policy ? suite[condition][policy] : { names: suite.full };
    const { runs, executed } = row.contracts[name];
    assert.deepEqual(executed, subsets(suite));
    labels.push(classifySubset(row.git, runs, choice.names));
    checks += choice.names.length;
    if (choice.state === "fallback") fallbacks++;
  }
  return { outcome: combine(labels), checks, fallbacks };
}

const isolated = (label) => ["left", "right", "both"].includes(label);

function score(rows, condition, policy) {
  let checks = 0, fallbacks = 0, interactions = 0, missed = 0, falseInteractions = 0, lostIsolated = 0;
  for (const row of rows) {
    const actual = evaluatePolicy(row, condition, policy);
    checks += actual.checks;
    fallbacks += actual.fallbacks;
    if (row.reference === "interaction") {
      if (actual.outcome === "interaction") interactions++;
      else missed++;
    } else if (actual.outcome === "interaction") falseInteractions++;
    if (isolated(row.reference) && row.reference !== actual.outcome) lostIsolated++;
  }
  return { checks, executions: checks * 5, fallbacks, interactions, missed, falseInteractions, lostIsolated };
}

export function summarizeFallback(rows, profiling) {
  const clean = rows.filter((row) => row.reference !== "textual");
  const count = (label) => clean.filter((row) => row.reference === label).length;
  const full = score(clean);
  const summary = { pairs: rows.length, textual: rows.length - clean.length, clean: clean.length,
    compatible: count("compatible"), left: count("left"), right: count("right"), both: count("both"), profiling, full };
  for (const condition of scenarios) {
    summary[condition] = Object.fromEntries(policies.map((policy) => [policy, score(clean, condition, policy)]));
  }
  return summary;
}
