import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { taskContextFixture } from "./helpers/task-context-fixture.js";
import { normalizeTaskContextRequest } from "../src/lib/task-context-policy.js";
import { selectTaskContext } from "../src/lib/task-context-selection.js";
import { buildProjectTaskContext } from "../src/lib/task-context.js";

const workflowStage = { id: "implementation", contextPath: "icm/02-implementation/CONTEXT.md" };
const request = { projectId: "PrJ_Context", task: { title: "Fix One", paths: ["src/one.ts"] } };
const stageText = "# Implement\nUse the reviewed specification.\n";

test("an explicit stage selects only its indexed contract independently of workspace scope", (t) => {
  const f = taskContextFixture(t);
  f.write(workflowStage.contextPath, stageText);
  f.write("icm/03-review/CONTEXT.md", "# Review\n");
  f.write("icm/AGENT.md", [
    "---", "schemaVersion: 1", "workspace:", "  id: workflow", "executor:", "  required: reviewer",
    "scope:", "  include:", "    - icm/**", "---", ""
  ].join("\n"));
  f.commit();
  const plain = buildProjectTaskContext(request, f.options);
  assert.equal(plain.sections.documents.workflowStage, undefined);
  assert.deepEqual(plain.sections.documents.items.map((d) => d.path), ["PROJECT.md"]);

  const withStage = { ...request, workflowStage };
  const pack = buildProjectTaskContext(withStage, f.options);
  assert.deepEqual(pack, buildProjectTaskContext(withStage, f.options));
  assert.notEqual(pack.contextPackId, plain.contextPackId);
  for (const key of ["task", "files", "workspaces", "constraints", "symbols", "references", "tests"]) {
    assert.deepEqual(pack.sections[key], plain.sections[key]);
  }
  const docs = pack.sections.documents;
  assert.deepEqual(docs.workflowStage, {
    ...workflowStage, declaredOnly: true, trust: "untrusted_request_text", sourceStatus: "indexed"
  });
  assert.deepEqual(docs.items.map((d) => d.path), [workflowStage.contextPath, "PROJECT.md"]);
  assert.equal(docs.items[0].excerpt, undefined);
  assert.deepEqual(docs.items[0].provenance, {
    trust: "untrusted_repository_text", reason: "requested_workflow_stage",
    source: { path: workflowStage.contextPath, sha256: createHash("sha256").update(stageText).digest("hex") }
  });
  const limited = buildProjectTaskContext({ ...withStage, includeExcerpts: true, limits: { documents: 1 } }, f.options);
  assert.equal(limited.sections.documents.items[0].excerpt.text, stageText);
  assert.equal(limited.sections.documents.truncated, true);
  assert.equal(limited.observation.incomplete, true);
});

test("normalizing a complete CRLF stage excerpt preserves its coverage", (t) => {
  const f = taskContextFixture(t);
  f.write(workflowStage.contextPath, stageText.replaceAll("\n", "\r\n"));
  f.commit();
  const pack = buildProjectTaskContext({ ...request, workflowStage, includeExcerpts: true }, f.options);
  const documents = pack.sections.documents;
  assert.equal(documents.items[0].excerpt.text, stageText);
  assert.equal(documents.items[0].excerpt.truncated, false);
  assert.equal(documents.status, "available");
});

test("stage input rejects malformed metadata and unsafe or noncanonical document paths", () => {
  const paths = [
    "../CONTEXT.md", "icm/../CONTEXT.md", "./CONTEXT.md", "/CONTEXT.md", "icm\\CONTEXT.md",
    "C:/code/CONTEXT.md", ".git/CONTEXT.md", ".env/CONTEXT.md", "icm/AGENT.md", "icm/context.md",
    "x".repeat(1024) + "/CONTEXT.md", "icm/CONTEXT.md\n"
  ];
  const invalid = [null, [], {}, { ...workflowStage, profile: "admin" }, { ...workflowStage, id: "a".repeat(65) },
    { ...workflowStage, id: "run me" }, ...paths.map((contextPath) => ({ ...workflowStage, contextPath }))];
  for (const value of invalid) {
    assert.throws(() => buildProjectTaskContext({ ...request, workflowStage: value }), {
      code: "invalid_task_context_request"
    });
  }
  assert.throws(() => normalizeTaskContextRequest({ ...request, task: { ...request.task, workflowStage } }),
    { code: "invalid_task_context_request" });
});

test("a missing or ambiguous stage stays partial even with diagnostics suppressed", (t) => {
  const f = taskContextFixture(t);
  const input = { ...request, workflowStage, limits: { diagnostics: 0 } };
  const missing = buildProjectTaskContext(input, f.options);
  assert.equal(missing.sections.documents.workflowStage.sourceStatus, "unavailable");
  assert.equal(missing.sections.documents.status, "partial");
  assert.equal(missing.observation.incomplete, true);
  assert.equal(missing.sections.diagnostics.items.length, 0);

  const duplicate = { path: workflowStage.contextPath, kind: "context", title: "Implement" };
  const sections = selectTaskContext(normalizeTaskContextRequest(input), {
    sourceFiles: [{ path: workflowStage.contextPath, text: stageText }],
    icm: { documents: [duplicate, { ...duplicate, title: "Other" }] }
  });
  assert.equal(sections.documents.workflowStage.sourceStatus, "ambiguous");
  assert.equal(sections.documents.status, "partial");
  assert.deepEqual(sections.documents.items, []);
});

test("stage excerpts and document limits expose incomplete coverage", (t) => {
  const f = taskContextFixture(t);
  f.write(workflowStage.contextPath, "# Implement\n" + "step\n".repeat(15));
  f.commit();
  const input = { ...request, workflowStage, includeExcerpts: true };
  const excerpt = buildProjectTaskContext(input, f.options);
  assert.equal(excerpt.sections.documents.items[0].excerpt.truncated, true);
  assert.equal(excerpt.sections.documents.status, "partial");
  assert.equal(excerpt.observation.incomplete, true);
  const omitted = buildProjectTaskContext({ ...input, limits: { documents: 0, diagnostics: 0 } }, f.options);
  assert.equal(omitted.sections.documents.workflowStage.sourceStatus, "indexed");
  assert.equal(omitted.sections.documents.truncated, true);
  assert.deepEqual(omitted.sections.documents.items, []);
  assert.equal(omitted.observation.incomplete, true);
});

function largeStageFixture(t) {
  const f = taskContextFixture(t);
  f.write(workflowStage.contextPath, stageText);
  const reviewers = Array.from({ length: 20 }, (_, i) => "  - reviewer-" + "x".repeat(80) + "-" + i);
  for (let i = 0; i < 10; i++) {
    f.write(`area-${i}/AGENT.md`, [
      "---", "schemaVersion: 1", "workspace:", `  id: area-${i}`, "executor:", "  required: implementer",
      "reviewers:", ...reviewers, "scope:", "  include:", "    - src/**", "---", ""
    ].join("\n"));
  }
  f.commit();
  return f;
}

test("pack byte trimming preserves stage identity and reports document omission", (t) => {
  const f = largeStageFixture(t);
  const pack = buildProjectTaskContext({ ...request, workflowStage, includeExecutionHints: true,
    limits: { maxBytes: 16_384, diagnostics: 0 } }, f.options);
  assert.ok(Buffer.byteLength(JSON.stringify(pack)) <= pack.limits.maxBytes);
  assert.equal(pack.sections.documents.workflowStage.sourceStatus, "indexed");
  assert.equal(pack.sections.documents.status, "omitted");
  assert.equal(pack.sections.documents.truncated, true);
  assert.deepEqual(pack.sections.documents.items, []);
  assert.equal(pack.observation.incomplete, true);
  f.write(workflowStage.contextPath, "---\nstage: implementation\nrequiredInputs: [design]\n---\n" + stageText);
  f.commit();
  const checked = { ...request, workflowStage: { ...workflowStage, suppliedInputs: ["design"] },
    includeExecutionHints: true };
  const full = buildProjectTaskContext(checked, f.options);
  assert.equal(full.sections.documents.items[0].inputCheck.status, "covered");
  const trimmed = buildProjectTaskContext({ ...checked, limits: { maxBytes: 16_384, diagnostics: 0 } }, f.options);
  assert.equal(trimmed.sections.documents.status, "omitted");
  assert.equal(trimmed.observation.incomplete, true);
  assert.doesNotMatch(JSON.stringify(trimmed), /"inputCheck"/);
  const reference = { name: "design", path: "src/one.ts", sha256: "0".repeat(64) };
  const bound = { ...checked, workflowStage: { ...checked.workflowStage, inputReferences: [reference] } };
  const retained = buildProjectTaskContext(bound, f.options);
  assert.equal(retained.sections.documents.items[0].inputCheck.references[0].status, "mismatch");
  const omitted = buildProjectTaskContext({ ...bound, limits: { maxBytes: 16_384, diagnostics: 0 } }, f.options);
  assert.equal(omitted.sections.documents.status, "omitted");
  assert.doesNotMatch(JSON.stringify(omitted), /"inputCheck"|"mismatch"/);
  f.write(workflowStage.contextPath, "---\nstage: implementation\nrequiredInputs: []\ndependsOn: [implementation]\n---\n");
  f.commit();
  const graph = { ...checked, workflowStage: { ...workflowStage, dependencyStages: [] } };
  const documents = buildProjectTaskContext(graph, f.options).sections.documents;
  assert.equal(documents.items[0].dependencyCheck.status, "cycle");
  const reduced = buildProjectTaskContext({ ...graph, limits: { maxBytes: 16_384, diagnostics: 0 } }, f.options);
  assert.equal(reduced.sections.documents.status, "omitted");
  assert.doesNotMatch(JSON.stringify(reduced), /"dependencyCheck"|"cycle"/);
});

test("byte trimming removes the transition with its source document", (t) => {
  const f = largeStageFixture(t);
  const targets = "nextStages: [implementation]\npreviousStages: [implementation]\n";
  f.write(workflowStage.contextPath, "---\nstage: implementation\nrequiredInputs: []\n" + targets + "---\n");
  f.commit();
  const pair = { ...request, includeExecutionHints: true, workflowStage: {
    ...workflowStage, proposedTransition: workflowStage
  } };
  assert.equal(buildProjectTaskContext(pair, f.options).sections.documents.items[0].transitionCheck.status, "declared");
  const compact = buildProjectTaskContext({ ...pair, limits: { maxBytes: 16_384, diagnostics: 0 } }, f.options);
  assert.equal(compact.sections.documents.status, "omitted");
  assert.doesNotMatch(JSON.stringify(compact), /"transitionCheck"/);
});
