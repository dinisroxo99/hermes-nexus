import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { inRepository } from "./conflict-git.mjs";
import { captureProject } from "./measure-contract-blobs.mjs";
import { padBase, shape } from "./measure-contract-limits.mjs";
import { measureSequences } from "./measure-path-reuse.mjs";
import { policyCases, schedule, verifyTrees } from "./tree-policy-cases.mjs";

// Untimed oracle for the pinned SHA-1 repositories. Verify the original
// encoding before projecting out the one known padding subtree.
function hashTree(entries) {
  const body = Buffer.concat(entries.flatMap(({ mode, name, oid }) =>
    [Buffer.from(mode + " " + name + "\0"), Buffer.from(oid, "hex")]));
  return createHash("sha1").update("tree " + body.length + "\0").update(body).digest("hex");
}

function entries(f, dir, oid) {
  const raw = f.git(["ls-tree", "-z", oid], dir);
  assert.ok(raw.endsWith("\0"));
  const records = raw.slice(0, -1).split("\0").map((record) => {
    const [, mode, id, name] = /^(\d{6}) (?:blob|tree|commit) ([a-f0-9]{40})\t(.+)$/.exec(record);
    return { mode: mode.replace(/^0/, ""), oid: id, name };
  });
  assert.equal(hashTree(records), oid);
  return records;
}

export function stripPadding(f, dir, tree, prefix, paddingId) {
  const top = entries(f, dir, tree);
  const source = top.find((entry) => entry.name === prefix && entry.mode === "40000");
  assert.ok(source);
  const children = entries(f, dir, source.oid);
  const pad = children.find((entry) => entry.name === "limit");
  assert.deepEqual(pad, { name: "limit", mode: "40000", oid: paddingId });
  source.oid = hashTree(children.filter((entry) => entry !== pad));
  return hashTree(top);
}

export async function collectPolicy(f, item, progress, plan = schedule) {
  const { spec, padded, revision, limit, control, id } = item;
  const { prefix } = limit;
  let paddingId;
  if (padded) {
    const prepared = padBase(f, limit);
    assert.deepEqual(prepared, { revision, parent: spec.revision, original: control.original, added: control.added });
    paddingId = f.git(["rev-parse", revision + ":" + prefix + "/limit"]);
  }
  spec.revision = revision;
  const visits = [];
  progress.visits = visits;
  function verifyFixture(prepared, references) {
    const ordered = schedule.indices.map((i) => references[i]);
    for (const i of schedule.indices) {
      const { dir, other } = prepared[i].trial.drafts;
      const dirs = { base: f.repo, left: other, right: dir, forward: other, reverse: dir };
      const stages = {};
      visits.push(stages);
      for (const [stage, { tree }] of Object.entries(references[i].runs)) {
        const cwd = dirs[stage];
        const original = padded ? stripPadding(f, cwd, tree, prefix, paddingId) : tree;
        stages[stage] = { tree, original, shape: shape(f, cwd, tree, prefix) };
      }
    }
    verifyTrees(item, ordered, visits);
  }
  const result = await measureSequences(f, spec, progress, { ...plan, verifyFixture });
  return { ...result, id, visits, cloneBytes: Buffer.byteLength(JSON.stringify(f.repo)) };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, order] = process.argv.slice(2);
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, results: [] };
  const cases = policyCases();
  for (const item of order === "forward" ? cases : cases.reverse()) {
    const ok = await captureProject(session, item.id, (progress) =>
      inRepository(resolve(directory), item.spec, (f) => collectPolicy(f, item, progress)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}
