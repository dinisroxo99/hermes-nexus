import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const fraction = (n, denominator) => denominator ? n / denominator : null;

export function confusion(rows, predict, actual) {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const row of rows) {
    if (predict(row)) {
      if (actual(row)) tp++;
      else fp++;
    } else if (actual(row)) fn++;
    else tn++;
  }
  return { tp, fp, fn, tn, precision: fraction(tp, tp + fp), recall: fraction(tp, tp + fn),
    f1: fraction(2 * tp, 2 * tp + fp + fn), accuracy: fraction(tp + tn, rows.length) };
}

function directWitness({ prediction, paths }) {
  return prediction.overlaps?.some(({ path, dependency }) => path === paths[1][0]
    && dependency?.originPath === paths[0][0] && dependency.citations.length === 2
    && dependency.citations.every((citation) => citation.minimumDistance === 1));
}

export function scorePairs(rows, direction) {
  const cases = rows.map(({ prediction, git, ...row }) => ({
    ...row, prediction: prediction[direction] === "same" ? prediction.forward : prediction[direction],
    conflict: git[direction].conflicts.length > 0
  }));
  const serialize = (row) => row.prediction.recommendedAction === "serialize";
  const inclusive = (row) => serialize(row) || row.prediction.recommendedAction === "revalidate";
  const shared = (row) => row.shared.length > 0;
  const conflict = (row) => row.conflict;
  const unknown = cases.filter(({ prediction }) => prediction.http !== 200 || prediction.severity == null);
  const dependencies = cases.filter((row) => row.kind === "direct-import");
  return {
    pairs: cases.length, conflicts: cases.filter(conflict).length,
    httpErrors: cases.filter(({ prediction }) => prediction.http !== 200).length,
    incomplete: cases.filter(({ prediction }) => prediction.status === "incomplete").length,
    notEvaluated: cases.filter(({ prediction }) => prediction.status === "not_evaluated").length,
    abstentions: unknown.length, conflictsAmongAbstentions: unknown.filter(conflict).length,
    directImports: dependencies.length, corroborated: dependencies.filter(directWitness).length,
    serializeVsMerge: confusion(cases, serialize, conflict),
    inclusiveVsMerge: confusion(cases, inclusive, conflict),
    sharedPathsVsMerge: confusion(cases, shared, conflict),
    serializeVsSharedPaths: confusion(cases, serialize, shared)
  };
}

export function scoreProjects(report) {
  const all = report.results.flatMap(({ rows }) => rows);
  for (const order of ["forward", "reverse"]) {
    assert.deepEqual(report.summary[order], scorePairs(all, order));
  }
  return report.results.map(({ project, revision, rows }) => ({
    project, revision, compactBytes: report.compactBytes ?? 65536,
    predictionDifferences: rows.filter(({ prediction }) => prediction.reverse !== "same"
      && !isDeepStrictEqual(prediction.forward, prediction.reverse)).length,
    mergeDifferences: rows.filter(({ git }) => !isDeepStrictEqual(git.forward, git.reverse)).length,
    forward: scorePairs(rows, "forward"), reverse: scorePairs(rows, "reverse")
  }));
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 4, "Pass the primary and supplementary reports");
  const [primary, extra] = process.argv.slice(2).map((file) => JSON.parse(readFileSync(file)));
  assert.equal(primary.casesSha256, extra.casesSha256);
  assert.equal(primary.compactBytes, undefined);
  assert.equal(extra.compactBytes, 131072);
  const result = { version: 1, casesSha256: primary.casesSha256,
    primary: scoreProjects(primary), supplementary: scoreProjects(extra) };
  console.log(JSON.stringify(result, null, 2));
}
