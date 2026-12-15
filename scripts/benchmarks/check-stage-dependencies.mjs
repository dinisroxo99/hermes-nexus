// Compare paired context packs for explicit, controlled graphs on the original pinned input fixtures.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildProjectTaskContext } from "../../src/lib/task-context.js";
import { checkoutStageFixture } from "./check-stage-inputs.mjs";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const stage = { id: "review", contextPath: "00-review/CONTEXT.md" };
const binding = (id) => id === stage.id ? stage : { id, contextPath: "00-review/" + id + "/CONTEXT.md" };
const header = (id, edges) => [
  "---", "stage: " + id, "requiredInputs: []", "dependsOn: [" + edges.join(", ") + "]", "---", "# Stage", ""
].join("\n");
const back = header("prepare", ["review"]);
const nested = ["prepare", "verify", "prepare"];

// The expected witnesses and reasons are fixed independently of the parser and traversal.
// Every row replaces all four documents. The case-sensitive directory collision is introduced last.
const cases = [
  { id: "leaf", review: [], prepare: ["prepare"], expected: "acyclic", nodes: ["review"] },
  { id: "diamond", review: ["verify", "prepare"], prepare: ["plan"], verify: ["plan"],
    expected: "acyclic", nodes: ["plan", "prepare", "review", "verify"] },
  { id: "self", review: ["review"], expected: "cycle", cycle: ["review", "review"], nodes: ["review"] },
  { id: "nested", review: ["prepare"], prepare: ["verify"], verify: ["prepare"], expected: "cycle",
    cycle: nested, nodes: ["prepare", "review", "verify"] },
  { id: "mixed", review: ["absent", "prepare"], prepare: ["verify"], verify: ["prepare"], expected: "cycle",
    cycle: nested, nodes: ["prepare", "review", "verify"], issue: ["absent", "missing_binding"] },
  { id: "unbound", review: ["prepare"], prepare: back, unbound: true, issue: ["prepare", "missing_binding"] },
  { id: "unobserved", review: ["absent"], missing: true, issue: ["absent", "not_observed"] },
  { id: "legacy", review: ["prepare"], prepare: back.replace("dependsOn: [review]\n", ""),
    issue: ["prepare", "missing_dependencies"] },
  { id: "wrong-stage", review: ["prepare"], prepare: header("plan", ["review"]), issue: ["prepare", "stage_mismatch"] },
  { id: "duplicate", review: ["prepare"], prepare: back.replace("stage:", "dependsOn: []\nstage:"),
    issue: ["prepare", "invalid_declaration"] },
  { id: "truncated", review: header("review", ["review"]) + "step\n".repeat(12), excerpts: true,
    nodes: [], issue: ["review", "truncated_excerpt"] },
  { id: "ambiguous", review: ["prepare"], prepare: back, alias: true, issue: ["prepare", "ambiguous_path"] }
];

function install(dir, row) {
  const sources = {};
  const write = (path, data) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  };
  for (const id of ["review", "prepare", "verify", "plan"]) {
    const value = row[id] ?? [];
    const source = Array.isArray(value) ? header(id, value) : value;
    write(binding(id).contextPath, source);
    sources[id] = digest(source);
  }
  if (row.alias) write("00-review/PREPARE/other.md", "# Spelling variant\n");
  const dependencyStages = [binding("plan"), binding("verify")];
  if (!row.unbound) dependencyStages.push(binding("prepare"));
  if (row.missing) dependencyStages.push(binding("absent"));
  return { sources, dependencyStages };
}

function observe({ dir, task, registry }, row, baseline) {
  const { sources, dependencyStages } = install(dir, row);
  const request = { projectId: "PrJ_Stage", task, limits: { diagnostics: 0 }, includeExcerpts: !!row.excerpts };
  const make = (workflowStage) => buildProjectTaskContext({ ...request, workflowStage }, { registry });
  const control = make(stage);
  if (baseline) assert.deepEqual(control, baseline({ ...request, workflowStage: stage }, { registry }));
  const treatment = make({ ...stage, dependencyStages });
  assert.equal(control.sections.documents.items[0].dependencyCheck, undefined);
  assert.equal(treatment.observation.sourceDigest, control.observation.sourceDigest);
  for (const key of ["task", "policy", "files", "tests", "workspaces", "constraints", "symbols", "references"]) {
    assert.deepEqual(treatment.sections[key], control.sections[key]);
  }
  const { dependencyCheck: check } = treatment.sections.documents.items[0];
  const expected = row.expected ?? "unknown";
  assert.equal(check.status, expected, row.id);
  if (expected !== "acyclic") assert.equal(treatment.observation.incomplete, true);
  assert.deepEqual(check.cycle, row.cycle ?? null);
  const issues = row.issue ? [{ id: row.issue[0], reason: row.issue[1] }] : [];
  assert.deepEqual(check.issues, issues);
  assert.equal(check.issueCount, issues.length);
  assert.equal(check.issuesTruncated, false);
  assert.deepEqual(check.evidence.map(({ id }) => id), row.nodes ?? ["review"]);
  for (const node of check.evidence) {
    assert.equal(node.sha256, sources[node.id]);
    assert.deepEqual(node.dependsOn, [...(row[node.id] ?? [])].sort());
  }
  const addedBytes = Buffer.byteLength(JSON.stringify(treatment)) - Buffer.byteLength(JSON.stringify(control));
  return { id: row.id, expected, ...check, addedBytes };
}

function evaluate(projects, task, baseline) {
  const root = mkdtempSync(join(tmpdir(), "stage-dependencies-"));
  try {
    const fixture = checkoutStageFixture(root, projects, task);
    const rows = cases.map((row) => observe(fixture, row, baseline));
    return { project: task.project, revision: task.revision, inputs: fixture.bindings, rows };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

if (process.argv[1] === import.meta.filename) {
  assert.ok([3, 4].includes(process.argv.length), "Pass the projects directory and optionally a trusted Nexus checkout");
  let baseline;
  if (process.argv[3]) {
    const module = pathToFileURL(resolve(process.argv[3], "src/lib/task-context.js"));
    ({ buildProjectTaskContext: baseline } = await import(module.href));
    assert.equal(typeof baseline, "function");
  }
  const manifest = readFileSync(new URL("./example-cases.json", import.meta.url));
  const projects = resolve(process.argv[2]);
  const { tasks } = JSON.parse(manifest);
  assert.deepEqual(tasks.map((task) => task.project), ["d3-array", "ramda"]);
  const results = tasks.map((task) => evaluate(projects, task, baseline));
  console.log(JSON.stringify({ version: 1, casesSha256: digest(manifest), results }, null, 2));
}
