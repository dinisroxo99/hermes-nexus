import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { normalizeTaskContextRequest } from "../src/lib/task-context-policy.js";
import { selectTaskContext } from "../src/lib/task-context-selection.js";

const sha = (text) => createHash("sha256").update(text).digest("hex");
const root = { id: "plan", contextPath: "icm/01-plan/CONTEXT.md" };
const target = { id: "review", contextPath: "icm/02-review/CONTEXT.md" };
const request = { projectId: "PrJ_Context", task: { title: "Check changes", paths: ["src/item.js"] } };
const normalize = (proposedTransition, extra = {}) => normalizeTaskContextRequest({
  ...request, workflowStage: { ...root, proposedTransition, ...extra }
});
const doc = (id, fields = "") => "---\nstage: " + id + "\nrequiredInputs: []\n" + fields + "---\n# Stage\n";
const start = doc("plan", "nextStages: [review]\n");
const end = doc("review", "previousStages: [plan]\n");

function observe(from = start, to = end, options = {}) {
  const input = normalize(options.target ?? target, options.stage);
  const sourceFiles = [{ path: root.contextPath, text: from }];
  if (to !== null) sourceFiles.push({ path: target.contextPath, text: to });
  const documents = sourceFiles.map(({ path }) => ({ path, kind: "context", title: "Contract" }));
  if (options.duplicate) documents.push(documents[1]);
  if (options.shadow) sourceFiles.push({ path: options.shadow + "/other.md", text: "hidden" });
  if (options.excerpts) input.includeExcerpts = true;
  const sections = selectTaskContext(input, { sourceFiles, icm: { documents } });
  assert.equal(sections.documents.items.length, 1);
  return sections.documents;
}

test("all pairs of absent, empty, excluding and including lists distinguish disagreement from missing evidence", () => {
  const values = [null, "[]", "[other]", "[plan]", "[review]", "[review, plan]"];
  for (const next of values) {
    for (const previous of values) {
      const from = doc("plan", next ? "nextStages: " + next + "\n" : "");
      const to = doc("review", previous ? "previousStages: " + previous + "\n" : "");
      const section = observe(from, to);
      const check = section.items[0].transitionCheck;
      const match = next?.includes("review") && previous?.includes("plan");
      const expected = !next || !previous ? "unknown" : match ? "declared" : "contradicted";
      assert.equal(check.status, expected);
      assert.equal(section.status, expected === "declared" ? "available" : "partial");
      assert.deepEqual(check.from, { id: "plan", sha256: sha(from), ...(next
        ? { listed: next.includes("review") } : { reason: "missing_next_stages" }) });
      assert.deepEqual(check.to, { id: "review", sha256: sha(to), ...(previous
        ? { listed: previous.includes("plan") } : { reason: "missing_previous_stages" }) });
    }
  }
});

test("only indexed, unambiguous endpoints can establish either verdict", () => {
  const cases = [
    [null, {}, "not_observed"], [end, { duplicate: true }, "ambiguous_document"],
    [end, { shadow: "icm/02-REVIEW" }, "ambiguous_path"], ["# review", {}, "no_declaration"],
    [doc("other", "previousStages: [plan]\n"), {}, "stage_mismatch"],
    ["---\n" + "é".repeat(1030) + "\n---\n", {}, "incomplete_header"]
  ];
  for (const [to, options, reason] of cases) {
    const result = observe(doc("plan", "nextStages: []\n"), to, options).items[0].transitionCheck;
    assert.equal(result.status, "unknown");
    assert.equal(result.to.reason, reason);
    assert.equal(result.from.listed, false);
  }
  const alias = observe(start, end, { shadow: "icm/01-PLAN" }).items[0].transitionCheck;
  assert.equal(alias.status, "unknown");
  assert.equal(alias.from.reason, "ambiguous_path");
  const short = observe(start + "line\n".repeat(15), end, { excerpts: true }).items[0].transitionCheck;
  assert.equal(short.status, "unknown");
  assert.equal(short.from.reason, "truncated_excerpt");
});

test("malformed declarations never expose untrusted values or act as a denial", () => {
  for (const bad of ["[plan, plan]", "[*private]", "&private [plan]", "[!!str plan]", "[a,b,c,d,e,f,g,h,i]",
    "[plan]\npreviousStages: []", "[sk-" + "x".repeat(20) + "]", "../private", "[plan]\nexecutor: admin"]) {
    const to = doc("review", "previousStages: " + bad + "\n");
    const result = observe(start, to).items[0].transitionCheck;
    assert.equal(result.status, "unknown");
    assert.equal(result.to.reason, "invalid_declaration");
    assert.doesNotMatch(JSON.stringify(result), /private|admin|sk-xxxx/);
  }
  const invalid = doc("plan", "nextStages: [review]\npreviousStages: false\n");
  assert.equal(observe(invalid).items[0].transitionCheck.from.reason, "invalid_declaration");
});

test("an explicit self-transition uses the same contract for both directions", () => {
  const text = doc("plan", "nextStages: [plan]\npreviousStages: [plan]\n");
  const check = observe(text, null, { target: root }).items[0].transitionCheck;
  assert.equal(check.status, "declared");
  assert.deepEqual(check.from, check.to);
  assert.equal(check.to.sha256, sha(text));
});

test("acyclic dependencies cannot imply a transition and a declared pair cannot conceal a cycle", () => {
  const options = { stage: { dependencyStages: [target], suppliedInputs: [] } };
  const noEdge = observe(doc("plan", "dependsOn: [review]\n"), doc("review", "dependsOn: []\n"), options);
  assert.equal(noEdge.items[0].dependencyCheck.status, "acyclic");
  assert.equal(noEdge.items[0].transitionCheck.status, "unknown");
  const left = doc("plan", "nextStages: [review]\ndependsOn: [review]\n");
  const right = doc("review", "previousStages: [plan]\ndependsOn: [plan]\n");
  const both = observe(left, right, options);
  const [item] = both.items;
  assert.equal(item.inputCheck.status, "covered");
  assert.equal(item.transitionCheck.status, "declared");
  assert.equal(item.dependencyCheck.status, "cycle");
  assert.equal(both.status, "partial");
});

test("the normalized proposal binds the request without revealing the target path or expanding scope", () => {
  const section = observe();
  assert.equal(section.workflowStage.proposedTransitionSha256, sha(JSON.stringify(target)));
  assert.equal(JSON.stringify(section).includes(target.contextPath), false);
  assert.deepEqual(observe(start, end, { target: { contextPath: target.contextPath, id: target.id } }), section);
  const other = { ...target, contextPath: "elsewhere/CONTEXT.md" };
  const missing = observe(start, end, { target: other });
  assert.notEqual(missing.workflowStage.proposedTransitionSha256, section.workflowStage.proposedTransitionSha256);
  assert.equal(missing.items[0].transitionCheck.status, "unknown");
});

test("reject path or ID conflicts, forbidden paths and authority fields at the request boundary", () => {
  const bad = [null, false, "review", [], {}, { ...target, id: root.id }, { ...target, contextPath: root.contextPath },
    { ...target, executor: "admin" }, { ...target, id: "sk-" + "x".repeat(20) }, { ...target, id: "Review" }];
  for (const contextPath of ["../CONTEXT.md", ".git/CONTEXT.md", "icm/context.md", "build/CONTEXT.md"]) {
    bad.push({ ...target, contextPath });
  }
  for (const entry of bad) assert.throws(() => normalize(entry), { code: "invalid_task_context_request" });
  for (const conflict of [{ ...target, id: "other" }, { ...target, contextPath: "icm/03/CONTEXT.md" }]) {
    assert.throws(() => normalize(target, { dependencyStages: [conflict] }), { code: "invalid_task_context_request" });
  }
});
