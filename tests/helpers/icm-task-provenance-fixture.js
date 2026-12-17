import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { observeTaskResumption, taskPath } from "../../src/icm/task-resumption.js";

export const ROOT = "TASK-1", CHILD = "TASK-2", SIDE = "TASK-3";
export const PLAN = "docs/02/CONTEXT.md", CHECK = "docs/04/CONTEXT.md";
export const INPUT = "docs/input.md", PRIOR = "docs/prior.md", APPROVAL = "docs/approval.md";
export const OLD = "runs/old.md", HEAD = "runs/head.md";
export const base = { repository: "repo", worktree: "wt", revision: "rev", policy: "v1" };
export const stage = (id, inputs = []) => `---\nstage: ${id}\nrequiredInputs: [${inputs.join(", ")}]\n---\n`;
const hash = (bytes, kind) => createHash(kind === "local" ? "sha256" : "sha1")
  .update(kind === "local" ? "" : `blob ${bytes.length}\0`).update(bytes).digest("hex");
export const origin = (kind, path, text, anchor) =>
  ({ kind, path, oid: hash(Buffer.from(text), kind), ...(anchor ? { anchor } : {}) });
export const dep = (taskId, required) => ({ taskId, required, condition: { stage: "plano" } });
export const approval = { decision: "aprovada", scope: "orientacao_arquitetural", source: `${APPROVAL}#approval` };

export function fixture(kind = "git", required = true) {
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

export function chain(f, taskId = CHILD, headPath = HEAD, headText = "head bytes") {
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

export function observePriorInput(f, status, required) {
  f.task(SIDE, { stage: { id: "validacao", contract: CHECK }, inputs: { plano: PRIOR } });
  f.documents.set(PRIOR, { status });
  f.task(ROOT, { approval, dependencies: [dep(CHILD, true), dep(SIDE, required)] });
  const result = f.result();
  assert.ok(f.calls.includes(PRIOR));
  return result;
}

export function observeReceiptPath(f, docTaskId, receiptTaskId) {
  const path = taskPath(receiptTaskId);
  chain(f, CHILD, path);
  f.task(docTaskId, { stage: { id: "validacao", contract: CHECK }, inputs: { plano: path } });
  f.task(ROOT, { approval, dependencies: [dep(CHILD, true), dep(docTaskId, false), dep(receiptTaskId, false)] });
  const result = f.result();
  assert.equal(f.calls.filter((call) => call === path).length, 2);
  return result;
}
