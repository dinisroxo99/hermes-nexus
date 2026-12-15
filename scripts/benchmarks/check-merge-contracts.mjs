import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { collectDrafts } from "./collect-draft-drift.mjs";
import { confusion } from "./conflict-score.mjs";
import { inspectFinalRanges } from "./inspect-final-ranges.mjs";
import { checkMerge, runContracts } from "./merge-contract-runner.mjs";

export function manifest() {
  const bytes = readFileSync(new URL("./merge-contract-cases.json", import.meta.url));
  const casesSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(casesSha256, "e4325ef92f3962011a1778164d9afbe8f8c468965d3836ddf82ab3a8c7581a0d");
  return { casesSha256, ...JSON.parse(bytes) };
}

// Do not supply checks or expected results to the prediction code.
export function draftProject({ project, revision, edits, cases }) {
  const changes = {};
  const pairs = cases.map(({ id, kind, left, right, initialLeft }) => {
    if (!initialLeft) return [id, kind, [left], [right]];
    changes[id] = ["last", kind, [left], [right]];
    return [id, "different", [initialLeft], [right]];
  });
  return { project, revision, edits, pairs, changes, neutralIntents: true };
}

function failures(observation, names) {
  assert.match(observation.tree, /^[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(observation.results), names);
  return names.filter((name) => {
    assert.equal(typeof observation.results[name], "boolean");
    return !observation.results[name];
  });
}

export function classify(git, runs, names) {
  assert.ok(names.length > 0);
  if (!checkMerge(git)) {
    assert.equal(runs, null);
    return "textual";
  }
  assert.equal(runs.forward.tree, git.forward.tree);
  assert.deepEqual(runs.forward, runs.reverse);
  assert.deepEqual(failures(runs.base, names), [], "Original must pass");
  const left = failures(runs.left, names);
  const right = failures(runs.right, names);
  const merged = failures(runs.forward, names);
  if (left.length && right.length) return "both";
  if (left.length) return "left";
  if (right.length) return "right";
  return merged.length ? "interaction" : "compatible";
}

function decision(row, order) {
  const { prediction, final, ranges } = row;
  const p = prediction[order] === "same" ? prediction.forward : prediction[order];
  assert.equal(p.http, 200);
  const { recommendedAction: action, status } = p;
  const { control, hunks } = ranges[order];
  assert.equal(control, final[order].review);
  assert.equal(typeof control, "boolean");
  assert.equal(typeof hunks, "boolean");
  assert.ok(!hunks || control);
  assert.ok(action !== "serialize" || hunks);
  return { status, action, sharedPathAdvisory: Boolean(p.sharedPathAdvisory), control, hunks,
    inclusive: hunks || action === "revalidate" };
}

export function score(rows) {
  const count = (label) => rows.filter((row) => row.outcome === label).length;
  const eligible = rows.filter((row) => ["interaction", "compatible"].includes(row.outcome));
  const interaction = (row) => row.outcome === "interaction";
  const matrix = (predict) => confusion(eligible, predict, interaction);
  return {
    pairs: rows.length, textual: count("textual"), left: count("left"), right: count("right"), both: count("both"),
    eligible: eligible.length, interactions: count("interaction"), compatible: count("compatible"),
    gitOnly: matrix(() => false), control: matrix((row) => row.forward.control),
    hunks: matrix((row) => row.forward.hunks), inclusive: matrix((row) => row.forward.inclusive),
    lost: eligible.filter((row) => interaction(row) && row.forward.control && !row.forward.hunks).length
  };
}

function summarize(row, spec, project) {
  const { git, contracts } = row;
  const forward = decision(row, "forward");
  const reverse = decision(row, "reverse");
  assert.deepEqual(reverse, forward);
  const names = Object.keys(project.checks[spec.suite].expressions);
  const outcome = classify(git, contracts, names);
  return { id: spec.id, kind: spec.kind, suite: spec.suite, paths: row.paths, inspection: row.final.inspection,
    rangeState: row.ranges.state, intervals: row.ranges.files, forward, reverse, git, contracts, outcome };
}

export function report(observations) {
  const { projects, casesSha256, version } = manifest();
  assert.equal(observations.length, projects.length);
  const mismatches = [];
  const results = projects.map((project, i) => {
    const { rows, project: name, revision } = observations[i];
    assert.deepEqual([name, revision], [project.project, project.revision]);
    assert.deepEqual(rows.map((row) => row.id), project.cases.map((spec) => spec.id));
    const trials = rows.map((row, j) => {
      const spec = project.cases[j];
      const result = summarize(row, spec, project);
      if (result.outcome !== spec.expected) mismatches.push({ project: name, id: spec.id, expected: spec.expected });
      return result;
    });
    return { project: name, revision, rows: trials, summary: score(trials) };
  });
  const rows = results.flatMap((result) => result.rows);
  const sameFile = score(rows.filter((row) => ["separate-hunks", "competing"].includes(row.kind)));
  const directImport = score(rows.filter((row) => row.kind === "direct-import"));
  assert.equal(sameFile.pairs + directImport.pairs, rows.length);
  return { version, baselineRevision: "e7bca4f72d781f0adb97229d947672508a24067c", casesSha256, results,
    summary: score(rows), sameFile, directImport,
    mismatches, controlsPass: !mismatches.length };
}

export async function collect(directory, project) {
  const check = (f, row, drafts) => {
    const spec = project.cases.find(({ id }) => id === row.id);
    return runContracts(f, row, drafts, { revision: project.revision, suite: project.checks[spec.suite] });
  };
  return collectDrafts(directory, draftProject(project), inspectFinalRanges, check);
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
  const observations = [];
  for (const project of manifest().projects) observations.push(await collect(resolve(process.argv[2]), project));
  const result = report(observations);
  console.log(JSON.stringify(result, null, 2));
  if (!result.controlsPass) process.exitCode = 1;
}
