import test from "node:test";
import assert from "node:assert/strict";
import { hash } from "node:crypto";
import { readTaskDeclaration, readTaskStage } from "../src/icm/task-declarations.js";
import { classifyIcmSupport, resolveTaskResumption } from "../src/icm/task-resumption.js";

const ROOT = "TASK-1";
const PLAN = "docs/workflows/icm/02-plano/CONTEXT.md";
const CHECK = "docs/workflows/icm/04-validacao/CONTEXT.md";
const taskPath = (id) => `coordenacao/tarefas/${id}.md`;
const approval = { decision: "aprovada", scope: "orientacao_arquitetural", source: "docs/design.md#decisão" };
const fallback = "Se não existir execução local, usar o pedido e o diagnóstico referidos pela ficha canónica e assinalar a ausência dos artefactos locais.";
const base = { repository: "repo", worktree: "wt", revision: "rev", policy: "v1" };
const ref = (path, text = path) => ({ path, kind: "local", oid: hash("sha256", text) });
const verified = (path, text) => ({ status: "verified", bytes: Buffer.from(text), source: ref(path, text) });
const header = (stage, required) => `---\nstage: ${stage}\nrequiredInputs: [${required.join(", ")}]\n---\n# Etapa\n`;
const json = (value) => `\`\`\`json\n${typeof value === "string" ? value : JSON.stringify(value)}\n\`\`\`\n`;
const declaration = (id, fields = {}) => ({ schema: "nexus-icm-task/v1", taskId: id,
  stage: { id: "plano", contract: PLAN }, state: "orientacao_aprovada",
  inputs: { pedido: `${taskPath(id)}#pedido`, diagnostico: `${taskPath(id)}#diagnóstico` }, dependencies: [], ...fields });
const dep = (taskId, required = true, stage = "validacao") => ({ taskId, required, condition: { stage } });

function fixture(fields = {}, tasks = [], syntheticTaskSource) {
  const observations = { access: "verified", base, tasks: new Map(tasks), documents: new Map(), receipts: new Map() };
  const doc = (path, content) => observations.documents.set(path, verified(path, content));
  const task = (id, fields) => {
    const path = taskPath(id);
    const bytes = `${json(declaration(id, fields))}\n## Pedido\nTexto.\n## Diagnóstico\nTexto.\n`;
    const observed = verified(path, bytes);
    observations.tasks.set(id, { coverage: "unique", ...observed, source: syntheticTaskSource?.(path) ?? observed.source });
  };
  task(ROOT, { approval, nextTaskId: "TASK-2", ...fields });
  doc(PLAN, `${header("plano", ["pedido", "diagnostico"])}${fallback}\n`);
  doc(CHECK, header("validacao", []));
  doc("docs/design.md", "## Decisão\nAprovação da orientação.\n");
  return { observations, task, doc, result: (policy, taskId = ROOT) => resolveTaskResumption({ taskId }, observations, policy) };
}

function technical(f, taskId, rows) {
  const { observations } = f, executionId = "run-1", run = `${taskId}:${executionId}`;
  const local = (path) => ref(path, observations.documents.get(path)?.bytes);
  const origins = new Map(rows.map(([id, previous, stage, contract, path, inputs = {}]) => [id, {
    status: "verified", stage, previous, contract: local(contract), source: local(path),
    inputs: new Map(Object.entries(inputs).map(([name, path]) => [name, local(path)])) }]));
  observations.receiptProvenance = { base, runs: new Map([[run, origins]]) };
  const items = rows.map(([id, previous, stage, contract, path, inputs = {}]) => ({
    ...base, id, previous, stage, taskId, executionId, contract: local(contract), source: local(path),
    inputs: Object.entries(inputs).sort().map(([name, path]) => ({ name, source: local(path) })) }));
  observations.receipts.set(run, { status: "verified", items, bindings: new Map(items.map((item) => [item.stage, item])) });
  return items;
}

test("projects the canonical Plan fallback, documentary approval and informational next step", () => {
  const f = fixture();
  const result = f.result();
  assert.deepEqual(result, f.result());
  assert.equal(result.resolution, "resolved");
  assert.equal(result.readiness, "ready_for_review");
  assert.equal(result.reason, null);
  assert.equal(result.source.path, taskPath(ROOT));
  assert.equal(result.declared.stage, "plano");
  assert.deepEqual(result.inputs.map(({ name, status }) => [name, status]), [["diagnostico", "verified"], ["pedido", "verified"]]);
  assert.equal(result.evidence.type, "documentary");
  assert.ok(result.evidence.gaps.includes("technical_receipt_unobserved"));
  assert.equal(result.approval.scope, approval.scope);
  assert.deepEqual(result.next, { taskId: "TASK-2" });
});

test("authorisation and revalidation override all catalogue evidence", () => {
  const f = fixture();
  f.observations.access = "denied";
  assert.deepEqual(f.result(undefined, "../bad"), { resolution: "refused", reason: "access_denied", readiness: "blocked" });
  f.observations.baseChanged = true;
  f.observations.access = "changed";
  assert.deepEqual(f.result(), { resolution: "refused", reason: "access_changed", readiness: "indeterminate" });
  f.observations.access = "verified";
  assert.deepEqual(f.result(), { resolution: "refused", reason: "base_changed", readiness: "indeterminate" });
});

test("requires literal IDs and key-specific coverage", () => {
  const f = fixture();
  for (const id of ["task-1", " TASK-1", "TASK-1\n", "../TASK-1", `A${"1".repeat(64)}`]) {
    assert.equal(f.result(undefined, id).reason, "invalid_id");
  }
  for (const [status, coverage, reason] of [["verified", "absent", "task_not_found"],
    ["verified", "ambiguous", "task_ambiguous"], ["verified", "unknown", "catalog_coverage_insufficient"],
    ["unavailable", "unknown", "source_unavailable"]]) {
    f.observations.tasks.set(ROOT, { status, coverage });
    assert.equal(f.result().reason, reason);
  }
});

test("task declarations reject duplicates, extra fields, mismatched IDs and denied references", () => {
  const valid = declaration(ROOT);
  const read = (input) => readTaskDeclaration(Buffer.from(input), ROOT);
  assert.equal(read(json(valid)).status, "verified");
  assert.equal(read(json(declaration("TASK-2"))).reason, "identity_mismatch");
  assert.equal(read(json({ ...valid, extra: true })).reason, "invalid_task_metadata");
  assert.equal(read(json({ ...valid, dependencies: undefined })).reason, "invalid_task_metadata");
  assert.equal(read(json({ ...valid, state: "aprovado_sem_prova" })).reason, "invalid_task_metadata");
  assert.equal(read(json({ ...valid, stage: { ...valid.stage, contract: "../CONTEXT.md" } })).reason, "reference_denied");
  assert.equal(read(json(valid) + json(valid)).reason, "invalid_task_metadata");
  assert.equal(read(json(JSON.stringify(valid).replace('"dependencies":[]', '"dependencies":[],"depen\\u0064encies":[]'))).reason, "invalid_task_metadata");
  assert.equal(read(json(JSON.stringify(valid).replace('"id":"plano"', '"id":"plano","id":"plano"'))).reason, "invalid_task_metadata");
  assert.equal(readTaskDeclaration(Buffer.from([0xc3, 0x28]), ROOT).reason, "invalid_task_metadata");
});

test("stage parser preserves bounded grammar and recognises only the admitted fallback", () => {
  const text = `${header("plano", ["pedido", "diagnostico"])}${fallback}\n`;
  assert.deepEqual(readTaskStage(Buffer.from(text), "plano", PLAN).value.fallback, ["diagnostico", "pedido"]);
  assert.deepEqual(readTaskStage(Buffer.from(text), "plano", "docs/other/CONTEXT.md").value.fallback, []);
  assert.equal(readTaskStage(Buffer.from(text.replace("stage: plano", "stage: validacao")), "plano", PLAN).reason, "invalid_contract");
  assert.equal(readTaskStage(Buffer.from(text.replace("stage: plano", "stage: plano\ndependsOn: [diagnostico]")), "plano", PLAN).status, "unknown");
  assert.equal(readTaskStage(Buffer.from(text.replace("stage: plano", "stage: plano\nrequiredInputs: []")), "plano", PLAN).reason, "invalid_contract");
});

test("catalogue absence, incomplete dependency and unobserved evidence are distinct", () => {
  const f = fixture({ dependencies: [dep("TASK-2"), dep("TASK-3", false)] });
  for (const id of ["TASK-2", "TASK-3"]) f.observations.tasks.set(id, { status: "verified", coverage: "absent" });
  assert.equal(f.result().reason, "dependency_missing");
  assert.equal(f.result().dependencies.find((item) => item.taskId === "TASK-3").status, "missing");
  f.task("TASK-2", {});
  assert.equal(f.result().reason, "dependency_incomplete");
  f.observations.tasks.delete("TASK-2");
  f.task(ROOT, { inputs: {}, dependencies: [dep("TASK-2")] });
  const unverified = f.result();
  assert.equal(unverified.readiness, "indeterminate");
  assert.equal(unverified.reason, "dependency_unverified");
  assert.ok(unverified.diagnostics.some((item) => item.code === "input_missing"));
});

test("required cycles block, while a cycle under an optional edge remains a diagnostic", () => {
  const f = fixture({ dependencies: [dep("TASK-2", true, "plano")] });
  f.task("TASK-2", { dependencies: [dep(ROOT, true, "plano")] });
  assert.equal(f.result().reason, "dependency_cycle");
  f.task(ROOT, { dependencies: [dep("TASK-2", false, "plano")] });
  const result = f.result();
  assert.equal(result.readiness, "ready_for_review");
  assert.ok(result.diagnostics.some((item) => item.code === "dependency_cycle" && !item.required));
});

test("missing and unknown inputs select an ordinal diagnostic even when they coexist", () => {
  const f = fixture({ stage: { id: "validacao", contract: CHECK }, inputs: { zeta: "docs/z.md", beta: "docs/b.md" } });
  f.doc(CHECK, header("validacao", ["zeta", "alfa", "beta"]));
  const result = f.result();
  assert.equal(result.readiness, "indeterminate");
  assert.equal(result.reason, "input_unverified");
  assert.deepEqual(result.diagnostics.filter(({ code }) => code === "input_unverified").map(({ reference }) => reference), ["docs/b.md", "docs/z.md"]);
  assert.ok(result.diagnostics.some(({ code }) => code === "input_missing"));
});

const unknown = dep("TASK-2"), denied = dep("TASK-3"), limited = dep("TASK-4");
const fatalObservations = [[denied.taskId, { status: "denied" }], [limited.taskId, { status: "limit" }]];

for (const [title, dependencies, resolution, reason, codes] of [
  ["denied", [denied], "refused", "reference_denied", ["reference_denied"]],
  ["limited", [limited], "unavailable", "limit_exceeded", ["limit_exceeded"]],
  ["denied and unknown", [unknown, denied], "refused", "reference_denied", ["dependency_unverified", "reference_denied"]],
  ["limited and unknown", [unknown, limited], "unavailable", "limit_exceeded", ["dependency_unverified", "limit_exceeded"]],
  ["denied and limited", [denied, limited], "unavailable", "limit_exceeded", ["limit_exceeded", "reference_denied"]]
]) {
  test(`mandatory dependencies: ${title}`, () => {
    // Permute the declared order at a fixed synthetic identity; real blob identity is checked separately.
    const f = fixture({ dependencies }, fatalObservations, ref);
    const result = f.result();
    assert.deepEqual([result.resolution, result.reason, result.readiness], [resolution, reason, "indeterminate"]);
    assert.deepEqual(result.diagnostics.map(({ code }) => code).sort(), codes);
    f.task(ROOT, { approval, nextTaskId: "TASK-2", dependencies: [...dependencies].reverse() });
    assert.deepEqual(f.result(), result);
  });
}

test("optional dependency refusals and limits remain diagnostics only", () => {
  const f = fixture({ dependencies: [dep(denied.taskId, false), dep(limited.taskId, false)] }, fatalObservations);
  const result = f.result();
  assert.deepEqual([result.resolution, result.reason, result.readiness], ["resolved", null, "ready_for_review"]);
  assert.deepEqual(result.diagnostics.map(({ code, required }) => [code, required]),
    [["limit_exceeded", false], ["reference_denied", false]]);
  assert.ok(!JSON.stringify(result).includes(taskPath(denied.taskId)));
});

test("a repeated denied input stays opaque when the next reference exceeds the budget", () => {
  const f = fixture({ approval: undefined, inputs: { pedido: "docs/refused.md", diagnostico: "docs/refused.md" } });
  f.observations.documents.set("docs/refused.md", { status: "denied" });
  const direct = f.result();
  assert.deepEqual([direct.reason, JSON.stringify(direct).includes("docs/refused.md")], ["reference_denied", false]);
  const result = f.result({ limits: { references: 2 } });
  assert.deepEqual([result.resolution, result.reason, result.readiness], ["unavailable", "limit_exceeded", "indeterminate"]);
  assert.deepEqual(result.diagnostics.map(({ code }) => code).sort(), ["limit_exceeded", "reference_denied"]);
  assert.ok(!JSON.stringify(result).includes("docs/refused.md"));
});

test("receipts are bound to the task, run, repository, worktree, revision, contract and inputs", () => {
  const f = fixture({ stage: { id: "validacao", contract: CHECK }, inputs: {}, executionId: "run-1" });
  const store = (items) => f.observations.receipts.set(`${ROOT}:run-1`, { status: "verified", items });
  assert.equal(f.result().reason, "evidence_unverified");
  const [receipt, newer] = technical(f, ROOT, [["r1", null, "validacao", CHECK, "docs/receipt.md"],
    ["r2", "r1", "validacao", CHECK, "docs/r2.md"]]);
  store([receipt]);
  assert.equal(f.result().evidence.type, "technical");
  for (const key of ["repository", "worktree", "revision"]) {
    store([{ ...receipt, [key]: "different" }]);
    assert.equal(f.result().reason, "evidence_stale");
  }
  for (const override of [{ executionId: "run-2" }, { taskId: "TASK-2" }, { contract: ref(PLAN) }, { inputs: [ref("other.md")] }]) {
    store([{ ...receipt, ...override }]);
    assert.notEqual(f.result().evidence?.type, "technical");
  }
  store([newer, receipt]);
  const chained = f.result();
  store([{ ...receipt, timestamp: 100 }, { ...newer, timestamp: 1 }]);
  assert.deepEqual(f.result(), chained);
  assert.deepEqual(chained.evidence.source, newer.source);
  store([receipt, { ...newer, previous: null }]);
  assert.equal(f.result().reason, "evidence_ambiguous");
  assert.equal(f.result().evidence, null);
  store([{ ...receipt, revision: "different" }]);
  assert.equal(f.result().reason, "evidence_stale");
  f.observations.baseChanged = true;
  assert.deepEqual(f.result(), { resolution: "refused", reason: "base_changed", readiness: "indeterminate" });
});

test("document, byte, reference and depth limits are inclusive and fail closed", () => {
  const f = fixture();
  const docs = [f.observations.tasks.get(ROOT), f.observations.documents.get(PLAN),
    f.observations.documents.get("docs/design.md")].map(({ bytes }) => bytes.length);
  const limits = { documents: 3, totalBytes: docs.reduce((a, b) => a + b), documentBytes: Math.max(...docs), references: 4, depth: 1 };
  assert.equal(f.result({ limits }).readiness, "ready_for_review");
  for (const [key, value] of Object.entries(limits)) {
    const result = f.result({ limits: { ...limits, [key]: value - 1 } });
    assert.equal(result.reason, "limit_exceeded", key);
    assert.equal(result.readiness, "indeterminate", key);
  }
});

test("ICM support classifies independently and never invents an unobserved level", () => {
  const classify = (states) => classifyIcmSupport(Object.fromEntries(Object.entries(states)
    .map(([name, status]) => [name, { status, source: ref(`${name}.md`), base }])));
  assert.equal(classify({}).level, null);
  assert.equal(classify({ documentation: "missing", structure: "missing", contracts: "missing" }).level, 0);
  assert.equal(classify({ documentation: "verified", contracts: "missing" }).level, 1);
  assert.equal(classify({ contracts: "verified", key: "verified" }).level, 2);
  assert.equal(classify({ contracts: "verified", catalogue: "verified", tasks: "verified", conventions: "verified" }).level, 3);
  assert.equal(classify({ contracts: "verified", multiRepository: "verified" }).multiRepository, "not_evaluated");
  assert.equal(classify({ contracts: "verified" }).capabilities.contracts.source.path, "contracts.md");
});

test("Plan summaries and earlier-stage receipts do not certify a declared Plan execution", () => {
  const f = fixture({ executionId: "run-1" }), result = f.result();
  assert.equal(result.reason, "evidence_unverified");
  assert.equal(result.readiness, "indeterminate");
  assert.equal(result.evidence.type, "documentary");
  assert.equal(result.inputs.every(({ status }) => status === "verified"), true);
  technical(f, ROOT, [["earlier", null, "diagnostico", "docs/01/CONTEXT.md", "docs/receipt.md"]]);
  assert.equal(f.result().evidence.stage, "diagnostico");
  assert.equal(f.result().readiness, "indeterminate");
});

for (const [stage, contract, inputs] of [
  ["plano", PLAN, ["diagnostico", "pedido"]],
  ["implementacao", "docs/workflows/icm/03-implementacao/CONTEXT.md", ["diagnostico", "plano"]],
  ["validacao", CHECK, ["implementacao", "plano"]]
]) {
  const references = Object.fromEntries(inputs.map((name) => [name, `docs/${name}.md`]));
  function stageFixture(fields) {
    const f = fixture({ stage: { id: stage, contract }, inputs: references, ...fields });
    if (stage !== "plano") f.doc(contract, header(stage, inputs));
    for (const reference of Object.values(references)) f.doc(reference, "# Stage artifact\n");
    return f;
  }

  if (stage !== "plano") test(`${stage}: observed documents do not prove their artifact role`, () => {
    const { resolution, reason, readiness, inputs: observed } = stageFixture().result();
    assert.deepEqual([resolution, reason, readiness], ["resolved", "input_unverified", "indeterminate"]);
    assert.deepEqual(observed.map(({ status, source }) => [status, source]), [["unknown", null], ["unknown", null]]);
  });

  test(`${stage}: confirmed artifact absence blocks readiness`, () => {
    const result = stageFixture({ inputs: {} }).result();
    assert.deepEqual([result.resolution, result.reason, result.readiness], ["resolved", "input_missing", "blocked"]);
  });

  test(`${stage}: current technical binding verifies the declared inputs`, () => {
    const f = stageFixture({ executionId: "run-1" });
    technical(f, ROOT, [["receipt", null, stage, contract, "docs/receipt.md", references]]);
    const result = f.result();
    assert.equal(result.readiness, "ready_for_review");
    assert.equal(result.evidence.type, "technical");
    assert.ok(result.inputs.every(({ status }) => status === "verified"));
  });
}

test("the same file can be a documentary input and a dependency with separately proven key coverage", () => {
  const child = "TASK-2";
  const f = fixture({ inputs: { pedido: `${taskPath(child)}#pedido`, diagnostico: `${taskPath(ROOT)}#diagnóstico` },
    dependencies: [dep(child, true, "plano")] });
  f.task(child, { approval });
  const { coverage, ...document } = f.observations.tasks.get(child);
  f.observations.documents.set(taskPath(child), document);
  const result = f.result();
  assert.equal(result.dependencies[0].status, "verified");
  assert.equal(result.readiness, "ready_for_review");
  assert.equal(result.base.contents.filter(({ path }) => path === taskPath(child)).length, 1);
});

test("receipt conflicts and unobservable bindings select the same reason in any order", () => {
  const f = fixture({ stage: { id: "validacao", contract: CHECK }, inputs: {}, executionId: "run-1" });
  const receipt = { id: "r1", previous: null, taskId: ROOT, stage: "validacao", executionId: "run-1",
    repository: base.repository, worktree: base.worktree, revision: base.revision,
    contract: ref(CHECK), inputs: [], source: ref("docs/receipt.md") };
  const wrong = { ...receipt, id: "r2", contract: ref(PLAN) };
  f.observations.receipts.set(`${ROOT}:run-1`, { status: "verified", items: [receipt, receipt, wrong] });
  const result = f.result();
  f.observations.receipts.set(`${ROOT}:run-1`, { status: "verified", items: [wrong, receipt, receipt] });
  assert.deepEqual(f.result(), result);
  assert.equal(result.reason, "evidence_unverified");
});

test("a verified earlier stage in a receipt chain still satisfies that dependency condition", () => {
  const child = "TASK-2", f = fixture({ dependencies: [dep(child, true, "plano")] });
  f.task(child, { stage: { id: "validacao", contract: CHECK }, inputs: {}, executionId: "run-1" });
  technical(f, child, [["r1", null, "plano", PLAN, "docs/plan-receipt.md",
    { diagnostico: "docs/diagnostico.md", pedido: "docs/pedido.md" }], ["r2", "r1", "validacao", CHECK, "docs/final.md"]]);
  assert.equal(f.result().dependencies[0].status, "verified");
  assert.equal(f.result().readiness, "ready_for_review");
});
