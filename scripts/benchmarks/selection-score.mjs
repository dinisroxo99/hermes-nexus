import assert from "node:assert/strict";
import { classify } from "./check-merge-contracts.mjs";

const policies = ["full", "either", "both"];
const isolated = (label) => ["left", "right", "both"].includes(label);

function grade(observation, trial) {
  const { names, state } = trial;
  if (state === "unknown") {
    assert.deepEqual(names, []);
    return "unknown";
  }
  assert.equal(state, "selected");
  assert.equal(new Set(names).size, names.length);
  const runs = {};
  for (const [stage, { tree, results }] of Object.entries(observation.full)) {
    runs[stage] = { tree, results: Object.fromEntries(names.map((name) => [name, results[name]])) };
  }
  return classify(observation.git, runs, names);
}

export function outcomes(observation) {
  const { full, git, choices } = observation;
  const reference = classify(git, full, choices.full.names);
  if (reference === "textual") return { full: reference };
  assert.equal(observation.checked, true);
  return { full: reference, either: grade(observation, choices.either), both: grade(observation, choices.both) };
}

function totals(clean, policy, profiling) {
  const count = (where) => clean.filter((r) => where(r.outcomes.full, r.outcomes[policy])).length;
  const checks = clean.reduce((n, r) => n + r.choices[policy].names.length, 0);
  const executions = checks * 5;
  return {
    checks, executions, profiling, total: profiling + executions,
    interactions: count((ref, got) => ref === "interaction" && got === ref),
    missed: count((ref, got) => ref === "interaction" && got !== ref),
    falseInteractions: count((ref, got) => ref !== "interaction" && got === "interaction"),
    compatibleFlagged: count((ref, got) => ref === "compatible" && got === "interaction"),
    isolated: count((ref, got) => isolated(ref) && got === ref),
    lostIsolated: count((ref, got) => isolated(ref) && got !== ref),
    unknown: count((_, got) => got === "unknown")
  };
}

export function scoreSelection(rows, profiling) {
  const clean = rows.filter((r) => r.outcomes.full !== "textual");
  const compatible = clean.filter((row) => row.outcomes.full === "compatible").length;
  const metrics = {
    pairs: rows.length, textual: rows.length - clean.length, clean: clean.length,
    compatible, structural: { reviews: clean.length, compatibleFlagged: compatible },
    withheld: { unknown: rows.filter((r) => r.withheld === "unknown").length }
  };
  for (const policy of policies) {
    const m = totals(clean, policy, policy === "full" ? 0 : profiling);
    metrics[policy] = m;
    if (policy !== "full") {
      m.meetsCriteria = m.checks < metrics.full.checks && !m.missed && !m.falseInteractions && !m.unknown
        && !m.lostIsolated && metrics.withheld.unknown === rows.length;
    }
  }
  return metrics;
}
