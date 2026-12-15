// Compare a caller's pinned Git blobs with the existing Nexus observation in a disposable checkout.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildProjectTaskContext } from "../../src/lib/task-context.js";

const projectId = "PrJ_References";
const contextPath = "00-review/CONTEXT.md";
const sha = (data) => createHash("sha256").update(data).digest("hex");
const manifest = new URL("./stage-reference-cases.json", import.meta.url);

function git(dir, ...args) {
  return execFileSync("git", ["--no-replace-objects", ...args], {
    cwd: dir, env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_ALLOW_PROTOCOL: "file" }
  });
}

function pinnedInputs(repo, project) {
  const versions = project.releases.map(({ revision, exclusive }) => {
    assert.match(revision, /^[a-f0-9]{40}$/);
    const paths = { first: project.changed[0], second: project.changed[1], stable: project.stable, exclusive };
    const inputs = {};
    for (const [name, path] of Object.entries(paths)) {
      const object = revision + ":" + path;
      assert.equal(git(repo, "cat-file", "-t", object).toString().trim(), "blob");
      inputs[name] = { name, path, sha256: sha(git(repo, "cat-file", "blob", object)) };
    }
    return { revision, inputs };
  });
  const [a, b] = versions;
  for (const name of ["first", "second"]) assert.notEqual(a.inputs[name].sha256, b.inputs[name].sha256);
  assert.equal(a.inputs.stable.sha256, b.inputs.stable.sha256);
  for (const [here, other] of [[a, b], [b, a]]) {
    assert.equal(git(repo, "ls-tree", here.revision, "--", other.inputs.exclusive.path).length, 0);
  }
  return versions;
}

function checkout(root, repo, version) {
  const dir = join(root, "copy");
  git(root, "init", "--quiet", dir);
  git(dir, "fetch", "--quiet", "--no-tags", "--depth=1", repo, version.revision);
  git(dir, "checkout", "--quiet", "--detach", version.revision);
  assert.equal(git(dir, "rev-parse", "HEAD").toString().trim(), version.revision);
  assert.equal(git(dir, "status", "--porcelain").length, 0);
  for (const { path, sha256 } of Object.values(version.inputs)) {
    assert.equal(sha(readFileSync(join(dir, path))), sha256);
  }
  const manualProjectsFile = join(root, "projects.json");
  const registry = { roots: [{ id: "study", path: root }], manualProjectsFile,
    discoveredProjectsFile: join(root, "discovered.json") };
  writeFileSync(manualProjectsFile, JSON.stringify([{ name: "copy", rootId: "study", projectId, relativePath: "copy" }]));
  mkdirSync(join(dir, "00-review"));
  return { dir, registry, task: { title: "Check review inputs", paths: [version.inputs.first.path] } };
}

function observe(fixture, refs, sourceLimits) {
  const { dir, registry, task } = fixture;
  const suppliedInputs = refs.map((r) => r.name).sort();
  const header = ["---", "stage: review", "requiredInputs: [" + suppliedInputs.join(", ") + "]", "---", "# Review"];
  writeFileSync(join(dir, contextPath), header.join("\n") + "\n");
  const stage = { id: "review", contextPath, suppliedInputs };
  const make = (workflowStage) => buildProjectTaskContext({
    projectId, task, workflowStage, limits: { diagnostics: 0 }
  }, { registry, sourceLimits });
  const control = make(stage);
  const observed = make({ ...stage, inputReferences: refs });
  const prior = control.sections.documents.items[0].inputCheck;
  const check = observed.sections.documents.items[0].inputCheck;
  const { references, ...names } = check;
  assert.equal(prior.status, "covered");
  assert.deepEqual(names, prior);
  assert.deepEqual(references.map((r) => r.name), suppliedInputs);
  assert.equal(observed.observation.sourceDigest, control.observation.sourceDigest);
  for (const key of ["task", "policy", "files", "tests", "workspaces", "constraints", "symbols", "references"]) {
    assert.deepEqual(observed.sections[key], control.sections[key]);
  }
  if (references.some((r) => r.status !== "match")) {
    assert.equal(observed.sections.documents.status, "partial");
    assert.equal(observed.observation.incomplete, true);
  }
  return references;
}

function revisionPair(fixture, current, previous) {
  const same = current.revision === previous.revision;
  const checks = observe(fixture, Object.values(previous.inputs));
  for (const { name, status, reason } of checks) {
    if (same || name === "stable") assert.equal(status, "match");
    else if (name === "exclusive") {
      assert.equal(status, "unknown");
      assert.equal(reason, "not_observed");
    } else assert.equal(status, "mismatch");
  }
  return { checkout: current.revision, supplied: previous.revision, checks };
}

function exclusions(fixture, inputs) {
  const { dir } = fixture;
  const stable = inputs.stable;
  const [limited] = observe(fixture, [stable], { maxFileBytes: 160 });
  const link = "00-review/link.js";
  const nested = "00-review/nested";
  symlinkSync(join(dir, stable.path), join(dir, link));
  mkdirSync(join(dir, nested));
  writeFileSync(join(dir, nested, ".git"), "gitdir: unavailable\n");
  writeFileSync(join(dir, nested, "input.js"), "excluded");
  const alias = stable.path.replace(/\.js$/, ".JS");
  writeFileSync(join(dir, alias), "alias", { flag: "wx" });
  const checks = observe(fixture, [
    { ...stable, name: "alias" },
    { ...stable, name: "symlink", path: link },
    { name: "nested", path: nested + "/input.js", sha256: sha("excluded") }
  ]);
  const results = [...checks, { ...limited, name: "byte-limit" }];
  for (const result of results) {
    assert.equal(result.status, "unknown");
    assert.equal(result.reason, result.name === "alias" ? "ambiguous_path" : "not_observed");
  }
  return results;
}

function runProject(projects, project) {
  const repo = join(projects, project.id);
  const versions = pinnedInputs(repo, project);
  const pairs = [];
  let controls;
  for (const version of versions) {
    const root = mkdtempSync(join(tmpdir(), "stage-reference-"));
    try {
      const fixture = checkout(root, repo, version);
      for (const caller of versions) pairs.push(revisionPair(fixture, version, caller));
      if (version === versions[1]) controls = exclusions(fixture, version.inputs);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  }
  return { project: project.id, versions, pairs, controls };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass a directory with both local repositories and both releases per repository");
  const bytes = readFileSync(manifest);
  const { projects } = JSON.parse(bytes);
  const root = resolve(process.argv[2]);
  const results = projects.map((project) => runProject(root, project));
  console.log(JSON.stringify({ version: 1, casesSha256: sha(bytes), results }, null, 2));
}
