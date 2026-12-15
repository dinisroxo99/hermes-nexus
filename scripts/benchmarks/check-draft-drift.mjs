import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { draftCases } from "./collect-draft-drift.mjs";
import { validTrial } from "./draft-drift-controls.mjs";
import { confusion } from "./conflict-score.mjs";

const prior = new URL("../../docs/development/edit-range-results.json", import.meta.url);

function assess(row, order) {
  const { paths, initial, review: first } = row.first[order];
  const final = row.final[order].review;
  const prediction = row.prediction[order] === "same" ? row.prediction.forward : row.prediction[order];
  const serialize = prediction.recommendedAction === "serialize";
  const conflict = row.git[order].conflicts.length > 0;
  return { paths, initial, first, final, serialize, conflict };
}

function difference(pairs, key) {
  const added = pairs.filter((pair) => !pair[key] && pair.final);
  const removed = pairs.filter((pair) => pair[key] && !pair.final);
  const recovered = added.filter((pair) => pair.conflict).length;
  const lost = removed.filter((pair) => pair.conflict).length;
  return { recovered, lost, extraClean: added.length - recovered, avoidedClean: removed.length - lost };
}

export function scoreDrift(rows, order) {
  const pairs = rows.map((row) => assess(row, order));
  const score = (key) => confusion(pairs, (pair) => pair[key], (pair) => pair.conflict);
  const confirmed = pairs.filter((pair) => pair.serialize);
  return {
    pairs: rows.length, paths: score("paths"), initial: score("initial"), first: score("first"), final: score("final"),
    vsPaths: difference(pairs, "paths"), vsInitial: difference(pairs, "initial"), vsFirst: difference(pairs, "first"),
    serialization: confirmed.length,
    changedSerialization: confirmed.filter((pair) => !pair.initial || !pair.first || !pair.final).length
  };
}

export function passesDrift(score, group) {
  const { recovered, lost, extraClean } = score.vsInitial;
  if (lost || extraClean > recovered || score.changedSerialization) return false;
  return group === "replay" ? recovered === 2 && score.final.fn === 0
    : recovered > 0 && score.vsFirst.recovered > 0;
}

function cohort(name, cases, results) {
  const { casesSha256, projects } = cases;
  const failedControls = [];
  assert.equal(results.length, projects.length);
  for (const [i, { project, revision, rows }] of results.entries()) {
    const expected = projects[i];
    assert.deepEqual([project, revision], [expected.project, expected.revision]);
    assert.deepEqual(rows.map(({ id }) => id), expected.pairs.map(([id]) => id));
    for (const [j, row] of rows.entries()) {
      if (!validTrial(row, expected, j)) failedControls.push({ project, id: row.id });
    }
  }
  const both = (rows) => ({ forward: scoreDrift(rows, "forward"), reverse: scoreDrift(rows, "reverse") });
  const summary = both(results.flatMap(({ rows }) => rows));
  const byProject = results.map(({ project, rows }) => ({ project, ...both(rows) }));
  const passes = !failedControls.length && passesDrift(summary.forward, name) && passesDrift(summary.reverse, name);
  return { casesSha256, results, summary: { ...summary, byProject, failedControls, passes } };
}

export function driftReport(observations) {
  const bytes = readFileSync(prior);
  const priorSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(priorSha256, "76e3b110e4329ef975fc8af554391224d0fd157002b7c99357cae6c2765c36a5");
  const copy = structuredClone(observations.replay);
  for (const { rows } of copy) {
    for (const row of rows) {
      delete row.first;
      delete row.final;
    }
  }
  assert.deepEqual(copy, JSON.parse(bytes).groups.fresh.results);
  const groups = {};
  for (const [name, cases] of Object.entries(draftCases())) groups[name] = cohort(name, cases, observations[name]);
  return {
    version: 1, baselineRevision: "2e20bef904a3db6e5b86b5450fc21fe31055c941", priorSha256, groups,
    passes: Object.values(groups).every((group) => group.summary.passes)
  };
}

async function collect(directory, name, project) {
  const script = fileURLToPath(new URL("./collect-draft-drift.mjs", import.meta.url));
  const args = [script, directory, name, project.project];
  const { stdout } = await promisify(execFile)(process.execPath, args, { maxBuffer: 1024 * 1024 });
  return JSON.parse(stdout);
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
  const jobs = Object.entries(draftCases()).map(async ([name, cases]) => {
    const results = await Promise.all(cases.projects.map((p) => collect(process.argv[2], name, p)));
    return [name, results];
  });
  const report = driftReport(Object.fromEntries(await Promise.all(jobs)));
  console.log(JSON.stringify(report, null, 2));
}
