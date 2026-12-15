// Compare bilateral stage declarations without dispatching a workflow or executing upstream project code.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildProjectTaskContext } from "../../src/lib/task-context.js";
import { checkoutStageFixture } from "./check-stage-inputs.mjs";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const review = { id: "review", contextPath: "00-review/CONTEXT.md" };
const verify = { id: "verify", contextPath: "00-review/verify/CONTEXT.md" };
const header = (stage, ...fields) => ["---", "stage: " + stage, "requiredInputs: []", ...fields, "---", "# Stage", ""]
  .join("\n");
const left = header("review", "nextStages: [verify]");
const right = header("verify", "previousStages: [review]");
const loop = header("review", "nextStages: [review]", "previousStages: [review]");

// The first row deliberately lacks a source. The directory spelling collision is installed last.
// The two expected endpoint values are either a Boolean membership decision or a reason for abstention.
const cases = [
  { id: "missing-source", source: null, expected: "unknown", noItem: "unavailable" },
  { id: "mutual", expected: "declared", pair: [true, true] },
  { id: "self", source: loop, target: review, expected: "declared", pair: [true, true] },
  { id: "reverse", reverse: true, expected: "unknown", pair: ["missing_next_stages", "missing_previous_stages"] },
  { id: "source-excludes", source: header("review", "nextStages: [plan]"),
    expected: "contradicted", pair: [false, true] },
  { id: "target-excludes", destination: header("verify", "previousStages: [plan]"),
    expected: "contradicted", pair: [true, false] },
  { id: "both-empty", source: header("review", "nextStages: []"), destination: header("verify", "previousStages: []"),
    expected: "contradicted", pair: [false, false] },
  { id: "missing-list", source: header("review"), expected: "unknown", pair: ["missing_next_stages", true] },
  { id: "partial-denial", source: header("review", "nextStages: []"), destination: header("verify"),
    expected: "unknown", pair: [false, "missing_previous_stages"] },
  { id: "dependency-only", source: header("review", "dependsOn: [verify]"), destination: header("verify", "dependsOn: []"),
    expected: "unknown", pair: ["missing_next_stages", "missing_previous_stages"] },
  { id: "missing-target", target: { ...verify, contextPath: "00-review/absent/CONTEXT.md" },
    expected: "unknown", pair: [true, "not_observed"] },
  { id: "wrong-stage", destination: header("plan", "previousStages: [review]"),
    expected: "unknown", pair: [true, "stage_mismatch"] },
  { id: "duplicate", destination: header("verify", "previousStages: []", "previousStages: [review]"),
    expected: "unknown", pair: [true, "invalid_declaration"] },
  { id: "truncated", source: left + "step\n".repeat(12), excerpts: true,
    expected: "unknown", pair: ["truncated_excerpt", true] },
  { id: "omitted", documents: 0, expected: "unknown", noItem: "omitted" },
  { id: "ambiguous", alias: true, expected: "unknown", pair: [true, "ambiguous_path"] }
];

function install(dir, row) {
  const sources = new Map();
  function write(binding, text) {
    if (text === null) return;
    writeFileSync(join(dir, binding.contextPath), text);
    sources.set(binding.contextPath, digest(text));
  }
  write(review, row.source === undefined ? left : row.source);
  write(verify, row.destination ?? right);
  if (row.alias) {
    mkdirSync(join(dir, "00-review/VERIFY"));
    writeFileSync(join(dir, "00-review/VERIFY/extra.md"), "# Competing directory\n");
  }
  return sources;
}

function readPair(section, row, bindings, sources) {
  const item = section.items.find(({ path }) => path === bindings[0].contextPath);
  if (row.noItem) {
    assert.equal(item, undefined);
    const reason = section.truncated && section.limit === 0 ? "omitted" : section.workflowStage.sourceStatus;
    assert.equal(reason, row.noItem);
    return { status: "unknown", reason };
  }
  const check = item.transitionCheck;
  assert.equal(check.status, row.expected, row.id);
  for (const [i, side] of [check.from, check.to].entries()) {
    assert.equal(side.id, bindings[i].id);
    assert.equal(side.listed ?? side.reason, row.pair[i], row.id);
    assert.notEqual(Object.hasOwn(side, "listed"), Object.hasOwn(side, "reason"));
    if (["not_observed", "ambiguous_path", "truncated_excerpt"].includes(side.reason)) assert.equal(side.sha256, undefined);
    else assert.equal(side.sha256, sources.get(bindings[i].contextPath));
  }
  return check;
}

function observe({ dir, task, registry }, row, baseline) {
  const sources = install(dir, row);
  const from = row.reverse ? verify : review;
  const to = row.reverse ? review : row.target ?? verify;
  const request = { projectId: "PrJ_Stage", task, includeExcerpts: !!row.excerpts,
    limits: { diagnostics: 0, documents: row.documents ?? 1 } };
  const make = (workflowStage) => buildProjectTaskContext({ ...request, workflowStage }, { registry });
  const control = make(from);
  if (baseline) assert.deepEqual(control, baseline({ ...request, workflowStage: from }, { registry }));
  assert.ok(control.sections.documents.items.every((item) => !Object.hasOwn(item, "transitionCheck")));
  const treatment = make({ ...from, proposedTransition: to });
  assert.equal(treatment.observation.sourceDigest, control.observation.sourceDigest);
  for (const key of ["task", "policy", "files", "tests", "workspaces", "constraints", "symbols", "references"]) {
    assert.deepEqual(treatment.sections[key], control.sections[key]);
  }
  const result = readPair(treatment.sections.documents, row, [from, to], sources);
  assert.equal(result.status, row.expected);
  if (result.status !== "declared") assert.equal(treatment.observation.incomplete, true);
  const addedBytes = Buffer.byteLength(JSON.stringify(treatment)) - Buffer.byteLength(JSON.stringify(control));
  return { id: row.id, expected: row.expected, ...result, addedBytes };
}

function evaluate(projects, task, baseline) {
  const root = mkdtempSync(join(tmpdir(), "stage-transitions-"));
  try {
    const fixture = checkoutStageFixture(root, projects, task);
    mkdirSync(join(fixture.dir, "00-review/verify"));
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
