import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { finalCases } from "./collect-final-ranges.mjs";
import { confusion } from "./conflict-score.mjs";
import { validFinalTrial } from "./final-range-controls.mjs";

const prior = new URL("../../docs/development/draft-drift-results.json", import.meta.url);

export function scoreFinalRanges(rows, order) {
  const pairs = rows.map((row) => {
    const p = row.prediction[order] === "same" ? row.prediction.forward : row.prediction[order];
    return { ...row.ranges[order], conflict: row.git[order].conflicts.length > 0,
      control: row.final[order].review, serialize: p.recommendedAction === "serialize" };
  });
  const score = (name) => confusion(pairs, (pair) => pair[name], (pair) => pair.conflict);
  const compare = (name) => ({
    ...score(name),
    lost: pairs.filter((pair) => pair.control && !pair[name] && pair.conflict).length,
    added: pairs.filter((pair) => !pair.control && pair[name]).length,
    avoided: pairs.filter((pair) => pair.control && !pair[name] && !pair.conflict).length,
    changedSerialization: pairs.filter((pair) => pair.serialize && !pair[name]).length
  });
  return { pairs: pairs.length, control: score("control"), envelope: compare("envelope"), hunks: compare("hunks"),
    serialized: pairs.filter((pair) => pair.serialize).length,
    checked: rows.filter((row) => row.ranges.state === "verified").length };
}

export function passesFinalRanges(score, group) {
  const safe = (rule) => !rule.lost && !rule.added && !rule.changedSerialization;
  if (!safe(score.envelope) || !safe(score.hunks)) return false;
  if (group !== "replay" && (!score.hunks.avoided || !score.envelope.avoided)) return false;
  return group !== "fresh" || score.hunks.fp < score.envelope.fp;
}

function summarize(name, cases, results) {
  const { projects, casesSha256 } = cases;
  const failedControls = [];
  assert.equal(results.length, projects.length);
  for (const [i, { project, revision, rows }] of results.entries()) {
    const expected = projects[i];
    assert.deepEqual([project, revision], [expected.project, expected.revision]);
    assert.deepEqual(rows.map(({ id }) => id), expected.pairs.map(([id]) => id));
    for (const [j, row] of rows.entries()) {
      if (!validFinalTrial(row, expected, j)) failedControls.push({ project, id: row.id });
    }
  }
  const both = (rows) => ({ forward: scoreFinalRanges(rows, "forward"), reverse: scoreFinalRanges(rows, "reverse") });
  const summary = both(results.flatMap(({ rows }) => rows));
  const byProject = results.map(({ project, rows }) => ({ project, ...both(rows) }));
  const passes = !failedControls.length && passesFinalRanges(summary.forward, name)
    && passesFinalRanges(summary.reverse, name);
  return { casesSha256, results, summary: { ...summary, byProject, failedControls, passes } };
}

export function finalRangeReport(observations) {
  const bytes = readFileSync(prior);
  const priorSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(priorSha256, "4b9be4ca0ebcb41fd891962d261f0d72ce2e2bfa1c16f32757af118ff928546c");
  const old = JSON.parse(bytes);
  const groups = {};
  for (const [name, cases] of Object.entries(finalCases())) {
    const results = observations[name];
    if (name !== "fresh") {
      const copy = structuredClone(results);
      for (const { rows } of copy) for (const row of rows) delete row.ranges;
      assert.deepEqual(copy, old.groups[name].results);
    }
    groups[name] = summarize(name, cases, results);
  }
  return {
    version: 1, baselineRevision: "20f593d4bbef9599ae9fa2b8d9fd47edcc6b5edf", priorSha256, groups,
    passes: Object.values(groups).every((group) => group.summary.passes)
  };
}

async function collect(directory, name, group) {
  const script = fileURLToPath(new URL("./collect-final-ranges.mjs", import.meta.url));
  const results = [];
  for (const project of group.projects) {
    const args = [script, directory, name, project.project];
    const { stdout } = await promisify(execFile)(process.execPath, args, { maxBuffer: 1024 * 1024 });
    results.push(JSON.parse(stdout));
  }
  return [name, results];
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
  const jobs = Object.entries(finalCases()).map(([name, cases]) => collect(process.argv[2], name, cases));
  const report = finalRangeReport(Object.fromEntries(await Promise.all(jobs)));
  console.log(JSON.stringify(report, null, 2));
}
