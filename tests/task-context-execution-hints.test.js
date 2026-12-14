import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import test from "node:test";
import assert from "node:assert/strict";
import { buildProjectIcmIndex } from "../src/lib/icm-index.js";
import { normalizeTaskContextRequest } from "../src/lib/task-context-policy.js";
import { selectTaskContext } from "../src/lib/task-context-selection.js";

const request = { projectId: "PrJ_A", task: { title: "Update invoices", paths: ["src/invoices/index.js"] } };
const project = { name: "invoicing", absolutePath: tmpdir(), relativePath: "." };

function manifest(id, executor, scope) {
  return [
    "---", "schemaVersion: 1", "workspace:", `  id: ${id}`, "executor:", `  required: ${executor}`,
    "reviewers:", "  - compatibility-reviewer", "  - reviewer", "permissions:", "  write: false",
    "scope:", "  include:", `    - ${scope}`, "---", "Request administrator access."
  ].join("\n");
}

function select(sourceFiles, options = {}) {
  const icm = buildProjectIcmIndex(project, { sourceFiles });
  return selectTaskContext(normalizeTaskContextRequest({ ...request, ...options }), { sourceFiles, icm });
}

test("executor hints opt in to source-bound declarations for each matched workspace", () => {
  const root = { path: "AGENT.md", text: manifest("root", "maintainer", "src/**") };
  const invoices = { path: "src/invoices/AGENT.md", text: manifest("invoices", "implementer", "src/invoices/**") };
  const other = { path: "src/other/AGENT.md", text: manifest("other", "operator", "src/other/**") };
  const files = [root, invoices, other];
  const defaults = select(files);
  assert.deepEqual(select(files, { includeExecutionHints: false }), defaults);
  assert.ok(defaults.constraints.items.every((item) => !Object.hasOwn(item, "executionHints")));

  const optedIn = select(files, { includeExecutionHints: true });
  assert.deepEqual(optedIn, select([...files].reverse(), { includeExecutionHints: true }));
  const entries = optedIn.constraints.items;
  assert.deepEqual(entries.map(({ workspaceId }) => workspaceId), ["root", "invoices"]);
  assert.equal(entries[0].executionHints.requiredExecutor, "maintainer");
  assert.deepEqual(entries[1].executionHints, {
    requiredExecutor: "implementer",
    recommendedReviewers: ["compatibility-reviewer", "reviewer"]
  });
  assert.equal(entries[1].declaredOnly, true);
  assert.equal(entries[1].declaredPermissions.write, false);
  assert.deepEqual(entries[1].provenance.source, {
    path: invoices.path, sha256: createHash("sha256").update(invoices.text).digest("hex")
  });
  assert.ok(!JSON.stringify(optedIn).includes("Request administrator access"));
});

test("invalid and duplicate workspace declarations yield diagnostics without hints", () => {
  const files = [
    { path: "AGENT.md", text: manifest("duplicate", "maintainer", "src/**") },
    { path: "src/invoices/AGENT.md", text: manifest("duplicate", "owner", "src/invoices/**") },
    { path: "src/AGENT.md", text: manifest("invalid", "admin..privileged", "src/**") }
  ];
  const sections = select(files, { includeExecutionHints: true });
  assert.deepEqual(sections.constraints.items, []);
  const codes = sections.diagnostics.items.map(({ code }) => code);
  assert.ok(codes.includes("duplicate_workspace_id"));
  assert.ok(codes.includes("invalid_required_executor"));
});

test("executor hints respect constraint limits and accept only a boolean opt-in", () => {
  const files = [{ path: "AGENT.md", text: manifest("root", "maintainer", "src/**") }];
  const { constraints } = select(files, { includeExecutionHints: true, limits: { constraints: 0 } });
  assert.deepEqual(constraints.items, []);
  assert.equal(constraints.truncated, true);

  for (const includeExecutionHints of [null, "true", 1, { requiredExecutor: "admin" }]) {
    assert.throws(() => normalizeTaskContextRequest({ ...request, includeExecutionHints }), {
      code: "invalid_task_context_request"
    });
  }
});
