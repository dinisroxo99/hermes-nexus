import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTaskContextRequest } from "../src/lib/task-context-policy.js";
import { selectTaskContext } from "../src/lib/task-context-selection.js";

const sha = (text) => createHash("sha256").update(text).digest("hex");
const contextPath = "icm/review/CONTEXT.md";
const stage = { id: "review", contextPath, suppliedInputs: ["tests", "design"] };
const contract = "---\nstage: review\nrequiredInputs: [tests, design]\n---\n";
const doc = { path: contextPath, title: "Review", kind: "context" };
const task = { title: "Review", paths: ["src/module.js"] };
const source = { path: "notes/design.md", text: "Revisão\r\n" };
const spec = { name: "design", path: source.path, sha256: sha(source.text) };
const suite = { name: "tests", path: "checks/plan.md", sha256: sha("expected") };

function request(options) {
  return normalizeTaskContextRequest({ projectId: "PrJ_Context", task, workflowStage: { ...stage, ...options } });
}

function observe(refs, files = [], opts = {}) {
  const input = request({ inputReferences: refs, ...opts.stage });
  const sourceFiles = [{ path: contextPath, text: opts.contract ?? contract }, ...files];
  return selectTaskContext({ ...input, includeExcerpts: !!opts.excerpts }, {
    sourceFiles, icm: { documents: opts.index ?? [doc] }
  }).documents;
}

test("a reference requires a supplied name, canonical allowed path and exact lowercase digest", () => {
  const invalid = [null, {}, "tests", new Array(1), [null], [spec, spec], [{ ...spec, name: "other" }],
    [{ ...spec, sha256: "f".repeat(63) }], [{ ...spec, sha256: "F".repeat(64) }], [{ ...spec, sha256: 42 }],
    [{ ...spec, sha256: spec.sha256 + "\n" }], [{ ...spec, executor: "reviewer" }], [{ path: spec.path, name: "design" }]];
  const paths = [null, "", "../design.md", "./a.md", "data//a.md", "/tmp/file.js", "C:\\file.js",
    ".git/config", ".env", "src/secrets.json", "node_modules/private.js", "sk-" + "x".repeat(20), "a".repeat(1025)];
  for (const inputReferences of [...invalid, ...paths.map((path) => [{ ...spec, path }])]) {
    assert.throws(() => request({ inputReferences }), { code: "invalid_task_context_request" });
  }
  assert.throws(() => request({ suppliedInputs: undefined, inputReferences: [] }),
    { code: "invalid_task_context_request" });
});

test("the observed UTF-8 bytes override injected hashes and bind the normalized request", () => {
  const other = { path: suite.path, text: "different", sha256: suite.sha256 };
  const docs = observe([suite, spec], [other, source]);
  const check = docs.items[0].inputCheck;
  assert.equal(check.status, "covered");
  assert.deepEqual(check.references, [{ name: "design", status: "match" }, { name: "tests", status: "mismatch" }]);
  assert.equal(docs.status, "partial");
  assert.equal(docs.workflowStage.inputReferencesSha256, sha(JSON.stringify([spec, suite])));
  assert.deepEqual(docs, observe([spec, suite], [source, other]));
  for (const value of [spec.path, suite.path, source.text, suite.sha256, sha(other.text)]) {
    assert.equal(JSON.stringify(docs).includes(value), false);
  }
  const actual = { ...suite, sha256: sha(other.text) };
  assert.equal(observe([spec, actual], [source, other]).status, "available");
  const lf = { ...source, text: source.text.replace("\r\n", "\n") };
  assert.equal(observe([spec], [lf]).items[0].inputCheck.references[0].status, "mismatch");
});

test("absent artifacts, missing names and missing references have distinct unknown reasons", () => {
  const docs = observe([spec], [], { stage: { suppliedInputs: ["design"] } });
  assert.deepEqual(docs.items[0].inputCheck.missing, ["tests"]);
  assert.deepEqual(docs.items[0].inputCheck.references, [
    { name: "design", status: "unknown", reason: "not_observed" },
    { name: "tests", status: "unknown", reason: "not_supplied" }
  ]);
  const declared = observe([], [source]).items[0].inputCheck;
  assert.equal(declared.status, "covered");
  assert.ok(declared.references.every((r) => r.status === "unknown" && r.reason === "no_reference"));
  const disabled = observe(undefined, [source]);
  assert.equal(Object.hasOwn(disabled.workflowStage, "inputReferencesSha256"), false);
  assert.equal(Object.hasOwn(disabled.items[0].inputCheck, "references"), false);
});

test("only exact unambiguous source names can produce a positive or negative comparison", () => {
  for (const path of ["notes/Design.md", "NOTES/other.js", "notes/desİgn.md", "notes/des\u200bign.md"]) {
    const alias = { path, text: "private sibling" };
    const checked = observe([spec], [source, alias]);
    assert.deepEqual(checked.items[0].inputCheck.references[0],
      { name: "design", status: "unknown", reason: "ambiguous_path" });
    assert.equal(JSON.stringify(checked).includes(path), false);
    assert.deepEqual(checked, observe([spec], [alias, source]));
    assert.equal(observe([spec], [alias]).items[0].inputCheck.references[0].reason, "not_observed");
  }
  const shadow = { path: "ICM/other.md", text: "other" };
  const entry = observe([spec], [source, shadow]).items[0];
  assert.equal(entry.inputCheck.references[0].reason, "ambiguous_stage");
});

test("references stay attached to one retained, interpretable stage", () => {
  const omitted = observe([spec], [source], { index: [doc, doc] });
  assert.equal(omitted.workflowStage.sourceStatus, "ambiguous");
  assert.deepEqual(omitted.items, []);
  for (const opts of [{ contract: "Review" }, { contract: contract + "body\n".repeat(12), excerpts: true }]) {
    const check = observe([spec], [source], opts).items[0].inputCheck;
    assert.equal(check.status, "unknown");
    assert.equal(Object.hasOwn(check, "references"), false);
  }
  const extra = observe([spec], [source], { contract: contract.replace("tests, design", "tests") });
  assert.deepEqual(extra.items[0].inputCheck.references, [{ name: "tests", status: "unknown", reason: "no_reference" }]);
});
