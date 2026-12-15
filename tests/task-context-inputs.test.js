import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTaskContextRequest } from "../src/lib/task-context-policy.js";
import { selectTaskContext } from "../src/lib/task-context-selection.js";

const stage = { id: "review", contextPath: "icm/review/CONTEXT.md" };
const context = { path: stage.contextPath, kind: "context", title: "Review" };
const request = { projectId: "PrJ_Context", task: { title: "Review", paths: ["src/index.js"] } };
const valid = "---\nstage: review\nrequiredInputs: [tests, design]\n---\n# Review\n";

function documents(text, suppliedInputs, overrides = {}, indexed = [context]) {
  const workflowStage = { ...stage, suppliedInputs };
  const normalized = normalizeTaskContextRequest({ ...request, workflowStage, ...overrides });
  return selectTaskContext(normalized, {
    sourceFiles: text === null ? [] : [{ path: stage.contextPath, text }],
    icm: { documents: indexed }
  }).documents;
}

test("input checks are opt-in and retain separate request and repository provenance", () => {
  const legacy = documents(valid);
  assert.equal(Object.hasOwn(legacy.workflowStage, "suppliedInputs"), false);
  assert.equal(Object.hasOwn(legacy.items[0], "inputCheck"), false);
  const checked = documents(valid, ["tests", "other"]);
  const [item] = checked.items;
  assert.deepEqual(item.inputCheck, { status: "missing", required: ["design", "tests"], missing: ["design"] });
  assert.equal(item.excerpt, undefined);
  assert.deepEqual(item.provenance, legacy.items[0].provenance);
  assert.equal(item.provenance.trust, "untrusted_repository_text");
  assert.equal(checked.workflowStage.trust, "untrusted_request_text");
  assert.deepEqual(checked.workflowStage.suppliedInputs, ["other", "tests"]);
  assert.equal(checked.status, "partial");
  assert.deepEqual(checked, documents(valid, ["other", "tests"]));
  assert.deepEqual(documents(valid, []).items[0].inputCheck.missing, ["design", "tests"]);
});

test("only explicit empty or completely matched requirements count as covered", () => {
  const block = valid.replace(" [tests, design]", "\n  - tests\n  - design").replaceAll("\n", "\r\n");
  const complete = documents(block, ["extra", "tests", "design"], { includeExcerpts: true });
  assert.equal(complete.status, "available");
  assert.deepEqual(complete.items[0].inputCheck, { status: "covered", required: ["design", "tests"], missing: [] });
  const empty = documents(valid.replace("tests, design", ""), []);
  assert.deepEqual(empty.items[0].inputCheck, { status: "covered", required: [], missing: [] });
});

test("invalid or duplicate caller names fail before any project lookup", () => {
  const names = Array.from({ length: 16 }, (_, i) => "field-" + i);
  assert.equal(documents(valid, names).workflowStage.suppliedInputs.length, 16);
  for (const supplied of [null, {}, false, "design", ["design", "design"], [""], [1], ["tests\n"],
    ["x".repeat(49)], ["a/b"], ["UPPER"], [" test"], [null], Array(2), [...names, "excess"]]) {
    assert.throws(() => documents(valid, supplied), { code: "invalid_task_context_request" });
  }
  const workflowStage = { ...stage, suppliedInputs: [], requiredInputs: [] };
  assert.throws(() => normalizeTaskContextRequest({ ...request, workflowStage }),
    { code: "invalid_task_context_request" });
});

test("missing, mismatched and malformed declarations never imply an empty requirement list", () => {
  const bad = [
    "# Review\nrequiredInputs: []", valid.replace("review", "build"), valid.replace("stage:", "other:"),
    valid.replace("stage:", "stage: build\nstage:"), valid.replace("stage:", "executor: admin\nstage:"),
    valid.replace("tests, design", "tests, tests"), valid.replace("[tests, design]", "false"),
    valid.replace("[tests, design]", "&names [tests]"), valid.replace("tests, design", "&key tests, *key"),
    valid.replace("[tests, design]", "[null]"), valid.replace("tests", "../outside"),
    valid.replace("tests", "!!str tests"), valid.replace("tests", "!custom tests"), valid.replace("]", ""),
    valid.replace("tests", Array.from({ length: 16 }, (_, i) => "field-" + i).join(", ")),
    valid.replace("\n---\n", "\n"), valid.replace("stage:", "#" + "é".repeat(1024) + "\nstage:")
  ];
  for (const text of bad) {
    const docs = documents(text, ["design", "tests"]);
    assert.equal(docs.status, "partial");
    const { inputCheck } = docs.items[0];
    assert.equal(inputCheck.status, "unknown");
    assert.deepEqual(Object.keys(inputCheck), ["status", "reason"]);
    assert.doesNotMatch(JSON.stringify(docs), /outside|admin|custom/);
  }
});

test("a check needs a unique retained source and a complete excerpt when requested", () => {
  for (const docs of [documents(null, []), documents(valid, [], {}, []), documents(valid, [], {}, [context, context]),
    documents(valid, [], { limits: { documents: 0 } })]) {
    assert.equal(docs.status, "partial");
    assert.deepEqual(docs.items, []);
    assert.equal(Object.hasOwn(docs.workflowStage, "inputCheck"), false);
  }
  const docs = documents(valid + "step\n".repeat(20), ["tests", "design"], { includeExcerpts: true });
  assert.equal(docs.status, "partial");
  assert.deepEqual(docs.items[0].inputCheck, { status: "unknown", reason: "truncated_excerpt" });
});

test("input names cannot reintroduce redacted source text or caller data", () => {
  const masked = "sk-" + "x".repeat(18);
  assert.throws(() => documents(valid, [masked]), { code: "invalid_task_context_request" });
  for (const includeExcerpts of [true, false]) {
    const docs = documents(valid.replace("tests", masked), [], { includeExcerpts });
    assert.equal(docs.items[0].inputCheck.status, "unknown");
    assert.equal(JSON.stringify(docs).includes(masked), false);
  }
});

test("the header byte cap counts UTF-8 bytes and CRLF, including both delimiters", () => {
  const block = valid.replaceAll("\n", "\r\n").split("\r\n#")[0];
  const padded = (extra) => block.replace("stage:", "#" + "x".repeat(2048 - Buffer.byteLength(block) - 3 + extra)
    + "\r\nstage:");
  assert.equal(documents(padded(0), []).items[0].inputCheck.status, "missing");
  assert.equal(documents(padded(1), []).items[0].inputCheck.reason, "incomplete_header");
  assert.equal(documents(padded(0).replace("x", "é"), []).items[0].inputCheck.reason, "incomplete_header");
});
