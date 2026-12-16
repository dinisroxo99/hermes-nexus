import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createDrafts, inRepository, mergeDrafts, prepareCases } from "./conflict-git.mjs";
import { discoverPaths } from "./contract-path-reader.mjs";
import { observeDraft } from "./draft-inspection.mjs";
import { blobCases } from "./measure-contract-blobs.mjs";
import { runContracts } from "./merge-contract-runner.mjs";

const indexes = {
  entries: ["src/minIndex.js", "src/leastIndex.js"],
  expressions: {
    empty: "api([]) === -1",
    minimum: "api([7,3,3,8]) === 1",
    invalid: "api([null,NaN]) === -1",
    access: "api([{a:3},{a:1}], x => x.a) === 1",
    default: "caller([null,NaN,4,0,0]) === 3",
    descending: "caller([3,5,1],(a,b) => b-a) === 1",
    none: "caller([null,NaN]) === -1",
    shared: "caller([], x => x) === -1",
    iterable: "caller(new Set([9,2,7]), x => x) === 1"
  }
};

export function shrinkingCases() {
  const { projects } = blobCases();
  return projects.flatMap(({ project, revision, checks }) => [0, 96, 132].map((kib) => {
    const d3 = project === "d3-array";
    const suite = d3 ? indexes : checks.center;
    const padded = d3 ? ["src/ascending.js", "src/minIndex.js"] : ["source/add.js", "source/sum.js"];
    return { project, revision, kib, id: project + "-" + kib, suite, padded };
  }));
}

function edits(f, item) {
  const [api, caller] = item.suite.entries;
  if (item.project === "d3-array") {
    const comparator = f.git(["show", "HEAD:src/ascending.js"]);
    assert.ok(comparator.startsWith("export default function ascending("));
    return {
      left: [api, "let minIndex = -1;", "let minIndex = 0;"],
      right: [caller, 'import ascending from "./ascending.js";', item.retain
        ? 'import compareValues from "./ascending.js";\nconst ascending = compareValues;'
        : comparator.slice("export default ".length)]
    };
  }
  return {
    left: [api, "import sum from './sum.js';", item.retain
      ? "import sumValues from './sum.js';\nconst sum = sumValues;"
      : "function sum(xs) { return Array.prototype.reduce.call(xs, (total, x) => total + Number(x), 0); }"],
    right: [caller, ".slice(idx, idx + width)", ".slice(idx, idx + 1)"]
  };
}

function pad(f, item) {
  f.git(["switch", "codex/base"]);
  if (!item.kib) return item.revision;
  const comment = "\n/*" + "x".repeat(item.kib * 1024 - 6) + "*/\n";
  assert.equal(Buffer.byteLength(comment), item.kib * 1024);
  for (const path of item.padded) {
    const source = readFileSync(join(f.repo, path), "utf8");
    f.write(path, source + comment);
  }
  const revision = f.commit("Pad " + item.id);
  assert.equal(f.git(["rev-parse", revision + "^"]), item.revision);
  assert.deepEqual(f.git(["diff", "--name-only", item.revision, revision]).split("\n"), item.padded);
  return revision;
}

// Exact independent reads capture import order. Inspect every original path
// separately for identity and size, including modules the edited graph drops.
async function trace(f, row, drafts, binding, suite, graph) {
  const evidence = createHash("sha256");
  const visits = [];
  let previous;
  const reader = { ...f, git(args, dir = f.repo) {
    const entry = f.git(args, dir);
    if (args[0] !== "ls-tree") return entry;
    const [, tree, , path] = args;
    const clone = relative(f.root, dir);
    if (previous?.tree !== tree || previous.clone !== clone) {
      const objects = graph.paths.map((name) => {
        const raw = f.git(["ls-tree", "-l", tree, "--", name], dir);
        const match = /^100644 blob ([0-9a-f]{40}) +(\d+)\t(.+)$/.exec(raw);
        assert.equal(match?.[3], name);
        const length = Number(match[2]);
        assert.ok(length > 0 && length <= 262144);
        return [match[1], length];
      });
      assert.equal(new Set(objects.map(([id]) => id)).size, objects.length);
      previous = { clone, tree, objects, demand: [] };
      visits.push(previous);
    }
    const index = graph.paths.indexOf(path);
    assert.ok(index >= 0);
    assert.equal(entry, "100644 blob " + previous.objects[index][0] + "\t" + path);
    previous.demand.push(index);
    evidence.update(JSON.stringify([clone, tree, path, entry]) + "\n");
    return entry;
  } };
  const runs = await runContracts(reader, row, drafts, { revision: binding.revision, suite });
  assert.deepEqual(visits.map((v) => v.tree), Object.values(runs).map((v) => v.tree));
  assert.equal(visits.length, 5);
  return { visits, runs, evidence: evidence.digest("hex") };
}

export async function prepareShrinking(f, item) {
  const { id, project, suite } = item;
  // Read the original function before adding inert comments.
  const changes = edits(f, item);
  const revision = pad(f, item.retain ? { ...item, id: item.baseId } : item);
  const [pair] = prepareCases(f, { edits: changes, pairs: [[id, "direct-import", ["left"], ["right"]]] });
  const drafts = createDrafts(f, pair);
  const observed = [drafts.left, drafts.right].map((oid) => observeDraft(f, drafts.dir, oid));
  const git = mergeDrafts(f, drafts);
  const row = { git, final: { observed } };
  const binding = { project, revision, tree: f.git(["rev-parse", "HEAD^{tree}"]) };
  const graph = await discoverPaths(f, binding, suite, { revisions: 0, queries: 0, blobs: 0 });
  const traced = await trace(f, row, drafts, binding, suite, graph);
  const reference = { id, parent: item.revision, kib: item.kib, graph, git, observed, ...traced };
  const trial = { reference: binding, row, drafts, groups: [suite], expected: [traced.runs] };
  return { reference, trial, binding, graph };
}

export function verifyShrinking(item, ref) {
  const d3 = item.project === "d3-array";
  const n = d3 ? 3 : 18, small = item.retain ? n : (d3 ? 2 : 4);
  assert.equal(ref.id, item.id);
  assert.equal(ref.parent, item.revision);
  assert.equal(ref.kib, item.kib);
  assert.equal(ref.graph.project, item.project);
  assert.equal(ref.graph.paths.length, n);
  assert.deepEqual(ref.git.forward, ref.git.reverse);
  assert.equal(ref.git.forward.exit, 0);
  assert.deepEqual(ref.visits.map((v) => v.demand.length),
    [n, d3 ? n : small, d3 ? small : n, small, small]);
  const negative = d3 ? ["empty", "invalid", "shared"] : ["even"];
  const failures = Object.values(ref.runs).map(({ results }) => {
    assert.deepEqual(Object.keys(results), Object.keys(item.suite.expressions));
    return Object.keys(results).filter((k) => !results[k]);
  });
  assert.deepEqual(failures, [[], d3 ? negative : [], d3 ? [] : negative, negative, negative]);
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const records = [];
  for (const item of shrinkingCases()) {
    const { reference } = await inRepository(resolve(process.argv[2]), item, (f) => prepareShrinking(f, item));
    verifyShrinking(item, reference);
    records.push(reference);
  }
  console.log(JSON.stringify(records, null, 1));
}
