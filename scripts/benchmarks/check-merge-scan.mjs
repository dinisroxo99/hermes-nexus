// Follow-up only. Do not combine these observations with the frozen primary counts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { classify, collect, manifest } from "./check-merge-contracts.mjs";

export function scanChecks() {
  const expressions = {};
  for (let n = 0; n < 125; n++) {
    const values = [Math.floor(n / 25), Math.floor(n / 5) % 5, n % 5];
    const expected = values.indexOf(Math.min(...values));
    expressions["input-" + values.join("")] = "caller([" + values.join(",") + "]) === " + expected;
  }
  return expressions;
}

export function scanResult(row, reference) {
  assert.equal(row.id, reference.id);
  assert.deepEqual(row.git, reference.git);
  const names = Object.keys(scanChecks());
  const outcome = classify(row.git, row.contracts, names);
  const failures = {};
  for (const stage of ["base", "left", "right", "forward", "reverse"]) {
    const { tree, results } = row.contracts[stage];
    assert.equal(tree, reference.contracts[stage].tree);
    failures[stage] = names.filter((name) => !results[name]).map((name) => name.slice(6));
  }
  return { id: row.id, git: row.git, outcome, failures };
}

async function sweep(directory) {
  const { projects: [project], casesSha256 } = manifest();
  const url = new URL("../../docs/development/merge-contract-results.json", import.meta.url);
  const primary = JSON.parse(readFileSync(url));
  assert.equal(primary.casesSha256, casesSha256);
  const cases = project.cases.filter(({ suite }) => suite === "scan");
  const checks = { scan: { ...project.checks.scan, expressions: scanChecks() } };
  const observations = await collect(directory, { ...project, cases, checks });
  const control = primary.results.find((item) => item.project === project.project);
  assert.equal(control.revision, project.revision);
  const rows = observations.rows.map((row) => scanResult(row, control.rows.find((item) => item.id === row.id)));
  return { version: 1, casesSha256, project: project.project, revision: project.revision,
    inputs: Object.keys(checks.scan.expressions).length, rows };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
  console.log(JSON.stringify(await sweep(resolve(process.argv[2])), null, 2));
}
