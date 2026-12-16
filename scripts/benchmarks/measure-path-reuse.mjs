import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createDrafts, inRepository, mergeDrafts, prepareCases } from "./conflict-git.mjs";
import { pathReader } from "./contract-path-reader.mjs";
import { pathSlot } from "./contract-path-slot.mjs";
import { observeDraft } from "./draft-inspection.mjs";
import { blobCases, captureProject } from "./measure-contract-blobs.mjs";
import { runLimitArm } from "./measure-contract-limits.mjs";
import { addImport, explicitBatch, pathCases, pathOrders } from "./measure-contract-paths.mjs";
import { runContracts } from "./merge-contract-runner.mjs";

const raw = readFileSync(new URL("../../docs/development/blob-results.json", import.meta.url));
export const referenceSha256 = createHash("sha256").update(raw).digest("hex");
assert.equal(referenceSha256, "ae43ede85a377c794fc76d095b00ae8b5102b6e935292d57bf3478decf330687");
const previous = JSON.parse(raw).results;
export const orders = pathOrders.map((order) => order.map((k) =>
  ({ individual: "individual", recursive: "fresh", explicit: "reuse" })[k]));

export function sequences() {
  const imports = pathCases().filter((c) => c.mode === "import");
  return blobCases().projects.map((fixture, index) => {
    const { project, revision } = fixture;
    const tasks = fixture.pairs.map((pair, i) => {
      const control = previous[index].rows[i];
      assert.equal(pair.id, control.id);
      const suite = fixture.checks[control.decisions.full.name];
      assert.deepEqual(Object.keys(suite.expressions), control.decisions.full.names);
      return { id: pair.id, pair, fixture, suite, control };
    });
    const extra = imports[index].spec;
    assert.equal(extra.pair.id, tasks[1].id);
    assert.equal(extra.fixture.revision, revision);
    tasks.splice(2, 0, { ...extra, id: extra.pair.id + "-import", added: true });
    return { project, revision, tasks };
  });
}

export function checkReference({ revision, tasks }, references) {
  assert.equal(references.length, tasks.length);
  const combinations = new Set();
  for (const [i, task] of tasks.entries()) {
    const { id, git, observed, runs } = references[i];
    const { control, added } = task;
    assert.equal(id, task.id);
    assert.deepEqual(observed, control.sides.map((files, side) => ({
      commit: side ? git.right : git.left, parent: revision,
      files: files.map(({ path, before, after }) => ({ path, before, after }))
    })));
    combinations.add(JSON.stringify(observed.map((o) => o.files)));
    if (!added) {
      assert.deepEqual(git, control.git);
      assert.deepEqual(runs, control.runs);
    } else {
      const original = references[i - 1];
      assert.equal(git.left, original.git.left);
      assert.notEqual(git.right, original.git.right);
      assert.deepEqual(git.forward, git.reverse);
      assert.deepEqual(git.forward, { exit: 0, conflicts: [], tree: runs.forward.tree });
      assert.equal(runs.forward.tree, runs.reverse.tree);
      assert.deepEqual(Object.keys(runs), Object.keys(original.runs));
      for (const [stage, run] of Object.entries(runs)) {
        const before = original.runs[stage];
        assert.deepEqual(run.results, before.results);
        assert.match(run.tree, /^[a-f0-9]{40}$/);
        assert.equal(run.tree === before.tree, ["base", "left"].includes(stage));
      }
    }
  }
  assert.equal(combinations.size, 5);
}

async function prepare(f, spec, references) {
  const inputs = [];
  for (const task of spec.tasks) {
    const { id, pair, fixture, suite } = task;
    if (task.added) addImport(f, task);
    const [change] = prepareCases(f, {
      edits: { [pair.left]: fixture.edits[pair.left], [pair.right]: fixture.edits[pair.right] },
      pairs: [[id, "direct-import", [pair.left], [pair.right]]]
    });
    const drafts = createDrafts(f, change);
    const observed = [drafts.left, drafts.right].map((commit) => observeDraft(f, drafts.dir, commit));
    const git = mergeDrafts(f, drafts);
    const row = { git, final: { observed } };
    const runs = await runContracts(f, row, drafts, { revision: spec.revision, suite });
    references.push({ id, git, observed, runs });
    const binding = { project: spec.project, revision: spec.revision, tree: runs.base.tree };
    inputs.push({ id, suite, binding, trial: { reference: binding, row, drafts, groups: [suite], expected: [runs] } });
  }
  return inputs;
}

export async function measureSequences(f, spec, progress, experiment) {
  const references = [], rounds = [], graphs = [];
  Object.assign(progress, { phase: "reference", references, rounds, graphs });
  const prepared = await prepare(f, spec, references);
  if (experiment?.verifyFixture) experiment.verifyFixture(prepared, references);
  else checkReference(spec, references);
  const inputs = experiment ? experiment.indices.map((i) => prepared[i]) : prepared;
  const schedule = experiment?.orders ?? orders;
  async function sequence(arm) {
    const samples = [];
    progress.pending = { arm, samples };
    // Empty at the start of every sequence, including the warm-up.
    let slot;
    for (const [i, { id, binding, suite, trial }] of inputs.entries()) {
      progress.task = id;
      if (["switch", "wide", "task", "collect", "seed"].includes(arm) || experiment?.switchArms?.includes(arm)) {
        const start = process.hrtime.bigint();
        slot ??= experiment.createSwitch({ arm });
        samples.push(await slot.run(f, binding, suite, trial, progress, graphs[i], start));
        continue;
      }
      if (arm === "individual" || arm === "recursive") {
        samples.push(await runLimitArm(f, trial, arm, progress));
        continue;
      }
      let hit, size, storage;
      progress.arm = arm;
      const { sample, graph } = await explicitBatch(progress, graphs[i], async (calls) => {
        if (!slot || arm === "fresh") slot = pathSlot(experiment?.policies[arm]);
        const result = await slot(f, binding, suite, calls);
        ({ hit, size, storage } = result);
        return result;
      }, (candidates) => runLimitArm(f, trial, arm, progress, () => pathReader(f, binding, candidates)));
      graphs[i] ??= graph;
      if (experiment) sample.storage = storage;
      samples.push({ ...sample, hit, size });
    }
    delete progress.pending;
    return samples;
  }
  progress.phase = "warm-up";
  for (const arm of experiment?.warmup ?? schedule[0]) await sequence(arm);
  progress.phase = "measurement";
  for (const order of schedule) {
    const round = [];
    rounds.push(round);
    for (const arm of order) round.push(await sequence(arm));
  }
  const ordered = experiment ? experiment.indices.map((i) => references[i]) : references;
  return { project: spec.project, references: ordered, graphs, rounds };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, order] = process.argv.slice(2);
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, results: [] };
  const specs = sequences();
  for (const spec of order === "forward" ? specs : specs.reverse()) {
    const ok = await captureProject(session, spec.project, (progress) =>
      inRepository(resolve(directory), spec, (f) => measureSequences(f, spec, progress)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}
