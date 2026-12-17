import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { observeTaskResumption, taskPath } from "../src/icm/task-resumption.js";

const ROOT = "TASK-1", CHILD = "TASK-2", SIDE = "TASK-3";
const PLAN = "docs/02/CONTEXT.md", CHECK = "docs/04/CONTEXT.md";
const INPUT = "docs/input.md", PRIOR = "docs/prior.md", APPROVAL = "docs/approval.md";
const OLD = "runs/old.md", HEAD = "runs/head.md", SHARED = "runs/shared.md";
const EXCLUDED = "runs/excluded.md";
const base = { repository: "repo", worktree: "wt", revision: "rev", policy: "v1" };
const stage = (id, inputs = []) => `---\nstage: ${id}\nrequiredInputs: [${inputs.join(", ")}]\n---\n`;
const hash = (bytes, kind) => createHash(kind === "local" ? "sha256" : "sha1")
  .update(kind === "local" ? "" : `blob ${bytes.length}\0`).update(bytes).digest("hex");
const origin = (kind, path, text, anchor) =>
  ({ kind, path, oid: hash(Buffer.from(text), kind), ...(anchor ? { anchor } : {}) });
const dep = (taskId, required) => ({ taskId, required, condition: { stage: "plano" } });
const approval = { decision: "aprovada", scope: "orientacao_arquitetural", source: `${APPROVAL}#approval` };

function fixture(kind = "git", required = true) {
  const observations = { access: "verified", base: { ...base, kind }, receipts: new Map(),
    receiptProvenance: { base: { ...base }, runs: new Map() } };
  const documents = new Map(), tasks = new Map(), calls = [];
  const doc = (path, text) => documents.set(path,
    { status: "verified", bytes: Buffer.from(text), source: origin(kind, path, text) });
  doc(PLAN, stage("plano"));
  doc(CHECK, stage("validacao", ["plano"]));
  doc(INPUT, "## Artifact\nAuthorized document.\n");
  doc(APPROVAL, "## Approval\nDocumentary approval.\n");
  function task(taskId, fields = {}) {
    const path = taskPath(taskId);
    const body = { schema: "nexus-icm-task/v1", taskId, state: "orientacao_aprovada",
      stage: { id: "plano", contract: PLAN }, inputs: {}, dependencies: [], ...fields };
    const text = `\`\`\`json\n${JSON.stringify(body)}\n\`\`\`\n`;
    tasks.set(taskId, { status: "verified", coverage: "unique", bytes: Buffer.from(text), source: origin(kind, path, text) });
  }
  task(ROOT, { approval, dependencies: [dep(CHILD, required)] });
  function result() {
    calls.length = 0;
    const walk = observeTaskResumption({ taskId: ROOT }, observations);
    let next = walk.next();
    while (!next.done) {
      const { id, path } = next.value;
      calls.push(path);
      next = walk.next(id ? tasks.get(id) : documents.get(path));
    }
    return next.value;
  }
  return { observations, documents, tasks, calls, doc, task, result };
}

function chain(f, taskId = CHILD, headPath = HEAD, headText = "head bytes") {
  const { observations, documents } = f, { kind } = observations.base;
  f.task(taskId, { stage: { id: "validacao", contract: CHECK }, inputs: { plano: `${INPUT}#artifact` }, executionId: "run" });
  const input = { ...documents.get(INPUT).source, anchor: "artifact" };
  const prior = origin(kind, PRIOR, "prior bytes");
  const spec = { stage: "plano", previous: null, source: origin(kind, OLD, "old bytes"),
    contract: { ...documents.get(PLAN).source }, inputs: new Map([["pedido", prior], ["diagnostico", prior]]) };
  const latest = { stage: "validacao", previous: "old", source: origin(kind, headPath, headText),
    contract: { ...documents.get(CHECK).source }, inputs: new Map([["plano", input]]) };
  const proof = new Map([["old", structuredClone(spec)], ["head", structuredClone(latest)]]);
  for (const entry of proof.values()) entry.status = "verified";
  observations.receiptProvenance.runs.set(`${taskId}:run`, proof);
  function receipt(id, previous, { stage, source, contract, inputs }) {
    return { ...base, taskId, executionId: "run", id, previous, stage, source, contract,
      inputs: [...inputs].map(([name, source]) => ({ name, source })) };
  }
  const old = receipt("old", null, spec), head = receipt("head", "old", latest);
  const binding = { contract: structuredClone(old.contract), inputs: structuredClone(old.inputs).reverse() };
  const observed = { status: "verified", items: [head, old], bindings: new Map([["plano", binding]]) };
  observations.receipts.set(`${taskId}:run`, observed);
  return { old, head, observed, proof, binding };
}

const used = (result, path) => result.base.provenance.find((entry) => entry.path === path);
const identity = (entry) => entry.oid ?? entry.digest;
const role = (entry, taskId, role) => entry.usedBy.some((use) => use.taskId === taskId && use.role === role);

for (const kind of ["git", "local"]) test(`a ${kind} proof identifies direct material and the exact selected chain`, () => {
  const f = fixture(kind), c = chain(f);
  c.observed.items.push({ ...c.old, id: "other", source: origin(kind, EXCLUDED, "unlinked bytes") },
    { ...c.old, id: "history", repository: "other repo", source: origin(kind, EXCLUDED, "stale bytes") });
  const result = f.result();
  assert.equal(result.dependencies[0].status, "verified");
  assert.equal(result.readiness, "ready_for_review");
  assert.deepEqual(result.base.provenance.map(({ path }) => path),
    [taskPath(ROOT), taskPath(CHILD), PLAN, CHECK, APPROVAL, INPUT, PRIOR, HEAD, OLD]);
  assert.ok(result.base.provenance.every((entry) => entry.kind === kind && (kind === "git" ? entry.oid : entry.digest)));
  assert.equal(used(result, OLD).usedBy[0].receiptId, "old");
  assert.ok(role(used(result, taskPath(ROOT)), ROOT, "task"));
  assert.ok(role(used(result, PLAN), ROOT, "contract"));
  assert.ok(role(used(result, PLAN), CHILD, "receipt_contract"));
  assert.ok(role(used(result, APPROVAL), ROOT, "approval"));
  assert.equal(used(result, INPUT).anchor, "artifact");
  assert.ok(role(used(result, INPUT), CHILD, "input"));
  assert.deepEqual(used(result, PRIOR).usedBy.map(({ input, role }) => [input, role]),
    [["diagnostico", "receipt_input"], ["pedido", "receipt_input"]]);
  assert.ok(!f.calls.some((path) => [OLD, HEAD, PRIOR, EXCLUDED].includes(path)));
  for (const { id, source } of c.observed.items.slice(2)) {
    c.proof.set(id, { ...structuredClone(c.proof.get("old")), source: structuredClone(source), inputs: new Map() });
  }
  c.observed.items.reverse();
  c.old.inputs.reverse();
  for (const entry of c.proof.values()) entry.inputs = new Map([...entry.inputs].reverse());
  assert.deepEqual(f.result(), result);
});

test("changing only the independently verified earlier Git blob changes provenance but not contents", () => {
  const f = fixture(), c = chain(f);
  const first = f.result();
  const verified = origin("git", OLD, "another observed version");
  c.old.source = { ...verified };
  c.proof.get("old").source = { ...verified };
  const second = f.result();
  assert.equal(second.dependencies[0].status, "verified");
  assert.deepEqual(second.base.contents, first.base.contents);
  assert.equal(identity(used(second, OLD)), verified.oid);
  assert.notEqual(identity(used(first, OLD)), identity(used(second, OLD)));
});

for (const [title, remove] of [
  ["receipt", (c) => { delete c.proof.get("old").source; }],
  ["contract", (c) => { delete c.proof.get("old").contract; }],
  ["associated input", (c) => c.proof.get("old").inputs.delete("pedido")],
  ["declared and bound input", (c) => { c.old.inputs.shift(); c.binding.inputs.pop(); }],
  ["unique input names", (c) => { c.old.inputs[0].name = "diagnostico"; c.binding.inputs[1].name = "diagnostico"; }],
  ["head", (c) => c.proof.delete("head")],
  ["independent authority", (_c, f) => { delete f.observations.receiptProvenance; }],
  ["same execution", (c, f) => { f.observations.receiptProvenance.runs = new Map([[`${CHILD}:other`, c.proof]]); }],
  ["accessible observation", (c) => { c.proof.get("old").status = "unavailable"; }]
]) test(`missing ${title} cannot certify a condition or publish a partial technical chain`, () => {
  const f = fixture(), c = chain(f);
  remove(c, f);
  const result = f.result();
  assert.equal(result.dependencies[0].status, "unknown");
  assert.equal(result.readiness, "indeterminate");
  assert.ok(result.diagnostics.some(({ code }) => code === "evidence_unverified"));
  assert.ok(![OLD, HEAD, PRIOR].some((path) => used(result, path)));
});

test("an attested optional receipt cannot leave a conflicting required direct approval verified", () => {
  const f = fixture("git", false);
  chain(f, CHILD, APPROVAL, "outro conteúdo");
  const result = f.result();
  assert.equal(result.dependencies[0].status, "unknown");
  assert.equal(result.readiness, "indeterminate");
  assert.deepEqual([result.approval, result.evidence, used(result, APPROVAL)], [null, null, undefined]);
  assert.ok(result.diagnostics.some(({ code, required }) => code === "evidence_unverified" && required));
});

for (const [label, path, required] of [["task", taskPath(CHILD), true], ["contract", CHECK, true],
  ["input", INPUT, true], ["optional task", taskPath(CHILD), false]]) {
  test(`technical ${label} needs independently usable direct metadata`, () => {
    const f = fixture("local", required);
    chain(f);
    assert.equal(f.result().dependencies[0].status, "verified");
    delete (f.documents.get(path) ?? f.tasks.get(CHILD)).source.kind;
    const result = f.result();
    assert.equal(result.dependencies[0].status, "unknown");
    assert.equal(result.readiness, required ? "indeterminate" : "ready_for_review");
    assert.ok(!used(result, path) && !used(result, HEAD));
  });
}

for (const field of Object.keys(base)) test(`receipt observations on a different ${field} prove nothing`, () => {
  const f = fixture();
  chain(f);
  f.observations.receiptProvenance.base[field] = "different";
  assert.equal(f.result().dependencies[0].status, "unknown");
});

test("optional unproven evidence leaves the mandatory decision alone", () => {
  const f = fixture("git", false), c = chain(f);
  assert.equal(f.result().dependencies[0].status, "verified");
  c.proof.delete("old");
  const result = f.result();
  assert.equal(result.dependencies[0].status, "unknown");
  assert.equal(result.readiness, "ready_for_review");
  assert.ok(result.diagnostics.every(({ required }) => !required));
});

test("an unproved declared Plan receipt does not promote the permitted documentary fallback", () => {
  const f = fixture(), contract = "docs/workflows/icm/02-plano/CONTEXT.md";
  const fallback = "Se não existir execução local, usar o pedido e o diagnóstico referidos pela ficha canónica "
    + "e assinalar a ausência dos artefactos locais.";
  const inputs = { pedido: `${INPUT}#artifact`, diagnostico: `${INPUT}#artifact` };
  f.doc(contract, stage("plano", Object.keys(inputs)) + fallback);
  f.task(ROOT, { stage: { id: "plano", contract }, inputs, approval });
  assert.equal(f.result().evidence.type, "documentary");
  f.task(ROOT, { stage: { id: "plano", contract }, inputs, approval, executionId: "run" });
  const source = { ...f.documents.get(INPUT).source, anchor: "artifact" };
  const item = { ...base, taskId: ROOT, id: "plan", stage: "plano", executionId: "run", previous: null,
    source: origin("git", OLD, "unverified Plan receipt"), contract: f.documents.get(contract).source,
    inputs: Object.keys(inputs).map((name) => ({ name, source })) };
  f.observations.receipts.set(`${ROOT}:run`, { status: "verified", items: [item] });
  const result = f.result();
  assert.deepEqual([result.reason, result.readiness, result.evidence, result.approval],
    ["evidence_unverified", "indeterminate", null, null]);
  assert.ok(result.inputs.every(({ status }) => status === "unknown"));
  assert.equal(used(result, OLD), undefined);
});

test("a claimed link that the independent receipt observation did not establish cannot satisfy a stage", () => {
  const f = fixture(), c = chain(f);
  c.proof.get("head").previous = null;
  const result = f.result();
  assert.equal(result.dependencies[0].status, "unknown");
  assert.equal(result.readiness, "indeterminate");
});

test("distinct Git and local paths can support one condition without conflating the identities", () => {
  const f = fixture(), c = chain(f);
  c.old.source = origin("local", OLD, "local bytes");
  c.proof.get("old").source = { ...c.old.source };
  const result = f.result();
  assert.equal(result.dependencies[0].status, "verified");
  assert.equal(used(result, OLD).digest, c.old.source.oid);
  assert.equal(used(result, HEAD).oid, c.head.source.oid);
});

for (const [title, change] of [
  ["absolute path", { path: "/private/opaque.md" }],
  ["embedded anchor", { path: `${OLD}#opaque` }],
  ["unverified anchor", { anchor: "private-anchor" }],
  ["arbitrary identity", { oid: "/private/opaque-id" }],
  ["missing kind", { kind: undefined }]
]) test(`rejects ${title} even when the receipt and observation agree`, () => {
  const f = fixture(), c = chain(f);
  Object.assign(c.old.source, change);
  Object.assign(c.proof.get("old").source, change);
  const result = f.result();
  assert.equal(result.dependencies[0].status, "unknown");
  assert.doesNotMatch(JSON.stringify(result), /private|opaque/);
});

test("receipt evidence and its provenance are closed projections", () => {
  const f = fixture(), c = chain(f, ROOT);
  c.head.source.privatePath = "/private/claim";
  c.proof.get("head").source.location = { path: "/private/observation" };
  const result = f.result();
  assert.equal(result.evidence.type, "technical");
  assert.deepEqual(result.evidence.source, origin("git", HEAD, "head bytes"));
  assert.doesNotMatch(JSON.stringify(result), /private/);
});

test("inconsistent technical origin cannot override a directly observed path", () => {
  const f = fixture(), c = chain(f, CHILD, PLAN, "not the directly observed contract");
  assert.notEqual(c.head.source.oid, f.documents.get(PLAN).source.oid);
  const result = f.result();
  assert.equal(result.dependencies[0].status, "unknown");
  assert.ok(!result.base.provenance.some((entry) => role(entry, CHILD, "receipt")));
});

for (const variant of ["identity", "kind"]) test(`conflicting ${variant} across required and optional branches`, () => {
  const f = fixture();
  const left = chain(f, CHILD, SHARED, "first"), right = chain(f, SIDE, SHARED, "second");
  if (variant === "kind") {
    left.head.source = { ...origin("git", SHARED, "first"), oid: "a".repeat(64) };
    right.head.source = { ...left.head.source, kind: "local" };
    left.proof.get("head").source = { ...left.head.source };
    right.proof.get("head").source = { ...right.head.source };
  }
  f.task(ROOT, { dependencies: [dep(SIDE, false), dep(CHILD, true)] });
  const result = f.result();
  assert.deepEqual(result.dependencies.map(({ status }) => status), ["unknown", "unknown"]);
  assert.equal(result.readiness, "indeterminate");
  assert.equal(used(result, SHARED), undefined);
});

for (const late of [false, true]) test(`a ${late ? "late" : "direct"} denied path cannot appear in technical proof`, () => {
  const f = fixture(), c = chain(f);
  const protectedPath = taskPath(SIDE);
  c.old.source = origin("git", protectedPath, "private receipt");
  c.proof.get("old").source = { ...c.old.source };
  f.tasks.set(SIDE, { status: "denied" });
  f.task(ROOT, { dependencies: [dep(CHILD, true), dep(SIDE, !late)] });
  const result = f.result();
  assert.equal(result.dependencies.find(({ taskId }) => taskId === CHILD).status, "unknown");
  assert.ok(f.calls.includes(protectedPath));
  assert.ok(!JSON.stringify(result).includes(protectedPath));
  assert.equal(result.reason, "reference_denied");
});

test("a late denial hides a previously read current input in both technical proof and the result", () => {
  const f = fixture(), c = chain(f);
  const path = taskPath(SIDE), input = `${path}#artifact`;
  f.doc(path, "## Artifact\nPreviously available.\n");
  f.task(CHILD, { stage: { id: "validacao", contract: CHECK }, inputs: { plano: input }, executionId: "run" });
  c.head.inputs[0].source = { ...f.documents.get(path).source, anchor: "artifact" };
  c.proof.get("head").inputs.set("plano", structuredClone(c.head.inputs[0].source));
  assert.equal(f.result().dependencies[0].status, "verified");
  f.tasks.set(SIDE, { status: "denied" });
  f.task(ROOT, { dependencies: [dep(CHILD, true), dep(SIDE, false)] });
  const result = f.result();
  assert.equal(result.reason, "reference_denied");
  assert.equal(result.dependencies[0].status, "unknown");
  assert.equal(f.calls.filter((call) => call === path).length, 2);
  assert.ok(!JSON.stringify(result).includes(path));
});

test("a complete receipt does not bypass opaque refusals", () => {
  const f = fixture();
  chain(f);
  f.observations.access = "changed";
  f.observations.baseChanged = true;
  assert.deepEqual(f.result(), { resolution: "refused", reason: "access_changed", readiness: "indeterminate" });
  assert.deepEqual(f.calls, []);
  f.observations.access = "verified";
  assert.deepEqual(f.result(), { resolution: "refused", reason: "base_changed", readiness: "indeterminate" });
  assert.deepEqual(f.calls, []);
});
