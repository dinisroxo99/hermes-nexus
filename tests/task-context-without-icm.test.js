import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildProjectTaskContext } from "../src/lib/task-context.js";
import { taskContextFixture } from "./helpers/task-context-fixture.js";

const stage = { id: "plan", contextPath: "docs/plan/CONTEXT.md", suppliedInputs: [] };

test("Context retains code evidence when the checkout has no ICM documents", (t) => {
  const f = taskContextFixture(t);
  for (const name of ["AGENT.md", "PROJECT.md"]) rmSync(path.join(f.repo, name));
  f.commit("fixture without ICM documents");
  assert.deepEqual(f.git(["ls-files"]).split("\n"), [
    "package.json", "src/one.ts", "src/unrelated.ts", "tests/one.test.ts", "tsconfig.json"
  ]);

  const independent = buildProjectTaskContext(f.request, f.options);
  const requested = buildProjectTaskContext({ ...f.request, workflowStage: stage }, f.options);
  assert.equal(independent.revision.commitSha, f.git(["rev-parse", "HEAD"]));
  assert.equal(independent.revision.dirty, false);
  assert.equal(independent.observation.cacheReuse, "disabled");
  for (const name of ["documents", "workspaces", "constraints"]) {
    assert.equal(independent.sections[name].status, "empty");
    assert.deepEqual(independent.sections[name].items, []);
  }
  assert.equal(requested.sections.documents.status, "partial");
  assert.deepEqual(requested.sections.documents.items, []);
  assert.equal(requested.sections.documents.workflowStage.sourceStatus, "unavailable");
  assert.deepEqual(requested.revision, independent.revision);
  assert.deepEqual(requested.analysis, independent.analysis);
  for (const name of ["files", "symbols", "references", "tests"]) {
    assert.deepEqual(requested.sections[name], independent.sections[name]);
  }
  const symbol = independent.sections.symbols.items.find(({ name }) => name === "One");
  assert.equal(symbol?.path, "src/one.ts");
  assert.equal(symbol.provenance.trust, "derived_analysis");
  assert.ok(independent.sections.tests.items.some(({ path: file }) => file === "tests/one.test.ts"));
});
