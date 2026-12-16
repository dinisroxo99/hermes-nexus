import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import * as contract from "../src/lib/workflow-stage-contract.js";

const contextPath = "icm/01-plan/CONTEXT.md";
const conflictingAncestor = "icm/01-PLAN/other.md";
const binding = { id: "plan", contextPath };
const doc = { path: contextPath, title: "Plan", kind: "context" };
const text = "---\nstage: plan\nrequiredInputs: [tests, design]\n---\n";
const hash = (value) => createHash("sha256").update(value).digest("hex");
const file = { text, sha256: hash(text) };

function observe(indexed, files, stage = binding) {
  return contract.observedStage(stage, { indexed, byPath: new Map(files) }, {});
}

test("legacy stage observation retains its exports, declaration order and selected content hash", () => {
  assert.deepEqual(Object.keys(contract), ["checkStageTransition", "observedStage"]);
  const result = observe([doc], [[contextPath, file]]);
  assert.deepEqual(result, { sha256: file.sha256, required: ["design", "tests"] });
  assert.deepEqual(Object.keys(result), ["sha256", "required"]);
  assert.deepEqual(observe([doc], [[contextPath, file]], { ...binding, id: "other" }), {
    sha256: file.sha256, status: "unknown", reason: "stage_mismatch"
  });
});

test("legacy suspicion order precedes interpreting already observed stage bytes", () => {
  const availableButAmbiguous = [[contextPath, file], [conflictingAncestor, file]];
  assert.deepEqual(observe([doc], availableButAmbiguous, { id: "plan" }), { reason: "missing_binding" });
  assert.deepEqual(observe([doc, doc], [[conflictingAncestor, file]]), { reason: "ambiguous_document" });
  assert.deepEqual(observe([doc], [[conflictingAncestor, file]]), { reason: "not_observed" });
  const overlong = { ...doc, title: "x".repeat(1025) };
  assert.deepEqual(observe([overlong], availableButAmbiguous), { reason: "not_observed" });
  assert.deepEqual(observe([doc], availableButAmbiguous), { reason: "ambiguous_path" });
});
