// A local inspector session, with no listener. Use one pinned catalogue at a time.
import assert from "node:assert/strict";
import { Session } from "node:inspector/promises";
import { inRepository } from "./conflict-git.mjs";
import { checkTree, moduleSource } from "./merge-contract-runner.mjs";
import { blobId } from "./select-merge-checks.mjs";

// V8 offsets and JavaScript string indexes both use UTF-16 code units.
// Within a function the innermost matching block overrides its parent.
export function covered(functions, offset) {
  let narrowest;
  for (const fn of functions) {
    for (const range of fn.ranges) {
      const { startOffset, endOffset } = range;
      if (startOffset > offset || endOffset <= offset) continue;
      if (!narrowest || endOffset - startOffset < narrowest.endOffset - narrowest.startOffset) {
        narrowest = range;
      }
    }
  }
  return (narrowest?.count ?? 0) > 0;
}

function sourceLines(text) {
  const starts = [];
  let offset = 0;
  for (const line of text.split("\n")) {
    const first = line.search(/\S/);
    starts.push(first === -1 ? null : offset + first);
    offset += line.length + 1;
  }
  return starts;
}

function executed(scripts, path, starts) {
  const matches = scripts.filter(({ url }) => url === path);
  assert.ok(matches.length <= 1, "Ambiguous coverage source");
  const functions = matches[0]?.functions ?? [];
  return starts.flatMap((offset, index) => offset !== null && covered(functions, offset) ? [index + 1] : []);
}

async function traceSuite(f, tree, suite, session) {
  const edges = new Set();
  const sources = {};
  const starts = {};
  const hits = {};
  for (const name of suite.entries) {
    const text = moduleSource(f, f.repo, tree, name);
    sources[name] = blobId(text);
    starts[name] = sourceLines(text);
  }
  const take = () => session.post("Profiler.takePreciseCoverage");
  const trace = {
    edge(from, to) { edges.add(from + ">" + to); },
    reset: take,
    async capture(name) {
      const { result } = await take();
      hits[name] = Object.fromEntries(suite.entries.map((path) => [path, executed(result, path, starts[path])]));
    }
  };
  const base = await checkTree(f, f.repo, tree, { ...suite, trace });
  assert.deepEqual(Object.keys(hits), Object.keys(suite.expressions));
  assert.ok(Object.values(base.results).every(Boolean), "Original contract failed during profiling");
  const [provider, caller] = suite.entries;
  if (caller) assert.ok(edges.has(caller + ">" + provider), "Missing direct import on the original tree");
  return { sources, hits };
}

export async function profileRepository(f, { project, revision, checks }) {
  assert.equal(f.git(["rev-parse", "HEAD"]), revision);
  const tree = f.git(["rev-parse", "HEAD^{tree}"]);
  const suites = {};
  const session = new Session();
  session.connect();
  try {
    await session.post("Profiler.enable");
    await session.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
    for (const [name, suite] of Object.entries(checks)) {
      suites[name] = await traceSuite(f, tree, suite, session);
    }
    await session.post("Profiler.stopPreciseCoverage");
  } finally {
    session.disconnect();
  }
  return { project, revision, tree, suites };
}

export async function profile(directory, fixture) {
  return inRepository(directory, fixture, (f) => profileRepository(f, fixture));
}
