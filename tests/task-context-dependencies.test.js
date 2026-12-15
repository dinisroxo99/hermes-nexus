import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { normalizeTaskContextRequest } from "../src/lib/task-context-policy.js";
import { selectTaskContext } from "../src/lib/task-context-selection.js";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const binding = (id) => ({ id, contextPath: "icm/stage-" + id + "/CONTEXT.md" });
const root = binding("review");
const request = { projectId: "PrJ_Context", task: { title: "Check changes", paths: ["src/item.js"] } };
const normalize = (entries) => normalizeTaskContextRequest({
  ...request, workflowStage: { ...root, dependencyStages: entries }
});

function document(id, edges) {
  const header = ["---", "stage: " + id, "requiredInputs: []"];
  if (edges) header.push("dependsOn: [" + edges.join(", ") + "]");
  return [...header, "---", "# " + id, ""].join("\n");
}

function inspect(graph, options = {}) {
  const entries = Object.keys(graph).filter((key) => key !== "review").map(binding);
  const input = normalize(options.entries ?? entries);
  const sourceFiles = Object.entries(graph).map(([id, value]) => ({
    path: binding(id).contextPath, text: typeof value === "string" ? value : document(id, value)
  }));
  const documents = sourceFiles.map(({ path }) => ({ path, kind: "context", title: "Contract" }));
  if (options.duplicate) documents.push(documents[1]);
  if (options.shadow) sourceFiles.push({ path: "icm/STAGE-BUILD/other.md", text: "private sibling" });
  if (options.badTitle) documents[1].title = null;
  if (options.excerpts) input.includeExcerpts = true;
  const sections = selectTaskContext(input, { sourceFiles, icm: { documents } });
  assert.equal(sections.documents.items.length, 1);
  const result = sections.documents.items[0].dependencyCheck;
  assert.equal(sections.documents.status, result.status === "acyclic" ? "available" : "partial");
  return result;
}

test("reachable evidence is deterministic and a diamond is acyclic", () => {
  const graph = { review: ["test", "build"], test: ["plan"], build: ["plan"], plan: [], unused: ["unused"] };
  const check = inspect(graph);
  assert.equal(check.status, "acyclic");
  assert.deepEqual(check.issues, []);
  assert.equal(check.cycle, null);
  assert.deepEqual(check.evidence.map((node) => node.id), ["build", "plan", "review", "test"]);
  assert.equal(check.evidence[2].sha256, digest(document("review", graph.review)));
  assert.deepEqual(check.evidence[2].dependsOn, ["build", "test"]);
  assert.deepEqual(inspect(Object.fromEntries(Object.entries(graph).reverse())), check);
});

test("cycles have a closed witness even when a sibling branch has no binding", () => {
  const result = inspect({ review: ["absent", "test"], test: ["build"], build: ["test"] });
  assert.equal(result.status, "cycle");
  assert.deepEqual(result.cycle, ["test", "build", "test"]);
  assert.deepEqual(result.issues, [{ id: "absent", reason: "missing_binding" }]);
  assert.deepEqual(inspect({ review: ["review"] }).cycle, ["review", "review"]);
});

test("the binding digest is canonical and a valid graph cannot mask a stale input", () => {
  const design = { name: "design", path: "notes/design.md", sha256: digest("old") };
  const a = binding("prepare");
  const b = binding("verify");
  const observe = (dependencyStages) => {
    const input = normalizeTaskContextRequest({ ...request, workflowStage: {
      ...root, dependencyStages, suppliedInputs: ["design"], inputReferences: [design]
    } });
    const text = document("review", []).replace("requiredInputs: []", "requiredInputs: [design]");
    return selectTaskContext(input, {
      sourceFiles: [{ path: root.contextPath, text }, { path: design.path, text: "new" }],
      icm: { documents: [{ path: root.contextPath, title: "Review", kind: "context" }] }
    }).documents;
  };
  const section = observe([b, a]);
  assert.deepEqual(section, observe([a, b]));
  assert.equal(section.workflowStage.dependencyStagesSha256, digest(JSON.stringify([a, b])));
  assert.notEqual(section.workflowStage.dependencyStagesSha256, observe([]).workflowStage.dependencyStagesSha256);
  assert.equal(section.items[0].dependencyCheck.status, "acyclic");
  assert.equal(section.items[0].inputCheck.status, "covered");
  assert.equal(section.items[0].inputCheck.references[0].status, "mismatch");
  assert.equal(section.status, "partial");
});

test("unknown evidence never completes an inferred cycle", () => {
  const graph = { review: ["build"], build: ["review"] };
  const unbound = inspect(graph, { entries: [] });
  assert.equal(unbound.status, "unknown");
  assert.equal(unbound.issues[0].reason, "missing_binding");
  const missing = inspect({ review: ["build"] }, { entries: [binding("build")] });
  assert.deepEqual(missing.issues, [{ id: "build", reason: "not_observed" }]);
  for (const [options, reason] of [[{ shadow: true }, "ambiguous_path"], [{ duplicate: true }, "ambiguous_document"],
    [{ badTitle: true }, "not_observed"]]) {
    const result = inspect(graph, options);
    assert.equal(result.status, "unknown");
    assert.deepEqual(result.issues, [{ id: "build", reason }]);
    assert.equal(result.cycle, null);
  }
  const truncated = inspect({ review: document("review", ["review"]) + "line\n".repeat(12) }, { excerpts: true });
  assert.equal(truncated.issues[0].reason, "truncated_excerpt");
  assert.deepEqual(truncated.evidence, []);
});

test("headers must explicitly declare dependencies including leaves", () => {
  const cases = [
    ["# build", "no_declaration"], [document("build"), "missing_dependencies"],
    [document("other", ["review"]), "stage_mismatch"], ["---\n" + "x".repeat(2050), "incomplete_header"]
  ];
  for (const [text, reason] of cases) {
    const result = inspect({ review: ["build"], build: text });
    assert.deepEqual(result.issues, [{ id: "build", reason }]);
    assert.equal(result.status, "unknown");
  }
  for (const list of ["[review, review]", "[../file]", "[!!str review]", "[*alias]", "&hidden [review]",
    "[sk-" + "x".repeat(20) + "]", "[a,b,c,d,e,f,g,h,i]", "[review]\ndependsOn: []", "false"]) {
    const text = document("build", []).replace("dependsOn: []", "dependsOn: " + list);
    const result = inspect({ review: ["build"], build: text });
    assert.deepEqual(result.issues, [{ id: "build", reason: "invalid_declaration" }]);
    assert.equal(result.cycle, null);
    assert.doesNotMatch(JSON.stringify(result), /hidden|alias|\.\.\/file|sk-xxxxxxxx/);
  }
});

test("caller bindings are bounded, unique, canonical and cannot select a profile", () => {
  const build = binding("build");
  const bad = [null, {}, "build", [null], Array(2), [root], [build, build], [build, { ...build, id: "test" }],
    [{ ...build, id: "review" }], [{ ...build, contextPath: root.contextPath }], [{ ...build, executor: "admin" }],
    [{ ...build, id: "sk-" + "x".repeat(20) }], Array.from({ length: 16 }, (_, i) => binding("build-" + i))];
  for (const path of ["build/CONTEXT.md", ".git/CONTEXT.md", "../CONTEXT.md", ".env/CONTEXT.md",
    "AGENT.md", "/home/CONTEXT.md"]) {
    bad.push([{ ...build, contextPath: path }]);
  }
  for (const entries of bad) assert.throws(() => normalize(entries), { code: "invalid_task_context_request" });
});

test("all sixteen stages fit and issue truncation cannot conceal a cycle", () => {
  const graph = { review: ["s0"] };
  for (let i = 0; i < 15; i++) {
    const unavailable = Array.from({ length: 7 }, (_, j) => "m-" + i + "-" + j);
    graph["s" + i] = [...unavailable, i === 14 ? "review" : "s" + (i + 1)];
  }
  const result = inspect(graph);
  assert.equal(result.status, "cycle");
  assert.equal(result.cycle.length, 17);
  assert.equal(result.issueCount, 105);
  assert.equal(result.issues.length, 16);
  assert.equal(result.issuesTruncated, true);
});

test("all three-stage graphs agree with independent transitive closure from the requested root", () => {
  const ids = ["review", "test", "plan"];
  for (let mask = 0; mask < 512; mask++) {
    const graph = Object.fromEntries(ids.map((id, i) => [id, ids.filter((_, j) => mask & (1 << (3 * i + j)))]));
    const reachable = ids.map((id) => ids.map((target) => graph[id].includes(target)));
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) reachable[i][j] ||= reachable[i][k] && reachable[k][j];
      }
    }
    const observed = ids.filter((_, i) => !i || reachable[0][i]).sort();
    const cyclic = ids.some((id, i) => observed.includes(id) && reachable[i][i]);
    const { status, cycle, evidence } = inspect(graph);
    assert.deepEqual(evidence.map(({ id }) => id), observed);
    assert.equal(status, cyclic ? "cycle" : "acyclic", JSON.stringify(graph));
    if (!cyclic) assert.equal(cycle, null);
    else {
      assert.equal(cycle[0], cycle.at(-1));
      assert.ok(cycle.length >= 2 && observed.includes(cycle[0]));
      assert.ok(cycle.slice(1).every((id, i) => graph[cycle[i]].includes(id)));
    }
  }
});

test("competing cycles choose the same first witness regardless of declaration order", () => {
  const edges = ["test", "plan", "absent"];
  const graph = { review: edges, test: ["review"], plan: ["plan"] };
  const expected = inspect(graph);
  assert.deepEqual(expected.cycle, ["plan", "plan"]);
  assert.deepEqual(expected.issues, [{ id: "absent", reason: "missing_binding" }]);
  assert.deepEqual(expected.evidence.map(({ id }) => id), ["plan", "review", "test"]);
  const reversed = inspect({ ...graph, review: [...edges].reverse() });
  assert.deepEqual(reversed.cycle, expected.cycle);
  assert.deepEqual(reversed.issues, expected.issues);
  assert.notEqual(reversed.evidence[1].sha256, expected.evidence[1].sha256);
});
