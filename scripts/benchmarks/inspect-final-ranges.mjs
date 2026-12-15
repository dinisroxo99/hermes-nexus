import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { observeDraft } from "./draft-inspection.mjs";
import { compareFinalText, reductions } from "./final-blob-intervals.mjs";

const MAX_BYTES = 256 * 1024;
class RangeReadError extends Error {}

// Keep failures of these optional reads distinct from errors of the independent
// Git merge oracle. Never include a Git message or a local path in the report.
function readGit(read) {
  try { return read(); } catch { throw new RangeReadError(); }
}

function stillBound(f, side) {
  const { dir, commit, receipt, parent } = side;
  return !!receipt && receipt.parent === parent && receipt.commit === commit
    && readGit(() => f.git(["rev-parse", "HEAD"], dir)) === commit
    && isDeepStrictEqual(readGit(() => observeDraft(f, dir, commit)), receipt);
}

function readText(f, dir, oid, budget) {
  const size = Number(readGit(() => f.git(["cat-file", "-s", oid], dir)));
  if (!Number.isSafeInteger(size) || size < 0 || size > budget.remaining) return null;
  budget.remaining -= size;
  const bytes = readGit(() => f.readBlob(oid, dir));
  if (!Buffer.isBuffer(bytes) || bytes.length !== size || bytes.includes(0) || !isUtf8(bytes)) return null;
  const actual = createHash("sha1").update("blob " + size + "\0").update(bytes).digest("hex");
  return actual === oid ? bytes.toString("utf8") : null;
}

function sharedFiles(f, left, right) {
  const files = [];
  const peers = new Map(right.receipt.files.map((file) => [file.path, file]));
  const budget = { remaining: MAX_BYTES };
  for (const a of left.receipt.files) {
    const b = peers.get(a.path);
    if (!b) continue;
    if (a.before !== b.before) return null;
    const base = readText(f, left.dir, a.before, budget);
    const first = readText(f, left.dir, a.after, budget);
    const second = readText(f, right.dir, b.after, budget);
    if (base === null || first === null || second === null) return null;
    files.push({ path: a.path, ...compareFinalText(base, first, second) });
  }
  return files;
}

function result(state, final, files = []) {
  const lower = reductions(files);
  const score = (control) => ({
    control, envelope: control && !lower.envelope, hunks: control && !lower.hunks
  });
  return { state, files, forward: score(final.forward.review), reverse: score(final.reverse.review) };
}

// Use only the exact immutable objects in the two disposable merge inputs.
// The first checkout points to the left commit and the second to the right.
export function inspectFinalRanges(f, drafts, { expected, final, serialize }) {
  const { inspection, observed } = final;
  if (serialize) return result("serialization", final);
  if (!final.forward.review || !final.reverse.review) return result("no_review", final);
  if (inspection.state === "unavailable" || expected[0] !== expected[1]
      || [inspection.left, inspection.right].some((s) => s.state === "proposal_unavailable")) {
    return result("unavailable", final);
  }
  if (inspection.state !== "recheck") return result("unchanged", final);
  const left = { dir: drafts.other, commit: drafts.left, receipt: observed[0], parent: expected[0] };
  const right = { dir: drafts.dir, commit: drafts.right, receipt: observed[1], parent: expected[1] };
  const bound = () => stillBound(f, left) && stillBound(f, right);
  try {
    if (!bound()) return result("binding_changed", final);
    const files = sharedFiles(f, left, right);
    if (!bound()) return result("binding_changed", final);
    if (!files?.length) return result("unsupported", final);
    return result("verified", final, files);
  } catch (error) {
    if (!(error instanceof RangeReadError)) throw error;
    return result("read_failed", final);
  }
}
