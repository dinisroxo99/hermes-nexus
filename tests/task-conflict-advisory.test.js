import assert from "node:assert/strict";
import test from "node:test";
import { sharedPathAdvisory } from "../src/lib/shared-path-advisory.js";

const comparison = {
  status: "not_evaluated", reasons: ["scope_rejected"], severity: null, overlaps: [], revalidation: { required: true }
};

function side(id, paths = ["src/file.js"]) {
  const worktree = { rootId: "test", relativePath: id };
  const expectedRevision = { status: "available", isLinkedWorktree: true, dirty: false,
    commitSha: "c".repeat(40), repositoryId: "d".repeat(64), worktreeId: id.repeat(64), branch: id };
  const request = { task: { id, paths, symbols: [] }, projectId: "PrJ_Conflicts", worktree, expectedRevision };
  const scope = { status: "rejected", reasons: [{ stage: "binding", code: "scope_budget_exceeded" }] };
  const impact = {
    schemaVersion: 1, analysisVersion: "impact-v2", projectId: request.projectId,
    project: { ...worktree }, revision: { ...expectedRevision }, snapshotToken: id.repeat(64),
    targets: paths.map((path) => ({ originPath: path, targetSource: { path, hash: "e".repeat(64) } }))
  };
  return { request, evidence: { scope, impact, impactForPaths: () => impact } };
}

test("unobserved paths need a collection limit and stay unverified", () => {
  const a = side("a");
  const b = side("b");
  b.evidence.scope = { status: "not_evaluated", stale: { state: "bound" },
    reasons: [{ stage: "evaluation", code: "impact_not_evaluated" }] };
  b.evidence.impact.targets[0].targetSource = null;
  assert.equal(sharedPathAdvisory(comparison, a, b), null);
  b.evidence.impact.completeness = { source: ["source_limit"] };
  const result = sharedPathAdvisory(comparison, a, b);
  assert.deepEqual(result.paths, [{ path: "src/file.js", observedOnBoth: false }]);
  assert.deepEqual(sharedPathAdvisory(comparison, b, a), result);
  b.evidence.impact.targets[0].targetSource = { path: "other.js", hash: "e".repeat(64) };
  assert.equal(sharedPathAdvisory(comparison, a, b), null);
});

test("only exact permitted paths survive, with stable order and bounded output", () => {
  const common = Array.from({ length: 19 }, (_, i) => "src/file-" + i + ".js");
  const excluded = [".env", "src/sk-" + "X".repeat(32) + ".js", "../file", "node_modules/private.js"];
  const a = side("a", [...common, ...excluded, "src/Unshared.js"]);
  const b = side("b", [...common, ...excluded, "src/unshared.js"].reverse());
  const result = sharedPathAdvisory(comparison, a, b);
  assert.deepEqual(result.paths.map((row) => row.path), common.sort().slice(0, 16));
  assert.equal(result.totalPaths, 19);
  assert.equal(result.truncated, true);
  assert.deepEqual(sharedPathAdvisory(comparison, b, a), result);
});

test("an unexpected comparison, intent, binding or observation cannot trigger re-observation", () => {
  const a = side("a");
  a.evidence.impactForPaths = () => assert.fail("unexpected read");
  for (const change of [
    (s) => { s.request.task.id = "a"; },
    (s) => { s.request.task.symbols = ["parse"]; },
    (s) => { s.request.operationIntent = { kind: "delete" }; },
    (s) => { s.request.projectId = s.evidence.impact.projectId = "PrJ_Elsewhere"; },
    (s) => { s.request.expectedRevision.repositoryId = s.evidence.impact.revision.repositoryId = "e".repeat(64); },
    (s) => { s.request.expectedRevision.dirty = s.evidence.impact.revision.dirty = true; },
    (s) => { s.request.expectedRevision.isLinkedWorktree = s.evidence.impact.revision.isLinkedWorktree = false; },
    (s) => { s.evidence.scope.status = "stale"; },
    (s) => { s.evidence.scope.reasons[0].code = "revision_binding_mismatch"; },
    (s) => { s.evidence.scope.reasons[0].stage = "evidence"; },
    (s) => { s.evidence.impact.targets[0].originPath = "src/other.js"; },
    (s) => { s.evidence.impact.project.relativePath = "other"; },
    (s) => { s.evidence.impact.revision.commitSha = "1".repeat(40); },
    (s) => { s.evidence.impact.snapshotToken = "a".repeat(64); },
    (s) => { s.evidence.impact.snapshotToken = ""; }
  ]) {
    const b = side("b");
    change(b);
    assert.equal(sharedPathAdvisory(comparison, a, b), null, String(change));
  }
  for (const fields of [{ reasons: ["scope_rejected", "unsupported_scope"] }, { status: "incomplete" },
    { reasons: [] }, { severity: "warning" }, { overlaps: [{}] }, { revalidation: { required: false } }]) {
    assert.equal(sharedPathAdvisory({ ...comparison, ...fields }, a, side("b")), null);
  }
});

test("one checkout must have a single consistent snapshot and revision", () => {
  const a = side("a");
  const b = side("a");
  b.request.task.id = "b";
  assert.equal(sharedPathAdvisory(comparison, a, b).totalPaths, 1);
  b.evidence.impact.snapshotToken = "c".repeat(64);
  assert.equal(sharedPathAdvisory(comparison, a, b), null);
});
