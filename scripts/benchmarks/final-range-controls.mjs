import { isDeepStrictEqual as equal } from "node:util";
import { validTrial } from "./draft-drift-controls.mjs";

// These checks run after measurement. Never give the case labels or Git verdict to the comparator.
function expectedState(row) {
  const { inspection, forward } = row.final;
  if (row.prediction.forward.recommendedAction === "serialize") return "serialization";
  if (!forward.review) return "no_review";
  if (inspection.state === "unavailable"
      || [inspection.left, inspection.right].some((side) => side.state === "proposal_unavailable")) {
    return "unavailable";
  }
  return inspection.state === "recheck" ? "verified" : "unchanged";
}

function validIntervals(ranges) {
  if (!Array.isArray(ranges) || ranges.length < 1 || ranges.length > 32) return false;
  let previous = -1;
  for (const [a, b] of ranges) {
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a <= previous || b < a) return false;
    previous = b;
  }
  return true;
}

function validRelation({ relation, left, right }, a, b) {
  if (!a || !b || a.before !== b.before) return false;
  if (a.after === b.after) return relation === "identical";
  if (["ambiguous", "over_budget"].includes(relation)) return true;
  if (!validIntervals(left) || !validIntervals(right)) return false;
  const contact = left.some(([x, y]) => right.some(([u, v]) => x <= v && u <= y));
  if (contact) return relation === "contact";
  const interleaved = left[0][0] <= right.at(-1)[1] && right[0][0] <= left.at(-1)[1];
  return relation === (interleaved ? "interleaved" : "separated");
}

function verifiedPaths(row) {
  const [a, b] = row.final.observed;
  if (!a || !b || a.parent !== b.parent || a.commit !== row.git.left || b.commit !== row.git.right) return false;
  const files = row.ranges.files;
  const byPath = (s) => new Map(s.files.map((file) => [file.path, file]));
  const left = byPath(a);
  const right = byPath(b);
  const shared = [...left.keys()].filter((key) => right.has(key)).sort();
  if (!files.length || !equal(shared, files.map((file) => file.path).sort())) return false;
  return files.every((file) => validRelation(file, left.get(file.path), right.get(file.path)));
}

export function validFinalTrial(row, project, index) {
  if (!validTrial(row, project, index)) return false;
  const { state, files, forward, reverse } = row.ranges;
  if (state !== expectedState(row) || !equal(forward, reverse)) return false;
  if (state === "verified" ? !verifiedPaths(row) : files.length !== 0) return false;
  if (row.id === "repeated" && files[0]?.relation !== "ambiguous") return false;
  if (row.id === "interleaved" && files[0]?.relation !== "interleaved") return false;
  const control = row.final.forward.review;
  const envelope = control && (!files.length || files.some((f) => !["identical", "separated"].includes(f.relation)));
  const separated = ["identical", "separated", "interleaved"];
  const hunks = control && (!files.length || files.some((f) => !separated.includes(f.relation)));
  return equal(forward, { control, envelope, hunks });
}
