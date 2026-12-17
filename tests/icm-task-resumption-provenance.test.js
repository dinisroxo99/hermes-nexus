import test from "node:test";
import assert from "node:assert/strict";
import { taskPath } from "../src/icm/task-resumption.js";
import {
  ROOT, CHILD, SIDE, PLAN, CHECK, INPUT, PRIOR, APPROVAL, OLD, HEAD, base, stage, origin, dep, approval, fixture, chain,
  observePriorInput, observeReceiptPath,
} from "./helpers/icm-task-provenance-fixture.js";

const SHARED = "runs/shared.md";
const EXCLUDED = "runs/excluded.md";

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

for (const [status, code] of [["unknown", "input_unverified"], ["unavailable", "input_unverified"],
  ["limit", "limit_exceeded"]]) test(`optional ${status} leaves independently attested mandatory provenance intact`, () => {
  const f = fixture(), c = chain(f);
  const baseline = f.result();
  const first = observePriorInput(f, status, false);
  assert.deepEqual([first.resolution, first.reason, first.readiness], ["resolved", null, "ready_for_review"]);
  assert.deepEqual(first.dependencies[0], baseline.dependencies[0]);
  assert.equal(first.dependencies[1].status, "unknown");
  assert.ok(first.diagnostics.some((item) => item.code === code && !item.required));
  assert.ok(first.diagnostics.every(({ required }) => !required));
  assert.ok(!first.base.contents.some(({ path }) => path === PRIOR));
  assert.deepEqual(used(first, PRIOR), used(baseline, PRIOR));
  assert.ok(role(used(first, PRIOR), CHILD, "receipt_input"));
  c.observed.items.reverse();
  c.old.inputs.reverse();
  for (const entry of c.proof.values()) entry.inputs = new Map([...entry.inputs].reverse());
  f.task(ROOT, { approval, dependencies: [dep(SIDE, false), dep(CHILD, true)] });
  const permuted = f.result();
  const withoutRoot = (items) => items.filter(({ path }) => path !== taskPath(ROOT));
  // The root document itself changes OID when its declaration is permuted.
  for (const field of ["contents", "provenance"]) {
    assert.deepEqual(withoutRoot(permuted.base[field]), withoutRoot(first.base[field]));
  }
  assert.deepEqual([permuted.reason, permuted.readiness, permuted.dependencies, permuted.diagnostics],
    [first.reason, first.readiness, first.dependencies, first.diagnostics]);
});

for (const [status, required] of [["unknown", true], ["limit", true], ["missing", false]]) {
  test(`mandatory proof still accounts for direct ${status} (${required ? "required" : "optional"})`, () => {
    const f = fixture();
    chain(f);
    const result = observePriorInput(f, status, required);
    assert.equal(result.readiness, "indeterminate");
    if (status === "limit") assert.equal(result.reason, "limit_exceeded");
    assert.equal(result.dependencies[0].status, "unknown");
    assert.equal(used(result, PRIOR), undefined);
  });
}

for (const [docTaskId, document, key, code] of [
  [SIDE, "missing", { status: "unavailable", coverage: "unknown" }, "input_missing"],
  ["TASK-5", "missing", { status: "unavailable", coverage: "unknown" }, "input_missing"],
  ["TASK-5", "unknown", { status: "verified", coverage: "absent" }, "dependency_missing"],
]) {
  test(`inconclusive optional lookup preserves confirmed absence (${docTaskId}, ${code})`, () => {
    const f = fixture(), receiptTaskId = "TASK-4", path = taskPath(receiptTaskId);
    f.documents.set(path, { status: document });
    f.tasks.set(receiptTaskId, key);
    const result = observeReceiptPath(f, docTaskId, receiptTaskId);
    assert.ok(result.diagnostics.some((item) => item.code === code && !item.required));
    assert.deepEqual([result.readiness, result.dependencies[0].status], ["indeterminate", "unknown"]);
    assert.equal(used(result, path), undefined);
    assert.ok(!result.base.contents.some((entry) => entry.path === path));
  });
}

for (const [docTaskId, metadata] of [[SIDE, "direct bytes"], ["TASK-5", "head bytes"]]) {
  test(`inconclusive optional metadata cannot replace verified identity (${docTaskId})`, () => {
    const f = fixture(), receiptTaskId = "TASK-4", path = taskPath(receiptTaskId);
    f.doc(path, "direct bytes");
    f.tasks.set(receiptTaskId, { status: "unavailable", coverage: "unknown", source: origin("git", path, metadata) });
    const result = observeReceiptPath(f, docTaskId, receiptTaskId);
    assert.deepEqual([result.resolution, result.reason, result.readiness],
      ["resolved", "dependency_unverified", "indeterminate"]);
    assert.equal(result.dependencies[0].status, "unknown");
    assert.equal(used(result, path), undefined);
    assert.deepEqual(result.base.contents.find((entry) => entry.path === path),
      { path, oid: f.documents.get(path).source.oid });
  });
}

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
