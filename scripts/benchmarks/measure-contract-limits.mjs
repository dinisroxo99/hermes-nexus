import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { createDrafts, inRepository, mergeDrafts, prepareCases } from "./conflict-git.mjs";
import { arms, limitCases, orders, padding, verifyReference } from "./contract-limit-cases.mjs";
import { treeReader } from "./contract-tree-reader.mjs";
import { observeDraft } from "./draft-inspection.mjs";
import { captureProject } from "./measure-contract-blobs.mjs";
import { expectedRuns } from "./measure-contract-timing.mjs";
import { runContracts } from "./merge-contract-runner.mjs";

const now = process.hrtime.bigint;

// Only the untimed fixture oracle may read beyond the experimental cap.
export function shape(f, dir, tree, prefix) {
  const raw = f.git(["ls-tree", "-rz", "--full-tree", tree, "--", prefix + "/"], dir);
  assert.ok(raw.endsWith("\0"));
  return { entries: raw.split("\0").length - 1, bytes: Buffer.byteLength(raw) };
}

export function padBase(f, spec) {
  const { prefix, fixture } = spec;
  const original = shape(f, f.repo, fixture.revision, prefix);
  const { paths } = padding(spec, original);
  f.git(["switch", "codex/base"]);
  for (const path of paths) f.write(path, "unrelated\n");
  const revision = f.commit("Pad " + spec.id);
  const parent = f.git(["rev-parse", revision + "^"]);
  assert.equal(parent, fixture.revision);
  assert.deepEqual(f.git(["diff", "--name-only", parent, revision]).split("\n"), paths);
  assert.deepEqual(f.git(["diff", "--diff-filter=A", "--name-only", parent, revision]).split("\n"), paths);
  return { revision, parent, original, added: paths.length };
}

export async function prepareLimitCase(f, spec) {
  const { prefix, fixture, pair, suite } = spec;
  const { revision, parent, original, added } = padBase(f, spec);
  const [change] = prepareCases(f, {
    edits: fixture.edits, pairs: [[pair.id, "direct-import", [pair.left], [pair.right]]]
  });
  const drafts = createDrafts(f, change);
  const observed = [drafts.left, drafts.right].map((id) => observeDraft(f, drafts.dir, id));
  const git = mergeDrafts(f, drafts);
  const row = { git, final: { observed } };
  const runs = await runContracts(f, row, drafts, { revision, suite });
  const dirs = [f.repo, drafts.other, drafts.dir, drafts.other, drafts.dir];
  const shapes = Object.values(runs).map(({ tree }, i) => shape(f, dirs[i], tree, prefix));
  const reference = { parent, revision, original, added, shapes, git, observed, runs };
  return { reference, drafts, row };
}

export async function runLimitArm(f, { reference, drafts, row, groups, expected }, arm, progress, createReader = treeReader) {
  progress.arm = arm;
  const start = now();
  const { reader, stats, overflow, finish } = createReader(f, {
    reuse: true, indexed: arm !== "individual", rememberOverflow: arm === "once"
  });
  const results = [];
  let sample;
  try {
    for (const suite of groups) {
      results.push(await runContracts(reader, row, drafts, { revision: reference.revision, suite }));
    }
    finish();
    const total = Number(now() - start);
    sample = { arm, total, ...stats, overflow };
    assert.deepEqual(results, expected, "Changed checks or tree in a split run");
    return sample;
  } catch (error) {
    // Keep an interrupted execution out of the accepted rounds, even when
    // a previous group already produced a complete set of observations.
    sample ??= { arm, total: Number(now() - start), ...stats, overflow };
    progress.rejected = { sample, results, completedGroups: results.length };
    throw error;
  }
}

async function measure(f, spec, progress) {
  progress.phase = "reference";
  const { reference, drafts, row } = await prepareLimitCase(f, spec);
  progress.reference = reference;
  verifyReference(spec, reference);
  const expressions = Object.entries(spec.suite.expressions);
  const groups = [expressions.slice(0, 4), expressions.slice(4)].map((part) => ({
    entries: spec.suite.entries, expressions: Object.fromEntries(part)
  }));
  const expected = groups.map((suite) => expectedRuns(reference, Object.keys(suite.expressions)));
  const rounds = [];
  Object.assign(progress, { phase: "warm-up", rounds });

  const trial = { reference, drafts, row, groups, expected };
  const run = (arm) => runLimitArm(f, trial, arm, progress);
  for (const arm of arms) await run(arm);
  progress.phase = "measurement";
  for (const order of orders) {
    const round = [];
    rounds.push(round);
    for (const arm of order) round.push(await run(arm));
  }
  return { id: spec.id, reference, rounds };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, order] = process.argv.slice(2);
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const cases = limitCases();
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, results: [] };
  for (const spec of order === "forward" ? cases : cases.reverse()) {
    const ok = await captureProject(session, spec.id, (progress) =>
      inRepository(resolve(directory), spec.fixture, (f) => measure(f, spec, progress)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}
