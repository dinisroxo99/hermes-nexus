import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { classify, collect, manifest, report, score } from "./check-merge-contracts.mjs";

export function calibrationChecks() {
  const checks = {};
  for (let n = 0; n < 81; n++) {
    const values = [27, 9, 3, 1].map((scale) => Math.floor(n / scale) % 3 - 1);
    const expected = values.findIndex((value) => values.every((other) => value <= other));
    checks["[" + values.join(",") + "]"] = "caller([" + values.join(",") + "]) === " + expected;
  }
  return checks;
}

function extraResults(row, names) {
  const failures = {};
  for (const stage of ["base", "left", "right", "forward", "reverse"]) {
    const { results } = row.contracts[stage];
    failures[stage] = names.filter((name) => {
      assert.equal(typeof results[name], "boolean");
      const passed = results[name];
      delete results[name];
      return !passed;
    });
  }
  return { id: row.id, failures };
}

export function calibratedSummary(primary, extra) {
  const { projects } = manifest();
  const names = Object.keys(calibrationChecks());
  const rows = [];
  const mismatches = [];
  assert.deepEqual(extra.map((item) => item.id), ["scan-pair", "scan-control"]);
  for (const [i, project] of projects.entries()) {
    assert.equal(primary.results[i].project, project.project);
    for (const [j, spec] of project.cases.entries()) {
      const row = primary.results[i].rows[j];
      assert.equal(row.id, spec.id);
      const runs = structuredClone(row.contracts);
      const checks = Object.keys(project.checks[spec.suite].expressions);
      if (spec.suite === "scan") {
        const { failures } = extra.find((item) => item.id === row.id);
        for (const [stage, run] of Object.entries(runs)) {
          const failed = failures[stage];
          assert.deepEqual(failed, names.filter((name) => failed.includes(name)));
          for (const name of names) run.results[name] = !failed.includes(name);
        }
        checks.push(...names);
      }
      const outcome = classify(row.git, runs, checks);
      if (outcome !== spec.expected) mismatches.push({ project: project.project, id: spec.id, outcome });
      rows.push({ ...row, outcome });
    }
  }
  return { summary: score(rows), mismatches, controlsPass: !mismatches.length };
}

async function verify(directory) {
  const { projects } = manifest();
  const checks = calibrationChecks();
  const names = Object.keys(checks);
  const observations = [];
  const extra = [];
  for (const project of projects) {
    if (project.checks.scan) Object.assign(project.checks.scan.expressions, checks);
    const observed = await collect(directory, project);
    for (const [i, row] of observed.rows.entries()) {
      if (project.cases[i].suite === "scan") extra.push(extraResults(row, names));
    }
    observations.push(observed);
  }
  const primary = report(observations);
  const bytes = readFileSync(new URL("../../docs/development/merge-contract-results.json", import.meta.url));
  const primarySha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(primarySha256, "d4521302f24f1edb836a9d69d4f63ad8651cd317ba4c346a80f5b4b80e43b513");
  assert.equal(JSON.stringify(primary, null, 2) + "\n", bytes.toString("utf8"), "Primary replay changed");
  return { version: 1, primarySha256, inputs: names.length, extra, ...calibratedSummary(primary, extra) };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
  const result = await verify(resolve(process.argv[2]));
  console.log(JSON.stringify(result, null, 2));
  if (!result.controlsPass) process.exitCode = 1;
}
