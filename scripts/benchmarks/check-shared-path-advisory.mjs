import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual, promisify } from "node:util";
import { collectProject, loadCases } from "./check-task-conflicts.mjs";
import { confusion } from "./conflict-score.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const holdoutControl = "d222f9f36eebffc50967de697177e4e320f696c8afa9667c2799f7c7e21be1dd";
const baselineFile = new URL("../../docs/development/task-conflict-results.json", import.meta.url);

export function loadCohorts() {
  const replay = loadCases();
  const bytes = readFileSync(new URL("./shared-path-holdouts.json", import.meta.url));
  const casesSha256 = sha(bytes);
  assert.equal(casesSha256, "f26750c555f2e359690b14035bd8c485a057d73bf6d0b60d92e9ce8c9b3587d4");
  const { projects } = JSON.parse(bytes);
  assert.deepEqual(projects.map(({ project, revision }) => [project, revision]),
    replay.projects.map(({ project, revision }) => [project, revision]));
  for (const [i, project] of projects.entries()) {
    const seen = new Set(Object.values(replay.projects[i].edits).map(([path]) => path));
    assert.ok(Object.values(project.edits).every(([path]) => !seen.has(path)));
  }
  return { replay, holdout: { casesSha256, projects } };
}

// Strip just the optional field and restore the old compact representation of equal request orders.
function controlRows(results) {
  const copy = structuredClone(results);
  for (const { rows } of copy) {
    for (const { prediction } of rows) {
      delete prediction.forward.sharedPathAdvisory;
      if (prediction.reverse !== "same") {
        delete prediction.reverse.sharedPathAdvisory;
        if (isDeepStrictEqual(prediction.forward, prediction.reverse)) prediction.reverse = "same";
      }
    }
  }
  return copy;
}

export function passesCostRule(before, after, recovered, addedFalse) {
  if (before.precision === null || after.precision === null) return null;
  return recovered > 0 && addedFalse <= recovered && before.precision - after.precision <= 0.05 + Number.EPSILON;
}

export function evaluate(rows, order) {
  const pairs = rows.map(({ prediction, git, shared }) => {
    const p = prediction[order] === "same" ? prediction.forward : prediction[order];
    const advisory = p.sharedPathAdvisory;
    if (advisory) {
      assert.equal(p.status, "not_evaluated");
      assert.equal(p.recommendedAction, "reobserve");
      assert.equal(p.severity, null);
      assert.deepEqual(p.overlaps, []);
      assert.ok(advisory.declaredOnly && advisory.revalidationRequired && advisory.paths.length);
      assert.ok(advisory.paths.every(({ path }) => shared.includes(path)));
    }
    const serialize = p.recommendedAction === "serialize";
    return { serialize, combined: serialize || !!advisory, advisory, unknown: p.http !== 200 || p.severity == null,
      cleanShared: shared.length > 0 && !git[order].conflicts.length, conflict: git[order].conflicts.length > 0 };
  });
  const actual = (pair) => pair.conflict;
  const before = confusion(pairs, (pair) => pair.serialize, actual);
  const after = confusion(pairs, (pair) => pair.combined, actual);
  const added = pairs.filter((pair) => !pair.serialize && pair.combined);
  const recovered = added.filter(actual).length;
  const addedFalse = added.length - recovered;
  const lost = pairs.filter((pair) => pair.serialize && !pair.combined).length;
  const clean = pairs.filter((pair) => pair.cleanShared);
  return {
    pairs: pairs.length, before, after, recovered, addedFalse, lost,
    cleanShared: clean.length, addedOnCleanShared: clean.filter((pair) => pair.advisory).length,
    unobserved: added.filter((pair) => pair.advisory.paths.some((path) => !path.observedOnBoth)).length,
    noSeverity: pairs.filter((pair) => pair.unknown).length,
    noSeverityOrAdvisory: pairs.filter((pair) => pair.unknown && !pair.advisory).length,
    passes: lost === 0 && passesCostRule(before, after, recovered, addedFalse)
  };
}

function summarize(results) {
  const both = (rows) => ({ forward: evaluate(rows, "forward"), reverse: evaluate(rows, "reverse") });
  return { ...both(results.flatMap(({ rows }) => rows)),
    byProject: results.map(({ project, rows }) => ({ project, ...both(rows) })) };
}

export function reportFor(replay, holdout) {
  const cases = loadCohorts();
  const baseline = readFileSync(baselineFile);
  assert.equal(sha(baseline), "40b9e4146f2a2006e04a88fba9d0580b563dfd3cbeb277967491abb749b3d033");
  assert.deepEqual(controlRows(replay), JSON.parse(baseline).results);
  // Independently collected under the same settings on the previous handler.
  assert.equal(sha(JSON.stringify(controlRows(holdout), null, 2) + "\n"), holdoutControl);
  const cohort = (casesSha256, results) => ({ casesSha256, results, summary: summarize(results) });
  return {
    version: 1, controlRevision: "22616ac41405fc79a7d596b49aff89bd8eb579a2",
    replayReportSha256: sha(baseline), holdoutControlSha256: holdoutControl,
    replay: cohort(cases.replay.casesSha256, replay), holdout: cohort(cases.holdout.casesSha256, holdout)
  };
}

async function run(directory, group, { project }) {
  const args = [import.meta.filename, "--collect", directory, group, project];
  const { stdout } = await promisify(execFile)(process.execPath, args, { maxBuffer: 1024 * 1024 });
  return JSON.parse(stdout);
}

if (process.argv[1] === import.meta.filename) {
  const groups = loadCohorts();
  if (process.argv[2] === "--collect") {
    const [directory, group, name] = process.argv.slice(3);
    const project = groups[group].projects.find((item) => item.project === name);
    console.log(JSON.stringify(await collectProject(resolve(directory), project, undefined, true)));
  } else {
    assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
    const collect = (group) => Promise.all(groups[group].projects.map((p) => run(process.argv[2], group, p)));
    const [replay, holdout] = await Promise.all([collect("replay"), collect("holdout")]);
    console.log(JSON.stringify(reportFor(replay, holdout), null, 2));
  }
}
