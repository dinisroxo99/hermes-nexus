// Compare explicit input names on controlled stage documents in two disposable, pinned checkouts.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildProjectTaskContext } from "../../src/lib/task-context.js";

const projectId = "PrJ_Stage";
const contextPath = "00-review/CONTEXT.md";
const declaration = "---\nstage: review\nrequiredInputs: [target, caller, target-test, caller-test]\n---\n# Review\n";
const digest = (data) => createHash("sha256").update(data).digest("hex");

// These expected names are independent of the production parser. A null expectation requires abstention.
const cases = [
  { id: "absent", supplied: [], expected: null, document: null, reason: "unavailable" },
  { id: "none", supplied: [], expected: ["caller", "caller-test", "target", "target-test"] },
  { id: "sources", supplied: ["target", "caller"], expected: ["caller-test", "target-test"] },
  { id: "one-test", supplied: ["target-test", "target", "caller"], expected: ["caller-test"] },
  { id: "all", supplied: ["caller-test", "target-test", "target", "caller"], expected: [] },
  { id: "empty", supplied: [], expected: [], document: declaration.replace(/\[.*\]/, "[]") },
  { id: "prose", supplied: [], expected: null, document: "# Review\nRead the tests.\n", reason: "no_declaration" },
  { id: "ambiguous", supplied: [], expected: null, reason: "invalid_declaration",
    document: declaration.replace("stage:", "requiredInputs: []\nstage:") },
  { id: "wrong-stage", supplied: [], expected: null, reason: "stage_mismatch",
    document: declaration.replace("review", "implement") },
  { id: "truncated", supplied: [], expected: null, reason: "truncated_excerpt",
    document: declaration + "Step\n".repeat(12), includeExcerpts: true },
  { id: "omitted", supplied: [], expected: null, reason: "omitted", documents: 0 }
];

function git(directory, ...args) {
  return execFileSync("git", ["--no-replace-objects", ...args], {
    cwd: directory, encoding: "utf8", env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_ALLOW_PROTOCOL: "file" }
  }).trim();
}

export function checkoutStageFixture(root, projects, task) {
  const { revision, project, target, caller, tests } = task;
  const dir = join(root, "copy");
  git(root, "clone", "--no-local", "--no-checkout", "--quiet", join(projects, project), dir);
  git(dir, "checkout", "--detach", "--quiet", revision);
  assert.equal(git(dir, "rev-parse", "HEAD"), revision);
  assert.equal(git(dir, "status", "--porcelain"), "");
  const inputs = { target, caller, "target-test": tests[0], "caller-test": tests[1] };
  const bindings = {};
  for (const [name, path] of Object.entries(inputs)) {
    assert.equal(git(dir, "cat-file", "-t", revision + ":" + path), "blob");
    bindings[name] = { path, sha256: digest(readFileSync(join(dir, path))) };
  }
  mkdirSync(join(dir, "00-review"));
  const manualProjectsFile = join(root, "projects.json");
  const entry = { projectId, name: project, rootId: "study", relativePath: "copy" };
  writeFileSync(manualProjectsFile, JSON.stringify([entry]));
  const registry = { roots: [{ id: "study", path: root }], manualProjectsFile,
    discoveredProjectsFile: join(root, "discovered.json") };
  return { dir, bindings, registry, task: { title: "Review " + task.id, paths: [target, caller] } };
}

function observe(fixture, row) {
  const document = row.document === undefined ? declaration : row.document;
  if (document !== null) writeFileSync(join(fixture.dir, contextPath), document);
  for (const name of row.supplied) assert.ok(Object.hasOwn(fixture.bindings, name));
  const stage = { id: "review", contextPath };
  const request = { projectId, task: fixture.task, includeExcerpts: row.includeExcerpts ?? false,
    limits: { diagnostics: 0, documents: row.documents ?? 1 } };
  const pack = (workflowStage) => buildProjectTaskContext({ ...request, workflowStage }, { registry: fixture.registry });
  const control = pack(stage);
  const treatment = pack({ ...stage, suppliedInputs: row.supplied });
  const docs = treatment.sections.documents;
  const item = docs.items.find((entry) => entry.path === contextPath);
  const result = item?.inputCheck;
  const baseline = control.sections.documents.items.find((entry) => entry.path === contextPath)?.inputCheck;
  assert.equal(baseline, undefined);
  for (const key of ["task", "files", "tests", "workspaces", "constraints", "policy"]) {
    assert.deepEqual(treatment.sections[key], control.sections[key]);
  }
  if (item) assert.equal(item.provenance.source.sha256, digest(document));
  if (row.documents === 0) assert.ok(docs.truncated && docs.workflowStage.sourceStatus === "indexed");
  const status = result?.status ?? "unknown";
  const reason = result?.reason ?? (!item && docs.truncated ? "omitted" : docs.workflowStage.sourceStatus);
  if (row.expected === null) {
    assert.equal(status, "unknown", row.id);
    assert.equal(reason, row.reason, row.id);
    assert.equal(result?.missing, undefined);
  } else {
    assert.equal(status, row.expected.length ? "missing" : "covered", row.id);
  }
  if (status !== "covered") assert.equal(treatment.observation.incomplete, true);
  return { id: row.id, supplied: row.supplied, expected: row.expected, status,
    ...(status === "unknown" ? { reason } : { missing: result.missing }),
    addedBytes: Buffer.byteLength(JSON.stringify(treatment)) - Buffer.byteLength(JSON.stringify(control)) };
}

export function score(rows) {
  let falsePositives = 0, omissions = 0, expectedMissing = 0, abstentions = 0;
  for (const row of rows) {
    if (row.status === "unknown") abstentions++;
    const expected = row.expected ?? [];
    const reported = row.missing ?? [];
    expectedMissing += expected.length;
    falsePositives += reported.filter((name) => !expected.includes(name)).length;
    omissions += expected.filter((name) => !reported.includes(name)).length;
  }
  return { cases: rows.length, expectedMissing, falsePositives, omissions, abstentions };
}

function evaluate(projects, task) {
  const root = mkdtempSync(join(tmpdir(), "stage-inputs-"));
  try {
    const fixture = checkoutStageFixture(root, projects, task);
    const rows = cases.map((row) => observe(fixture, row));
    const summary = score(rows);
    assert.equal(summary.falsePositives + summary.omissions, 0);
    for (const row of rows) assert.deepEqual(row.missing ?? null, row.expected);
    return { project: task.project, revision: task.revision, inputs: fixture.bindings,
      control: score(rows.map(({ expected }) => ({ expected, status: "unknown" }))), summary, rows };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass a directory containing d3-array and ramda Git checkouts");
  const manifest = readFileSync(new URL("./example-cases.json", import.meta.url));
  const projects = resolve(process.argv[2]);
  const { tasks } = JSON.parse(manifest);
  assert.deepEqual(tasks.map((task) => task.project), ["d3-array", "ramda"]);
  const results = tasks.map((task) => evaluate(projects, task));
  console.log(JSON.stringify({ version: 1, casesSha256: digest(manifest), results }, null, 2));
}
