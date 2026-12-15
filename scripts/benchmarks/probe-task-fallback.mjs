// Count the cost of passing up a usable listing. Each sequence deliberately
// combines frozen trees from two different bases. It is not a merge verdict.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { confirmationCases } from "./bounded-confirmation-cases.mjs";
import { createDrafts, inRepository, mergeDrafts, prepareCases } from "./conflict-git.mjs";
import { createSwitch } from "./contract-overflow-switch.mjs";
import { treeReader } from "./contract-tree-reader.mjs";
import { prepareLimitCase, shape } from "./measure-contract-limits.mjs";
import { checkTree } from "./merge-contract-runner.mjs";

function treeVisits(f, item, drafts, git) {
  const { dir, other, left, right } = drafts;
  const row = item.reference.references[2];
  assert.equal(row.id, item.limit.pair.id);
  assert.deepEqual(git, row.git);
  const visits = [
    ["base", f.repo, item.revision + "^{tree}"],
    ["left", other, left + "^{tree}"],
    ["right", dir, right + "^{tree}"],
    ["forward", other, git.forward.tree],
    ["reverse", dir, git.reverse.tree]
  ];
  return visits.map(([stage, cwd, ref]) => {
    const tree = f.git(["rev-parse", ref], cwd);
    assert.equal(tree, row.runs[stage].tree);
    assert.deepEqual(shape(f, cwd, tree, item.limit.prefix), item.expectedShape);
    return { stage, cwd, tree, expected: row.runs[stage] };
  });
}

async function probe(f, item, base, edited, arms) {
  f.git(["switch", "--detach", item.revision]);
  const { project } = item.spec;
  const suite = item.limit.suite;
  const visits = [base[0], ...edited.slice(1)];
  const binding = { project, revision: item.revision, tree: visits[0].tree };
  const observations = {};
  let evidence;
  for (const arm of arms) {
    const collecting = arm === "collect" && item.padded;
    const plan = arm === "individual" ? null :
      createSwitch({ arm, recordTransport: true }).select(f, binding, suite);
    const input = plan ? plan.recursive : treeReader(f, { reuse: true, indexed: false });
    if (plan) {
      assert.equal(plan.reason, null);
      assert.equal(plan.mode, collecting ? "collect" : arm === "task" && item.padded ? "exact" : "recursive");
      assert.equal(plan.probe.transport.failure, item.padded ? "buffer" : null);
    }
    for (const { cwd, tree, expected } of visits) {
      const result = await checkTree(input.reader, cwd, tree, suite);
      assert.deepEqual(result, expected);
    }
    input.finish();
    const { stats, overflow } = input;
    evidence ??= stats.evidence;
    assert.equal(stats.evidence, evidence);
    const { calls, invalid, served } = stats.listings;
    const exact = stats["ls-tree"].calls;
    const modules = item.reference.graphs[2].paths.length;
    const skipped = arm === "task" && item.padded ? 4 : 0;
    const failed = arm === "individual" ? 0 : item.padded ? 1 : 4;
    assert.equal(calls, arm === "individual" ? 0 : 5 - skipped);
    assert.equal(invalid, failed);
    assert.equal(overflow.skipped, skipped);
    assert.equal(served, (calls - failed) * modules);
    assert.equal(exact + served, 5 * modules);
    observations[arm] = { calls, invalid, skipped, served, exact, blobs: stats.blob.calls };
    if (collecting) {
      const { ns, ...collection } = stats.collection;
      assert.ok(ns > 0);
      assert.deepEqual(collection.names, item.reference.graphs[2].paths);
      assert.equal(collection.literalCalls, 4);
      assert.equal(collection.baseReads, modules);
      assert.equal(collection.laterExact, 0);
      observations[arm].collection = collection;
    } else assert.equal(stats.collection, undefined);
  }
  return { project, base: item.id, visits: visits.map(({ stage, tree }) => ({ stage, tree })), observations };
}

async function mixed(f, small, large, arms) {
  const { fixture, pair } = small.limit;
  const [change] = prepareCases(f, {
    edits: fixture.edits, pairs: [[pair.id, "direct-import", [pair.left], [pair.right]]]
  });
  const drafts = createDrafts(f, { ...change, id: pair.id + "-compact" });
  const compact = treeVisits(f, small, drafts, mergeDrafts(f, drafts));
  const padded = await prepareLimitCase(f, large.limit);
  assert.deepEqual(padded.reference, large.control);
  const expanded = treeVisits(f, large, padded.drafts, padded.reference.git);
  return [await probe(f, large, expanded, compact, arms), await probe(f, small, compact, expanded, arms)];
}

export async function mixedVisits(directory, arms = ["individual", "wide", "task"]) {
  const cases = confirmationCases();
  const observations = [];
  for (const small of cases.filter((item) => !item.padded)) {
    const large = cases.find((item) => item.id === small.spec.project + "-73729");
    observations.push(...await inRepository(resolve(directory), small.spec, (f) => mixed(f, small, large, arms)));
  }
  return observations;
}

if (process.argv[1] === import.meta.filename) {
  console.log(JSON.stringify(await mixedVisits(process.argv[2]), null, 1));
}
