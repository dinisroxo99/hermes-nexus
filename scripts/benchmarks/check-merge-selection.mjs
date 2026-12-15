import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { draftProject, manifest as previous } from "./check-merge-contracts.mjs";
import { collectDrafts } from "./collect-draft-drift.mjs";
import { checkMerge, runContracts } from "./merge-contract-runner.mjs";
import { changePoints, selectChecks } from "./select-merge-checks.mjs";
import { profile } from "./selection-coverage.mjs";
import { outcomes, scoreSelection } from "./selection-score.mjs";

export function selectionCases() {
  const bytes = readFileSync(new URL("./selection-cases.json", import.meta.url));
  const casesSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(casesSha256, "737014c4aa8ea39d338138b9d99d440de3eed4db16f9a72ad1896370e271a9ac");
  const { projects, version } = JSON.parse(bytes);
  const prior = previous().projects;
  for (const [i, project] of projects.entries()) {
    assert.deepEqual([project.project, project.revision], [prior[i].project, prior[i].revision]);
    const old = new Set(Object.values(prior[i].edits).map(([name]) => name));
    assert.ok(Object.values(project.edits).every(([name]) => !old.has(name)));
  }
  return { version, casesSha256, projects };
}

// This callback runs on the final receipts, before either direction of git merge.
export function preselect(catalogue) {
  return (f, drafts, { final, expected }) => {
    const [revision] = expected;
    assert.equal(expected[1], revision);
    const points = changePoints(f, drafts, final.observed, revision);
    const decision = selectChecks(catalogue, revision, points);
    assert.deepEqual(selectChecks(catalogue, revision, [...points].reverse()), decision);
    const withheld = selectChecks({ ...catalogue, suites: {} }, revision, points);
    for (const policy of ["either", "both"]) {
      assert.equal(withheld[policy].state, "unknown");
      assert.deepEqual(withheld[policy].names, []);
    }
    return { points, decision, withheld: withheld.either.state };
  };
}

async function verifySubset(run, suite, choice, full) {
  if (choice.state === "unknown") return;
  const take = (table) => Object.fromEntries(choice.names.map((name) => [name, table[name]]));
  const selected = await run({ entries: suite.entries, expressions: take(suite.expressions) });
  for (const [stage, { tree, results }] of Object.entries(full)) {
    assert.deepEqual(selected[stage], { tree, results: take(results) }, "Subset diverged on " + stage);
  }
}

function afterMerge(project, catalogue) {
  return async (f, row, drafts) => {
    const spec = project.cases.find(({ id }) => id === row.id);
    const suite = project.checks[spec.suite];
    const { decision } = row.ranges;
    if (decision.suite) assert.equal(decision.suite, spec.suite);
    const run = (checks) => runContracts(f, row, drafts, { revision: project.revision, suite: checks });
    const full = await run(suite);
    if (!checkMerge(row.git)) return { full, checked: false };
    assert.equal(full.base.tree, catalogue.tree);
    for (const policy of ["either", "both"]) await verifySubset(run, suite, decision[policy], full);
    return { full, checked: true };
  };
}

function record(row, spec, project) {
  const { points, decision, withheld } = row.ranges;
  const names = Object.keys(project.checks[spec.suite].expressions);
  const { forward, reverse } = row.prediction;
  assert.equal(forward.http, 200);
  if (reverse !== "same") {
    assert.equal(reverse.http, 200);
    assert.equal(reverse.recommendedAction, forward.recommendedAction);
  }
  const choices = { full: { state: "selected", names }, ...decision };
  const entry = {
    id: row.id, kind: row.kind, paths: row.paths, action: forward.recommendedAction,
    points, choices, withheld, git: row.git, ...row.contracts
  };
  return { ...entry, outcomes: outcomes(entry) };
}

async function study(directory, project) {
  const catalogue = await profile(directory, project);
  const observed = await collectDrafts(directory, draftProject(project), preselect(catalogue), afterMerge(project, catalogue));
  const rows = observed.rows.map((row, i) => record(row, project.cases[i], project));
  const profiling = Object.values(catalogue.suites).reduce((n, suite) => n + Object.keys(suite.hits).length, 0);
  return { catalogue, rows, profiling, summary: scoreSelection(rows, profiling) };
}

function verifyProject(result, project) {
  const { catalogue, rows, profiling, summary } = result;
  const suites = Object.keys(project.checks);
  assert.deepEqual(Object.keys(catalogue.suites), suites);
  let cost = 0;
  for (const name of suites) {
    const names = Object.keys(project.checks[name].expressions);
    assert.deepEqual(Object.keys(catalogue.suites[name].hits), names);
    cost += names.length;
  }
  assert.equal(profiling, cost);
  for (const [i, row] of rows.entries()) {
    const spec = project.cases[i];
    assert.equal(row.kind, spec.kind);
    const names = Object.keys(project.checks[spec.suite].expressions);
    const selected = selectChecks(catalogue, project.revision, row.points);
    assert.deepEqual(row.choices, { full: { state: "selected", names }, ...selected });
    assert.deepEqual(row.outcomes, outcomes(row));
    if (row.full) assert.equal(row.full.base.tree, catalogue.tree);
  }
  assert.deepEqual(summary, scoreSelection(rows, profiling));
}

export function selectionReport(results) {
  const { version, projects, casesSha256 } = selectionCases();
  assert.equal(results.length, projects.length);
  const mismatches = [];
  for (const [i, { catalogue, rows }] of results.entries()) {
    const { project, revision, cases } = projects[i];
    assert.deepEqual([catalogue.project, catalogue.revision], [project, revision]);
    assert.deepEqual(rows.map((row) => row.id), cases.map((spec) => spec.id));
    verifyProject(results[i], projects[i]);
    for (const [j, row] of rows.entries()) {
      const expected = cases[j].expected;
      if (row.outcomes.full !== expected) mismatches.push({ project, id: row.id, expected });
    }
  }
  const profiling = results.reduce((sum, result) => sum + result.profiling, 0);
  const summary = scoreSelection(results.flatMap((result) => result.rows), profiling);
  return { version, baselineRevision: "07beb37452822398989008a782456ebb36f17df6", casesSha256, results, summary,
    mismatches, controlsPass: !mismatches.length && summary.withheld.unknown === summary.pairs };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
  const results = [];
  for (const project of selectionCases().projects) results.push(await study(resolve(process.argv[2]), project));
  const report = selectionReport(results);
  console.log(JSON.stringify(report, null, 2));
  if (!report.controlsPass) process.exitCode = 1;
}
