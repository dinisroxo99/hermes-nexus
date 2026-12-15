import { createHash } from "node:crypto";
import { originalIntervals } from "./final-blob-intervals.mjs";
import { verifiedLines } from "./select-merge-checks.mjs";

const digest = (record) => createHash("sha256").update(JSON.stringify(record)).digest("hex");

// Ranges use zero-based half-open coordinates. Coverage uses one-based lines.
export function affectedLines(base, edit) {
  const ranges = originalIntervals(base, edit);
  if (!Array.isArray(ranges) || !ranges.length) return null;
  const count = base.split("\n").length - Number(base.endsWith("\n"));
  const lines = new Set();
  for (const [start, end] of ranges) {
    if (start === end) {
      if (!start || start >= count) return null;
      lines.add(start);
      lines.add(start + 1);
    }
    for (let i = start; i < end; i++) lines.add(i + 1);
  }
  return [...lines].sort((a, b) => a - b);
}

function readChange(f, dir, file) {
  const { path, before, after } = file;
  try {
    const read = (oid) => verifiedLines(f, dir, oid).join("\n");
    return { path, before, after, lines: affectedLines(read(before), read(after)) };
  } catch {
    // An optional range read cannot invalidate the independent merge oracle.
    return { path, before, after, lines: null };
  }
}

export function changeSets(f, drafts, observed, revision) {
  return [drafts.left, drafts.right].map((commit, i) => {
    const receipt = observed[i];
    if (receipt?.commit !== commit || receipt.parent !== revision || !receipt.files.length) {
      throw new Error("Unbound final draft");
    }
    return receipt.files.map((file) => readChange(f, i ? drafts.dir : drafts.other, file));
  });
}

// Bind one suite independently so that a damaged record cannot taint a
// separate suite. Expected digests come from the frozen predecessor report.
export function coverageRecord(catalogue, name) {
  const { project, revision, tree, suites } = catalogue;
  const { sources, hits } = suites[name] ?? {};
  return { project, revision, tree, name, sources, hits };
}

export function contractIndex(checks, trusted) {
  return Object.fromEntries(Object.entries(checks).map(([name, suite]) => {
    const expected = coverageRecord(trusted, name);
    return [name, {
      project: trusted.project, revision: trusted.revision, tree: trusted.tree,
      paths: suite.entries, names: Object.keys(suite.expressions), digest: digest(expected)
    }];
  }));
}

export function affectedSuites(index, sides) {
  const files = sides.flat();
  const names = Object.keys(index).filter((name) =>
    files.some((file) => index[name].paths.includes(file.path)));
  if (!files.length || files.some((file) => !names.some((name) => index[name].paths.includes(file.path)))) return [];
  return names;
}

function reached(trace, files) {
  return files.some(({ path, lines }) => lines.some((line) => trace[path].includes(line)));
}

export function chooseSuite(contract, record, sides, verify) {
  if (!contract?.names?.length) return { state: "unknown", names: [] };
  const full = (reason) => ({ state: "fallback", reason, names: contract.names });
  if (!record || record.revision !== contract.revision || record.project !== contract.project
      || record.tree !== contract.tree) return full("revision");
  if (verify && digest(record) !== contract.digest) return full("integrity");
  const files = sides.flat().filter(({ path }) => contract.paths.includes(path));
  if (files.length !== contract.paths.length || new Set(files.map((file) => file.path)).size !== files.length) {
    return full("scope");
  }
  if (files.some((file) => !file.lines?.length || record.sources?.[file.path] !== file.before)) return full("source");
  const names = [];
  for (const [name, trace] of Object.entries(record.hits ?? {})) {
    if (!contract.names.includes(name) || files.some(({ path }) => !Array.isArray(trace?.[path]))) {
      return full("trace");
    }
    if (reached(trace, files)) names.push(name);
  }
  if (files.some((file) => !names.some((name) => reached(record.hits[name], [file])))) return full("coverage");
  return { state: "selected", names };
}
