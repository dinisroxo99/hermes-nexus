import fs from "node:fs";
import { createHash } from "node:crypto";
import http from "node:http";
import { Readable } from "node:stream";
import test from "node:test";
import assert from "node:assert/strict";
import { registerIntelligenceRoutes } from "../src/routes/intelligence.routes.js";
import { createRouter } from "../src/utils/router.js";
import { taskContextFixture } from "./helpers/task-context-fixture.js";

async function dispatch(f, body, extra = {}, id = "PrJ_Context") {
  const router = createRouter();
  registerIntelligenceRoutes(router, {
    getProjectConfig: () => ({ dataDir: f.root }),
    getConfiguredProjectRoots: () => f.options.registry.roots,
    ...extra
  });
  const req = Readable.from([typeof body === "string" ? body : JSON.stringify(body)]);
  req.method = "POST";
  req.url = `/api/intelligence/projects/${id}/task-context`;
  req.headers = { host: "localhost" };
  const res = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.body = body; } };
  assert.equal(await router.dispatch(req, res), true);
  return { status: res.status, headers: res.headers, payload: JSON.parse(res.body) };
}

test("task context POST resolves the route ID and returns a bounded no-store pack without writes", async (t) => {
  const f = taskContextFixture(t);
  const before = fs.readFileSync(f.options.registry.manualProjectsFile, "utf8");
  const result = await dispatch(f, { task: f.request.task });
  assert.equal(result.status, 200);
  assert.equal(result.headers["cache-control"], "no-store");
  assert.equal(result.payload.data.projectId, "PrJ_Context");
  assert.equal(result.payload.data.analysisVersion, "task-context-v1");
  assert.equal(JSON.stringify(result.payload).includes(f.root), false);
  assert.equal(fs.readFileSync(f.options.registry.manualProjectsFile, "utf8"), before);
  assert.equal(fs.existsSync(f.options.registry.discoveredProjectsFile), false);
});

test("task context POST returns declared executor hints on explicit request", {
  skip: process.platform !== "linux" && "Source observations require Linux descriptor verification"
}, async (t) => {
  const f = taskContextFixture(t);
  const body = { task: f.request.task };
  const plain = await dispatch(f, body);
  assert.equal(plain.status, 200);
  assert.equal(plain.payload.data.sections.constraints.items[0].executionHints, undefined);

  const enabled = await dispatch(f, { ...body, includeExecutionHints: true });
  assert.equal(enabled.status, 200);
  const [constraint] = enabled.payload.data.sections.constraints.items;
  assert.equal(constraint.declaredOnly, true);
  assert.deepEqual(constraint.executionHints, { requiredExecutor: "do-not-select", recommendedReviewers: [] });
  assert.deepEqual(constraint.provenance, plain.payload.data.sections.constraints.items[0].provenance);
  assert.equal((await dispatch(f, { ...body, includeExecutionHints: "true" })).status, 400);
});

test("task context POST checks the selected stage without changing scope or execution hints", {
  skip: process.platform !== "linux" && "Source observations require Linux descriptor verification"
}, async (t) => {
  const f = taskContextFixture(t);
  const stage = { id: "review", contextPath: "icm/review/CONTEXT.md" };
  f.write(stage.contextPath, "---\nstage: review\nrequiredInputs: [design, tests]\n---\n# Review\n");
  f.commit();
  const body = { task: f.request.task, workflowStage: stage, includeExecutionHints: true, limits: { diagnostics: 0 } };
  const check = (suppliedInputs) => dispatch(f, { ...body, workflowStage: { ...stage, suppliedInputs } });
  const legacy = (await dispatch(f, body)).payload.data;
  const missing = (await check(["tests"])).payload.data;
  assert.equal(missing.observation.incomplete, true);
  assert.deepEqual(missing.sections.documents.items[0].inputCheck.missing, ["design"]);
  assert.notEqual(missing.contextPackId, legacy.contextPackId);
  for (const key of ["task", "files", "tests", "symbols", "workspaces", "constraints", "policy"]) {
    assert.deepEqual(missing.sections[key], legacy.sections[key]);
  }
  const complete = (await check(["design", "tests"])).payload.data;
  assert.equal(complete.sections.documents.items[0].inputCheck.status, "covered");
  assert.deepEqual((await check(["tests", "design"])).payload.data, complete);
  assert.equal((await check(["bad/path"])).status, 400);
});

test("task context POST compares a stage artifact without selecting its path or expanding scope", {
  skip: process.platform !== "linux" && "Source observations require Linux descriptor verification"
}, async (t) => {
  const f = taskContextFixture(t);
  const stage = { id: "review", contextPath: "icm/review/CONTEXT.md", suppliedInputs: ["design"] };
  const binding = { name: "design", path: "notes/plan.md", sha256: createHash("sha256").update("v1").digest("hex") };
  f.write(stage.contextPath, "---\nstage: review\nrequiredInputs: [design]\n---\n# Review\n");
  f.write(binding.path, "v1");
  f.commit();
  const body = { task: f.request.task, includeExecutionHints: true, limits: { diagnostics: 0 } };
  const check = (ref) => dispatch(f, { ...body, workflowStage: { ...stage, inputReferences: [ref] } });
  const prior = (await dispatch(f, { ...body, workflowStage: stage })).payload.data;
  const result = await check(binding);
  assert.equal(result.status, 200);
  assert.equal(result.headers["cache-control"], "no-store");
  const pack = result.payload.data;
  assert.equal(pack.sections.documents.items[0].inputCheck.references[0].status, "match");
  assert.notEqual(pack.contextPackId, prior.contextPackId);
  assert.equal(JSON.stringify(pack).includes(binding.path), false);
  for (const key of ["task", "files", "tests", "symbols", "references", "workspaces", "constraints", "policy"]) {
    assert.deepEqual(pack.sections[key], prior.sections[key]);
  }
  f.write(binding.path, "v2");
  const changed = (await check(binding)).payload.data;
  assert.equal(changed.sections.documents.items[0].inputCheck.references[0].status, "mismatch");
  assert.equal(changed.observation.incomplete, true);
  const other = (await check({ ...binding, sha256: "0".repeat(64) })).payload.data;
  assert.notEqual(other.contextPackId, changed.contextPackId);
  const denied = await check({ ...binding, path: ".env.local" });
  assert.equal(denied.status, 400);
  assert.equal(JSON.stringify(denied.payload).includes(".env.local"), false);
});

test("stage dependency checks are opt-in, scoped to indexed contracts and independent of runtime policy", {
  skip: process.platform !== "linux" && "Source observations require Linux descriptor verification"
}, async (t) => {
  const f = taskContextFixture(t);
  const stage = { id: "review", contextPath: "icm/review/CONTEXT.md", suppliedInputs: [] };
  const build = { id: "build", contextPath: "icm/stage-build/CONTEXT.md" };
  const base = { task: f.request.task, includeExecutionHints: true, limits: { diagnostics: 0 } };
  f.write(stage.contextPath, "---\nstage: review\nrequiredInputs: []\ndependsOn: [build]\n---\n# Review\n");
  f.write(build.contextPath, "---\nstage: build\nrequiredInputs: []\ndependsOn: [review]\n---\nPrivate body\n");
  f.commit();
  const plain = (await dispatch(f, { ...base, workflowStage: stage })).payload.data;
  assert.equal(plain.sections.documents.items[0].dependencyCheck, undefined);
  assert.equal(plain.sections.documents.items[0].inputCheck.status, "unknown");
  const enabled = { ...base, workflowStage: { ...stage, dependencyStages: [build] } };
  const result = await dispatch(f, enabled);
  assert.equal(result.status, 200);
  const pack = result.payload.data;
  assert.equal(pack.observation.incomplete, true);
  const [item] = pack.sections.documents.items;
  assert.equal(item.inputCheck.status, "covered");
  assert.deepEqual(item.dependencyCheck.cycle, ["review", "build", "review"]);
  assert.equal(JSON.stringify(pack).includes("Private body"), false);
  assert.equal(JSON.stringify(pack).includes(build.contextPath), false);
  assert.notEqual(pack.contextPackId, plain.contextPackId);
  for (const key of ["task", "policy", "files", "tests", "symbols", "references", "constraints", "workspaces"]) {
    assert.deepEqual(pack.sections[key], plain.sections[key]);
  }
  const skipped = await dispatch(f, { ...enabled, limits: { documents: 0, diagnostics: 0 } });
  assert.deepEqual(skipped.payload.data.sections.documents.items, []);
  assert.equal(skipped.payload.data.observation.incomplete, true);
  assert.equal(JSON.stringify(skipped.payload.data).includes("dependencyCheck"), false);
  const invalid = { ...stage, dependencyStages: [build, build] };
  assert.equal((await dispatch(f, { ...base, workflowStage: invalid })).status, 400);
});

test("the route compares declarations without advancing workflow or changing execution hints", {
  skip: process.platform !== "linux" && "Source observations require Linux descriptor verification"
}, async (t) => {
  const f = taskContextFixture(t);
  const from = { id: "plan", contextPath: "icm/01-plan/CONTEXT.md" };
  const to = { id: "review", contextPath: "icm/02-review/CONTEXT.md" };
  f.write(from.contextPath, "---\nstage: plan\nrequiredInputs: []\nnextStages: [review]\n---\n# Plan\n");
  f.write(to.contextPath, "---\nstage: review\nrequiredInputs: []\npreviousStages: []\n---\nPrivate target\n");
  f.commit();
  const base = { task: f.request.task, includeExecutionHints: true, limits: { diagnostics: 0 } };
  const control = (await dispatch(f, { ...base, workflowStage: from })).payload.data;
  assert.equal(control.sections.documents.items[0].transitionCheck, undefined);
  const proposed = { ...from, proposedTransition: to };
  const result = await dispatch(f, { ...base, workflowStage: proposed });
  assert.equal(result.status, 200);
  const pack = result.payload.data;
  assert.equal(pack.sections.documents.items[0].transitionCheck.status, "contradicted");
  assert.equal(pack.observation.incomplete, true);
  assert.notEqual(pack.contextPackId, control.contextPackId);
  assert.equal(pack.observation.sourceDigest, control.observation.sourceDigest);
  for (const key of ["task", "policy", "files", "tests", "workspaces", "constraints", "symbols", "references"]) {
    assert.deepEqual(pack.sections[key], control.sections[key]);
  }
  assert.doesNotMatch(JSON.stringify(pack), /Private target|02-review/);
  const omitted = await dispatch(f, { ...base, workflowStage: proposed, limits: { documents: 0 } });
  assert.deepEqual(omitted.payload.data.sections.documents.items, []);
  assert.doesNotMatch(JSON.stringify(omitted.payload.data), /"transitionCheck"/);
  const bad = { ...from, proposedTransition: { ...to, executor: "admin" } };
  assert.equal((await dispatch(f, { ...base, workflowStage: bad })).status, 400);
});

test("task context route rejects malformed, oversized and identity-spoofing requests", async (t) => {
  const f = taskContextFixture(t);
  for (const body of ["{bad", [], { task: { title: "task", paths: ["../other"] } }, { task: f.request.task, projectId: "PrJ_Other" }, { task: f.request.task, provider: "forbidden" }]) {
    assert.equal((await dispatch(f, body)).status, 400);
  }
  assert.equal((await dispatch(f, " ".repeat(65537))).status, 413);
  assert.equal((await dispatch(f, { task: f.request.task }, {}, "PrJ_Missing")).status, 404);
});

test("task context route sanitizes failures and reports observation conflicts", async (t) => {
  const f = taskContextFixture(t);
  for (const [code, status] of [["context_sources_changed", 409], ["worktree_parent_mismatch", 409], [undefined, 500]]) {
    const result = await dispatch(f, { task: f.request.task }, { buildProjectTaskContext: () => { throw Object.assign(new Error("/private/git/metadata"), { code }); } });
    assert.equal(result.status, status);
    assert.equal(JSON.stringify(result.payload).includes("/private"), false);
  }
});

test("task context is served over a real loopback HTTP connection", async (t) => {
  const f = taskContextFixture(t);
  const router = createRouter();
  registerIntelligenceRoutes(router, { getProjectConfig: () => ({ dataDir: f.root }), getConfiguredProjectRoots: () => f.options.registry.roots });
  const server = http.createServer((req, res) => { router.dispatch(req, res).catch(() => { res.writeHead(500); res.end(); }); });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/intelligence/projects/PrJ_Context/task-context`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task: f.request.task }) });
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.projectId, "PrJ_Context");
  assert.equal(data.revision.commitSha, f.git(["rev-parse", "HEAD"]));
  assert.ok(data.sections.symbols.items.some((symbol) => symbol.name === "One"));
});

test("task-context route passes only trusted Serena configuration and rejects body overrides", async (t) => {
  const f = taskContextFixture(t);
  const image = `sha256:${"a".repeat(64)}`;
  let options;
  const result = await dispatch(f, { task: f.request.task }, {
    getProjectConfig: () => ({ dataDir: f.root, serenaPythonImage: image }),
    buildProjectTaskContext: (_, supplied) => { options = supplied; return { projectId: f.request.projectId }; }
  });
  assert.equal(result.status, 200);
  assert.deepEqual(options.analyzer, { serena: { image } });
  for (const key of ["serena", "analyzer", "image", "externalProviders", "requiredLanguages"]) {
    assert.equal((await dispatch(f, { task: f.request.task, [key]: image })).status, 400);
  }
});
