// Read immutable Git objects only inside the disposable study fixture.
import { createHash } from "node:crypto";
import { boundedContextText } from "../../src/lib/task-context-policy.js";
import { isContextPathAllowed } from "../../src/lib/project-context-files.js";
import { lowerAdvisory } from "./edit-range-comparison.mjs";

const sha = (value) => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const allowed = (path) => isContextPathAllowed(path) && boundedContextText(path, 4096) === path;
const blob = (value) => createHash("sha1").update("blob " + Buffer.byteLength(value) + "\0").update(value).digest("hex");

// Raw NUL-delimited entries avoid quoting ambiguities. Exclude modes, renames,
// deletes, additions and incomplete data from the supported replacement sample.
function parseChanges(raw) {
  const tokens = raw.split("\0");
  if (tokens.pop() !== "" || !tokens.length || tokens.length % 2 || tokens.length > 64) return null;
  const files = [];
  const paths = new Set();
  for (let i = 0; i < tokens.length; i += 2) {
    const match = /^:100644 100644 ([a-f0-9]{40}) ([a-f0-9]{40}) M$/.exec(tokens[i]);
    const path = tokens[i + 1];
    if (!match || match[1] === match[2] || !allowed(path) || path.includes("\ufffd") || paths.has(path)) return null;
    files.push({ path, before: match[1], after: match[2] });
    paths.add(path);
  }
  return files;
}

export function observeDraft(f, directory, commit) {
  if (!sha(commit)) return null;
  // Unexpected Git command failures abort the trial. A missing observation is
  // explicit, never inferred from a failed command.
  const parents = f.git(["rev-list", "--parents", "-n1", commit], directory).split(" ");
  if (parents.length !== 2 || parents[0] !== commit || !sha(parents[1])) return null;
  const parent = parents[1];
  const raw = f.git(["diff", "--no-ext-diff", "--no-renames", "--raw", "--abbrev=40", "-z", parent, commit, "--"],
    directory);
  const files = parseChanges(raw);
  return files && { commit, parent, files };
}

function compareSide(input, draft) {
  if (!draft) return { state: "unavailable" };
  if (draft.parent !== input.revision) return { state: "stale_parent" };
  const declared = new Set(input.paths);
  const files = new Map(draft.files.map((file) => [file.path, file]));
  const added = [...files.keys()].filter((path) => !declared.has(path)).sort();
  const omitted = [...declared].filter((path) => !files.has(path)).sort();
  if (added.length || omitted.length) return { state: "paths_changed", added, omitted };
  const proposal = input.proposal;
  if (!proposal?.complete || proposal.revision !== input.revision || proposal.files.length !== files.size) {
    return { state: "proposal_unavailable" };
  }
  const changed = [];
  for (const { path, original, content } of proposal.files) {
    const file = files.get(path);
    if (!file || input.originals.get(path) !== original) return { state: "proposal_unavailable" };
    if (blob(original) !== file.before || blob(content) !== file.after) changed.push(path);
    files.delete(path);
  }
  return changed.length ? { state: "content_changed", changed: changed.sort() } : { state: "matched" };
}

export function inspectDrafts([a, b], [x, y]) {
  const left = compareSide(a, x);
  const right = compareSide(b, y);
  const invalid = (side) => ["unavailable", "stale_parent"].includes(side.state);
  if (!a.repository || a.repository !== b.repository || a.revision !== b.revision || invalid(left) || invalid(right)) {
    return { left, right, state: "unavailable", newShared: [] };
  }
  const actual = new Set(y.files.map((file) => file.path));
  const shared = x.files.map((file) => file.path).filter((path) => actual.has(path));
  const newShared = shared.filter((path) => !a.paths.includes(path) || !b.paths.includes(path)).sort();
  const unchanged = left.state === "matched" && right.state === "matched";
  return { left, right, state: unchanged ? "matched" : "recheck", newShared };
}

export function draftDecision(prediction, proposal, inspection) {
  const serialize = prediction.recommendedAction === "serialize";
  const paths = serialize || !!prediction.sharedPathAdvisory;
  const initial = paths && !lowerAdvisory(prediction, proposal);
  const review = inspection.state === "matched" ? initial : paths || inspection.newShared.length > 0;
  return { paths, initial, review };
}
