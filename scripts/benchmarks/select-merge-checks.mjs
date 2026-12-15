import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";

export function blobId(source) {
  return createHash("sha1").update("blob " + Buffer.byteLength(source) + "\0").update(source).digest("hex");
}

export function verifiedLines(f, dir, oid) {
  const bytes = f.readBlob(oid, dir);
  if (!isUtf8(bytes) || bytes.includes(0) || blobId(bytes) !== oid) throw new Error("Unverified blob");
  return bytes.toString("utf8").split("\n");
}

function point(f, dir, receipt, commit, revision) {
  if (receipt?.parent !== revision || receipt.commit !== commit || receipt.files.length !== 1) return null;
  const { path, before, after } = receipt.files[0];
  const base = verifiedLines(f, dir, before);
  const edit = verifiedLines(f, dir, after);
  if (base.length !== edit.length) return null;
  const changed = base.flatMap((line, i) => line === edit[i] ? [] : [i]);
  if (changed.length !== 1 || !base[changed[0]].trim() || !edit[changed[0]].trim()) return null;
  return { path, before, line: changed[0] + 1 };
}

export function changePoints(f, drafts, observed, revision) {
  try {
    return [point(f, drafts.other, observed[0], drafts.left, revision),
      point(f, drafts.dir, observed[1], drafts.right, revision)];
  } catch {
    return [null, null];
  }
}

function unknown(reason) {
  return { state: "unknown", reason, names: [] };
}

function selection(rows, match) {
  const chosen = rows.filter(({ hits }) => match(hits));
  if (![0, 1].every((i) => chosen.some(({ hits }) => hits[i]))) return unknown("insufficient_coverage");
  return { state: "selected", names: chosen.map(({ name }) => name) };
}

// No case ID, change intent, expected label, Git result or check result enters this decision.
export function selectChecks(catalogue, revision, points) {
  const unavailable = (why) => ({ either: unknown(why), both: unknown(why) });
  if (!catalogue?.suites || !/^[a-f0-9]{40}$/.test(revision) || catalogue.revision !== revision) {
    return unavailable("missing_revision");
  }
  if (!Array.isArray(points) || points.length !== 2 || points.some((p) =>
    !p?.path || !/^[a-f0-9]{40}$/.test(p.before) || !Number.isSafeInteger(p.line) || p.line < 1)) {
    return unavailable("unsupported_edit");
  }
  const paths = new Set(points.map((p) => p.path));
  const matches = Object.entries(catalogue.suites).filter(([, suite]) =>
    suite?.sources && Object.keys(suite.sources).length === paths.size
      && points.every((p) => suite.sources[p.path] === p.before));
  if (matches.length !== 1) return unavailable("unresolved_suite");
  const [suite, coverage] = matches[0];
  const rows = [];
  for (const [name, trace] of Object.entries(coverage.hits ?? {})) {
    if (points.some((p) => !Array.isArray(trace?.[p.path])
      || trace[p.path].some((line) => !Number.isSafeInteger(line) || line < 1))) return unavailable("incomplete_trace");
    rows.push({ name, hits: points.map((p) => trace[p.path].includes(p.line)) });
  }
  return {
    suite,
    either: selection(rows, (hits) => hits.some(Boolean)),
    both: selection(rows, (hits) => hits.every(Boolean))
  };
}
