// Validate the experiment independently of merge outcomes and prediction code.
import { isDeepStrictEqual as equal } from "node:util";
import { lowerAdvisory } from "./edit-range-comparison.mjs";

const sha = (s) => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);
const sort = (files) => files.map((item) => item.path).sort();

function validObservation(receipt, expected, parent) {
  if (!receipt || !sha(receipt.commit) || !sha(receipt.parent) || receipt.parent !== parent) return false;
  return equal(sort(receipt.files), expected) && receipt.files.every((file) =>
    sha(file.before) && sha(file.after) && file.before !== file.after);
}

function pathsAt(project, index, step) {
  const [id, , a, b] = project.pairs[index];
  const variant = project.changes?.[id];
  const revised = variant && (variant[0] === "first" || step === "final");
  const actual = revised ? variant.slice(2) : [a, b];
  return actual.map((side) => side.map((key) => project.edits[key][0]).sort());
}

function expectedState(row, step, project) {
  const control = project.controls?.[row.id];
  if (control || row.condition === "distinct_parent") return "unavailable";
  if (row.condition) return "recheck";
  const variant = project.changes?.[row.id];
  return variant && (variant[0] === "first" || step === "final") ? "recheck" : "matched";
}

function validCheckpoint(row, step, project, index) {
  const { observed: [a, b], inspection } = row[step];
  const [left, right] = pathsAt(project, index, step);
  const control = project.controls?.[row.id];
  const alternate = control === "alternate_right_parent";
  const withheld = control === "unavailable_right";
  if (!validObservation(a, left, project.revision)) return false;
  if (withheld) {
    if (b !== null || inspection.right.state !== "unavailable") return false;
  } else {
    const parent = alternate ? b?.parent : row.rightParent ?? project.revision;
    if (alternate && (parent === project.revision || inspection.right.state !== "stale_parent")) return false;
    if (!validObservation(b, right, parent)) return false;
  }
  if (step === "final" && (a.commit !== row.git.left || (!withheld && b.commit !== row.git.right))) return false;
  const state = expectedState(row, step, project);
  if (inspection.state !== state) return false;
  const hidden = left.filter((path) => right.includes(path) && !row.shared.includes(path));
  if (!equal(inspection.newShared, state === "unavailable" ? [] : hidden)) return false;
  for (const order of ["forward", "reverse"]) {
    const prediction = row.prediction[order] === "same" ? row.prediction.forward : row.prediction[order];
    const paths = prediction.recommendedAction === "serialize" || !!prediction.sharedPathAdvisory;
    const initial = paths && !lowerAdvisory(prediction, row.proposal);
    const review = state === "matched" ? initial : paths || (state === "recheck" && hidden.length > 0);
    if (!equal(row[step][order], { paths, initial, review })) return false;
  }
  return true;
}

export function validTrial(row, project, index) {
  const [id, kind, a, b] = project.pairs[index];
  const declared = [project.conditions?.[id] === "undeclared" ? a.slice(1) : a, b];
  const paths = declared.map((ids) => ids.map((key) => project.edits[key][0]).sort());
  if (id !== row.id || kind !== row.kind || !equal(row.paths, paths)
      || !equal(row.shared, paths[0].filter((path) => paths[1].includes(path)))) return false;
  const late = project.changes?.[id]?.[0] === "last";
  if (late === equal(row.first.observed, row.final.observed)) return false;
  if (row.prediction.forward.http !== 200 || row.prediction.reverse !== "same") return false;
  if (!equal(row.git.forward, row.git.reverse)) return false;
  const { conflicts, exit, tree } = row.git.forward;
  if (exit !== Number(conflicts.length > 0) || (exit ? tree !== null : !sha(tree))) return false;
  return validCheckpoint(row, "first", project, index) && validCheckpoint(row, "final", project, index);
}
