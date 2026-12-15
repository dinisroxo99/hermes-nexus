import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { selectionCases } from "./check-merge-selection.mjs";
import { collectDrafts } from "./collect-draft-drift.mjs";
import { changeSets, contractIndex } from "./coverage-fallback.mjs";
import { evaluatePolicy, planChecks, scenarios, subsets, summarizeFallback } from "./fallback-score.mjs";
import { checkMerge, runContracts } from "./merge-contract-runner.mjs";
import { profile } from "./selection-coverage.mjs";

function pinned(path, expected) {
  const bytes = readFileSync(new URL(path, import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), expected);
  return JSON.parse(bytes);
}

const priorSha256 = "241e06104e0b16ed40b1b58f2793c16ac03a68dcd72b60e0a77bd12642e7aa70";
const casesSha256 = "0876370fb174df0323f372a5e94a34aaebef3ed3df1434257c1c98a1a30aff4a";

export function fallbackCases() {
  const cases = pinned("./fallback-cases.json", casesSha256);
  const old = pinned("../../docs/development/selection-results.json", priorSha256);
  const previous = selectionCases();
  assert.equal(previous.casesSha256, old.casesSha256);
  return cases.projects.map((item, i) => {
    const { project, revision } = previous.projects[i];
    const trusted = old.results[i].catalogue;
    assert.deepEqual([trusted.project, trusted.revision, item.project], [project, revision, project]);
    const checks = Object.fromEntries([item.primary, item.second].map((name) => [name, previous.projects[i].checks[name]]));
    const pairs = item.pairs.map(({ id, kind, left, right }) => [id, kind, left, right]);
    const drafts = { project, revision, edits: item.edits, pairs, neutralIntents: true };
    return { drafts, checks, trusted, index: contractIndex(checks, trusted), omit: item.omit, cases: item.pairs };
  });
}

function probeFor({ index, omit }, catalogue) {
  return (f, drafts, { final, expected }) => {
    assert.deepEqual(expected, [catalogue.revision, catalogue.revision]);
    const sides = changeSets(f, drafts, final.observed, catalogue.revision);
    const controls = { omit, other: drafts.left };
    const plan = planChecks(index, catalogue, sides, controls);
    assert.deepEqual(planChecks(index, catalogue, [...sides].reverse(), controls), plan);
    return { sides, plan };
  };
}

async function compare(run, suite, names, full) {
  const take = (table) => Object.fromEntries(names.map((name) => [name, table[name]]));
  const results = await run({ entries: suite.entries, expressions: take(suite.expressions) });
  for (const [stage, { tree, results: values }] of Object.entries(full)) {
    assert.deepEqual(results[stage], { tree, results: take(values) });
  }
}

function inspect({ checks, trusted }) {
  return async (f, row, drafts) => {
    if (!checkMerge(row.git)) return null;
    const run = (suite) => runContracts(f, row, drafts, { revision: trusted.revision, suite, paths: row.paths });
    const results = {};
    for (const [name, suite] of Object.entries(row.ranges.plan)) {
      const runs = await run(checks[name]);
      assert.equal(runs.base.tree, trusted.tree);
      const executed = subsets(suite);
      for (const names of executed) await compare(run, checks[name], names, runs);
      results[name] = { runs, executed };
    }
    return results;
  };
}

function compact({ id, prediction, paths, git, contracts, ranges }) {
  const { forward, reverse } = prediction;
  assert.equal(forward.http, 200);
  if (reverse !== "same") assert.deepEqual([reverse.http, reverse.recommendedAction], [200, forward.recommendedAction]);
  const row = { id, action: forward.recommendedAction, paths, git, contracts, ...ranges };
  row.reference = checkMerge(git) ? evaluatePolicy(row).outcome : "textual";
  return row;
}

async function measure(directory, fixture) {
  const { drafts, checks, trusted } = fixture;
  const catalogue = await profile(directory, { ...drafts, checks });
  assert.equal(catalogue.tree, trusted.tree);
  for (const name of Object.keys(checks)) assert.deepEqual(catalogue.suites[name], trusted.suites[name]);
  const observed = await collectDrafts(directory, drafts, probeFor(fixture, catalogue), inspect(fixture));
  return { project: observed.project, revision: observed.revision, rows: observed.rows.map(compact) };
}

function verifyRuns(row, trusted) {
  const stages = ["base", "left", "right", "forward", "reverse"];
  const first = Object.values(row.contracts)[0].runs;
  assert.equal(first.base.tree, trusted.tree);
  for (const [name, suite] of Object.entries(row.plan)) {
    const { runs } = row.contracts[name];
    assert.deepEqual(Object.keys(runs), stages);
    for (const stage of stages) {
      assert.equal(runs[stage].tree, first[stage].tree, "Suites must use the same trees");
      assert.deepEqual(Object.keys(runs[stage].results), suite.full);
    }
  }
}

function verifyRow(row, fixture, spec) {
  const { trusted, index, omit, drafts } = fixture;
  const paths = [spec.left, spec.right].map((ids) => ids.map((id) => drafts.edits[id][0]).sort());
  assert.deepEqual([row.id, row.paths], [spec.id, paths]);
  assert.deepEqual(row.sides.map((side) => side.map((file) => file.path)), paths);
  assert.deepEqual(row.plan, planChecks(index, trusted, row.sides, { omit, other: row.git.left }));
  if (!checkMerge(row.git)) {
    assert.equal(row.contracts, null);
    assert.equal(row.reference, "textual");
    return;
  }
  assert.deepEqual(Object.keys(row.contracts), Object.keys(row.plan));
  verifyRuns(row, trusted);
  assert.equal(evaluatePolicy(row).outcome, row.reference);
  for (const [name, suite] of Object.entries(row.plan)) {
    assert.equal(suite.withheld, "unknown");
    assert.equal(suite.stale.verified.reason, "revision");
    for (const condition of ["partial", "emptied"]) {
      const expected = name === Object.keys(row.plan).at(-1) ? "integrity" : suite.intact.verified.reason;
      assert.equal(suite[condition].verified.reason, expected);
    }
  }
}

export function fallbackReport(results) {
  const fixtures = fallbackCases();
  const mismatches = [];
  let profiling = 0;
  assert.equal(results.length, fixtures.length);
  for (const [i, fixture] of fixtures.entries()) {
    const { project, revision, rows } = results[i];
    assert.deepEqual([project, revision], [fixture.trusted.project, fixture.trusted.revision]);
    assert.equal(rows.length, fixture.cases.length);
    profiling += Object.values(fixture.index).reduce((sum, c) => sum + c.names.length, 0);
    for (const [j, row] of rows.entries()) {
      const spec = fixture.cases[j];
      verifyRow(row, fixture, spec);
      if (row.reference !== spec.expected) mismatches.push({ project, id: row.id, expected: spec.expected });
    }
  }
  const rows = results.flatMap((result) => result.rows);
  const summary = summarizeFallback(rows, profiling);
  const preserved = scenarios.every((s) => rows.every((r) =>
    r.reference === "textual" || evaluatePolicy(r, s, "verified").outcome === r.reference));
  const passes = !mismatches.length && preserved && summary.intact.verified.checks < summary.full.checks;
  return { version: 1, baselineRevision: "191167b79f8e05ff7a9b9fd2418059a8a494208d", priorSha256, casesSha256,
    results, summary, mismatches, passes };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
  const results = [];
  for (const fixture of fallbackCases()) results.push(await measure(resolve(process.argv[2]), fixture));
  const report = fallbackReport(results);
  console.log(JSON.stringify(report, null, 2));
  if (!report.passes) process.exitCode = 1;
}
