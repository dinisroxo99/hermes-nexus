import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual, promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { rangeCases } from "./collect-edit-ranges.mjs";
import { lowerAdvisory } from "./edit-range-comparison.mjs";
import { confusion } from "./conflict-score.mjs";

const controlFile = new URL("../../docs/development/shared-path-results.json", import.meta.url);

function assess({ prediction, git, proposal }, order) {
  const result = prediction[order] === "same" ? prediction.forward : prediction[order];
  const serialize = result.recommendedAction === "serialize";
  const advisory = !!result.sharedPathAdvisory;
  const before = serialize || advisory;
  const lower = lowerAdvisory(result, proposal);
  return {
    conflict: git[order].conflicts.length > 0, error: result.http !== 200, before, serialize,
    after: before && !lower, fallback: proposal.status === "fallback", lower,
    reasons: lower ? proposal.files.map(({ relation }) => relation) : []
  };
}

export function scoreRanges(rows, order) {
  const pairs = rows.map((row) => assess(row, order));
  const actual = (pair) => pair.conflict;
  const before = confusion(pairs, (pair) => pair.before, actual);
  const after = confusion(pairs, (pair) => pair.after, actual);
  const count = (fn) => pairs.filter(fn).length;
  const reasons = (type) => count((p) => p.lower && p.reasons.every((reason) => reason === type));
  const identical = reasons("identical");
  const separated = reasons("separated");
  const lower = count((p) => p.lower);
  const lost = count((p) => p.conflict && p.before && !p.after);
  const gained = count((p) => !p.before && p.after);
  const changedSerialization = count((p) => p.serialize && !p.after);
  const errors = count((p) => p.error);
  return {
    pairs: pairs.length, before, after, lower, identical, separated, mixed: lower - identical - separated,
    fallback: count((p) => p.fallback), serialization: count((p) => p.serialize), changedSerialization,
    missedByBoth: count((p) => p.conflict && !p.before && !p.after), errors, lost, gained,
    passes: !lost && !gained && !changedSerialization && !errors && after.fp < before.fp
  };
}

const expectedFallback = new Map([
  ["absent", "absent"], ["stale", "stale"], ["missing_file", "incomplete"],
  ["undeclared", "no_shared_path"], ["distinct_parent", "different_base"]
]);

// Check experimental controls after prediction. A correct aggregate score cannot
// compensate for treating incomplete evidence as an eligible proposal.
function validControl(row, project, index) {
  const [id, , a, b] = project.pairs[index];
  const condition = project.conditions?.[id];
  const paths = (keys) => keys.map((key) => project.edits[key][0]).sort();
  const declared = [paths(condition === "undeclared" ? a.slice(1) : a), paths(b)];
  const shared = declared[0].filter((path) => declared[1].includes(path));
  if (row.condition !== condition || !isDeepStrictEqual(row.paths, declared)
      || !isDeepStrictEqual(row.shared, shared)) return false;
  if (condition === "undeclared" && !isDeepStrictEqual(row.actualPaths, [paths(a), paths(b)])) return false;
  if (condition === "distinct_parent" && (!/^[0-9a-f]{40}$/.test(row.rightParent)
      || row.rightParent === project.revision)) return false;
  if (condition) {
    return expectedFallback.has(condition) && isDeepStrictEqual(row.proposal, {
      status: "fallback", reason: expectedFallback.get(condition), files: []
    });
  }
  if (!shared.length) return row.proposal.reason === "no_shared_path" && row.proposal.status === "fallback";
  if (row.proposal.status === "fallback" || !isDeepStrictEqual(row.proposal.files.map((file) => file.path), shared)) {
    return false;
  }
  return id !== "contiguous" || (row.proposal.status === "retain" && row.proposal.files[0].relation === "adjacent");
}

function groupReport(cases, results) {
  const { casesSha256, projects } = cases;
  assert.equal(results.length, projects.length);
  const failedControls = [];
  for (const [i, { project, revision, rows }] of results.entries()) {
    const expected = projects[i];
    assert.deepEqual([project, revision], [expected.project, expected.revision]);
    assert.deepEqual(rows.map(({ id }) => id), expected.pairs.map(([id]) => id));
    for (const [j, row] of rows.entries()) {
      if (!validControl(row, expected, j)) failedControls.push({ project, id: row.id });
    }
  }
  const both = (rows) => ({ forward: scoreRanges(rows, "forward"), reverse: scoreRanges(rows, "reverse") });
  const all = results.flatMap(({ rows }) => rows);
  const summary = both(all);
  const disagreements = all.filter(({ prediction, git }) => prediction.reverse !== "same"
    || !isDeepStrictEqual(git.forward, git.reverse)).length;
  const byProject = results.map(({ project, rows }) => ({ project, ...both(rows) }));
  if (failedControls.length) summary.failedControls = failedControls;
  const passes = !failedControls.length && !disagreements && summary.forward.passes && summary.reverse.passes;
  return { casesSha256, results, summary: { ...summary, byProject, disagreements, passes } };
}

export function rangeReport(observations) {
  const bytes = readFileSync(controlFile);
  const controlSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(controlSha256, "c4a5380734b63544ba192ee2a030e33ab7daa821b67925483597b8910b8f51db");
  const control = JSON.parse(bytes);
  const cases = rangeCases();
  const groups = {};
  for (const [name, cohort] of Object.entries(cases)) {
    const results = observations[name];
    if (name !== "fresh") {
      const copy = structuredClone(results);
      for (const { rows } of copy) for (const row of rows) delete row.proposal;
      assert.deepEqual(copy, control[name].results);
    }
    groups[name] = groupReport(cohort, results);
  }
  return {
    version: 1, baselineRevision: "351f6797915b216b08822f3101b460439bf855b3", controlSha256, groups,
    passes: Object.values(groups).every((group) => group.summary.passes)
  };
}

async function collect(directory, name, cohort) {
  const script = fileURLToPath(new URL("./collect-edit-ranges.mjs", import.meta.url));
  const results = [];
  for (const { project } of cohort.projects) {
    const args = [script, directory, name, project];
    const { stdout } = await promisify(execFile)(process.execPath, args, { maxBuffer: 1024 * 1024 });
    results.push(JSON.parse(stdout));
  }
  return [name, results];
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the directory of pinned projects");
  const jobs = Object.entries(rangeCases()).map(([name, cohort]) => collect(process.argv[2], name, cohort));
  const results = Object.fromEntries(await Promise.all(jobs));
  console.log(JSON.stringify(rangeReport(results), null, 2));
}
