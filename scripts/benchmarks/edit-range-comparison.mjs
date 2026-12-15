// Offline comparison only. Inputs are explicit proposals and trusted base texts from the fixture.
import { isContextPathAllowed } from "../../src/lib/project-context-files.js";
import { boundedContextText } from "../../src/lib/task-context-policy.js";

const MAX_BYTES = 256 * 1024;
const text = (value) => typeof value === "string" && value.length <= MAX_BYTES
  && !value.includes("\0") && value.isWellFormed();
const validPath = (path) => isContextPathAllowed(path) && boundedContextText(path, 4096) === path;
const fallback = (reason) => ({ status: "fallback", reason, files: [] });

function admitted(side) {
  const { proposal, revision, paths, originals } = side;
  if (!proposal) return "absent";
  if (proposal.revision !== revision) return "stale";
  if (proposal.complete !== true || !Array.isArray(proposal.files) || !Array.isArray(paths)
      || !paths.length || paths.length > 32 || proposal.files.length !== paths.length
      || !(originals instanceof Map) || originals.size !== paths.length) return "incomplete";
  const remaining = new Set(paths);
  const files = new Map();
  let bytes = 0;
  for (const file of proposal.files) {
    if (!file || !remaining.delete(file.path) || !validPath(file.path)) return "invalid_path";
    if (!text(file.original) || !text(file.content) || file.original === file.content) return "invalid_edit";
    bytes += Buffer.byteLength(file.original) + Buffer.byteLength(file.content);
    if (bytes > MAX_BYTES) return "over_budget";
    if (originals.get(file.path) !== file.original) return "original_mismatch";
    files.set(file.path, file);
  }
  return files;
}

// Keep terminators so adding a final newline changes the last line. Multiple hunks
// deliberately collapse into one enclosing span. Positions use the original file.
function lines(value) {
  const parts = value.split("\n");
  const last = parts.pop();
  return [...parts.map((line) => line + "\n"), ...(last ? [last] : [])];
}

function span({ original, content }) {
  const before = lines(original);
  const after = lines(content);
  let start = 0;
  let end = before.length;
  let stop = after.length;
  while (start < end && start < stop && before[start] === after[start]) start++;
  while (end > start && stop > start && before[end - 1] === after[stop - 1]) {
    end--;
    stop--;
  }
  if (start === end || start === stop) return null;
  return { first: start + 1, last: end };
}

function classify(path, a, b) {
  if (a.content === b.content) return { path, relation: "identical" };
  const x = span(a);
  const y = span(b);
  if (!x || !y) return { path, relation: "boundary_unknown" };
  const ranges = [x, y].sort((p, q) => p.first - q.first || p.last - q.last);
  const gap = ranges[1].first - ranges[0].last - 1;
  const relation = gap > 0 ? "separated" : gap === 0 ? "adjacent" : "overlap";
  return { path, relation, ranges };
}

export function compareProposals(left, right) {
  if (!left?.repository || typeof left.repository !== "string" || left.repository !== right?.repository
      || typeof left.revision !== "string" || !/^[a-f0-9]{40}$/.test(left.revision)
      || left.revision !== right.revision) return fallback("different_base");
  const a = admitted(left);
  const b = admitted(right);
  const failures = [a, b].filter((value) => typeof value === "string").sort();
  if (failures.length) return fallback(failures[0]);
  const shared = [...a.keys()].filter((path) => b.has(path)).sort();
  if (!shared.length) return fallback("no_shared_path");
  if (shared.some((path) => a.get(path).original !== b.get(path).original)) return fallback("original_mismatch");
  const files = shared.map((path) => classify(path, a.get(path), b.get(path)));
  const distant = files.every(({ relation }) => relation === "identical" || relation === "separated");
  return { status: distant ? "lower_priority" : "retain", files };
}

// Eligibility alone cannot change a confirmed recommendation or hide a missing advisory path.
export function lowerAdvisory(prediction, comparison) {
  const hint = prediction.sharedPathAdvisory;
  return comparison.status === "lower_priority" && prediction.http === 200 && prediction.status === "not_evaluated"
    && prediction.recommendedAction === "reobserve" && prediction.severity === null && prediction.overlaps?.length === 0
    && hint?.declaredOnly === true && hint.revalidationRequired === true && hint.truncated === false
    && hint.kind === "shared_declared_paths" && hint.totalPaths === comparison.files.length && hint.totalPaths > 0
    && hint.paths?.length === hint.totalPaths && hint.paths.every(({ path }, i) => path === comparison.files[i].path);
}
