import {
  checkTaskAnchor, DOCUMENT_BYTES, readTaskDeclaration, readTaskStage, selectTaskReceipt, STAGES, taskReference, validTaskId
} from "./task-declarations.js";
import { collectTaskProvenance, directKind, finaliseTaskProvenance } from "./task-provenance.js";

export const ICM_TASK_LIMITS = Object.freeze({ documentBytes: DOCUMENT_BYTES, totalBytes: 512 * 1024,
  documents: 32, references: 32, depth: 8 });
export const taskPath = (id) => `coordenacao/tarefas/${id}.md`;
const ordinal = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const unobserved = { status: "unknown" };
const statuses = new Set(["verified", "missing", "unknown"]);
const capabilityNames = ["documentation", "structure", "contracts", "catalogue", "tasks", "conventions", "key"];
const fatalObservationReasons = ["limit_exceeded", "reference_denied"];

export function classifyIcmSupport(observations = {}) {
  const capabilities = Object.fromEntries(capabilityNames.map((name) => {
    const item = observations[name];
    return [name, statuses.has(item?.status) ? { status: item.status, source: item.source ?? null, base: item.base ?? null }
      : { status: "unknown", source: null, base: null }];
  }));
  const verified = (...names) => names.every((name) => capabilities[name].status === "verified");
  let level = null;
  if (verified("contracts", "catalogue", "tasks", "conventions")) level = 3;
  else if (verified("contracts")) level = 2;
  else if (verified("documentation") && capabilities.contracts.status === "missing") level = 1;
  else if (["documentation", "structure", "contracts"].every((name) => capabilities[name].status === "missing")) level = 0;
  return { level, capabilities, multiRepository: "not_evaluated" };
}

function limitsFor(policy) {
  return Object.fromEntries(Object.entries(ICM_TASK_LIMITS).map(([name, maximum]) => {
    const value = policy?.limits?.[name];
    return [name, Number.isSafeInteger(value) && value >= 0 ? Math.min(value, maximum) : maximum];
  }));
}

function refusal(reason, readiness = "indeterminate", resolution = "refused") {
  return { resolution, reason, readiness };
}

function accessRefusal(observations) {
  if (observations?.access === "changed") return refusal("access_changed");
  if (observations?.access !== "verified") return refusal("access_denied", "blocked");
  if (observations.baseChanged) return refusal("base_changed");
  return null;
}

function collect(limits, base) {
  let bytes = 0, references = 0, conflict = false;
  const documents = new Map(), keys = new Map(), diagnostics = new Map(), optional = [];
  const deniedPaths = new Set(), absentDocuments = new Set();
  const limit = { status: "limit", reason: "limit_exceeded" };
  function *read(path, depth, kind, id) {
    if (conflict) return unobserved;
    if (depth > limits.depth || (depth > 0 && ++references > limits.references)) return limit;
    if (kind === "task" && keys.has(id)) return keys.get(id);
    const cached = documents.get(path);
    const cachedSource = cached?.status === "verified" ? cached.source : null;
    if (kind === "document" && cached && (!cached.coverage || cached.coverage === "unique")) return cached;
    if (!cached && documents.size >= limits.documents) return limit;
    const maxBytes = Math.min(limits.documentBytes, limits.totalBytes - bytes);
    let value = (yield { kind, id, path, maxBytes }) ?? unobserved;
    if (value.status === "verified" && value.source) {
      if (value.source.path !== path) value = unobserved;
      else if (cachedSource) {
        // A document read supplies bytes, not proof of the catalogue's key coverage.
        conflict = cachedSource.oid !== value.source.oid || cached.bytes?.byteLength !== value.bytes?.byteLength
          || directKind(cachedSource, base) !== directKind(value.source, base);
        value = conflict ? unobserved : { ...value, bytes: cached.bytes };
      } else if (value.bytes?.byteLength > maxBytes) value = limit;
      else bytes += value.bytes?.byteLength ?? 0;
    }
    if (value.status === "denied") deniedPaths.add(path);
    const absentKey = kind === "task" && value.status === "verified" && value.coverage === "absent";
    if (value.status === "missing" || absentKey) absentDocuments.add(path);
    // Metadata on an inconclusive observation cannot displace a verified identity.
    if (!cachedSource || (value.status === "verified" && value.source)) documents.set(path, value);
    if (kind === "task") keys.set(id, value);
    return value;
  }
  function note(code, reference, required, { effect = "indeterminate", chain, withheld } = {}) {
    const severity = effect === "blocked" ? 2 : /(?:unverified|unavailable|insufficient|exceeded)$/.test(code) ? 0 : 1;
    const key = JSON.stringify([code, reference, required, chain]);
    if (!diagnostics.has(key)) {
      diagnostics.set(key, { code, reference, required, effect, severity, withheld, ...(chain ? { chain } : {}) });
    }
  }
  // A later optional observation or a competing limit must not make a denied path visible.
  const visibleReference = (reference, withheld = null) =>
    deniedPaths.has(taskReference(reference)?.path) ? withheld : reference;
  return { read, note, optional, documents, absentDocuments, diagnostics, visibleReference,
    hasSourceConflict: () => conflict };
}

function taskIssue(observed) {
  if (observed.status === "limit") return "limit_exceeded";
  if (observed.status === "denied") return "reference_denied";
  if (observed.status === "unavailable") return "source_unavailable";
  if (observed.coverage === "ambiguous") return "task_ambiguous";
  if (observed.coverage === "absent" && observed.status === "verified") return "task_not_found";
  if (observed.coverage !== "unique") return "catalog_coverage_insufficient";
  if (observed.status !== "verified" || !observed.source?.oid) return "source_unavailable";
  return null;
}

function *readReference(ctx, reference, depth) {
  const target = taskReference(reference);
  if (!target) return { status: "invalid", reason: "reference_denied" };
  const observed = yield* ctx.read(target.path, depth, "document");
  if (observed.status === "denied") return { status: "invalid", reason: "reference_denied" };
  if (observed.status === "limit") return { status: "unknown", reason: "limit_exceeded" };
  if (observed.status === "missing") return { status: "missing" };
  if (observed.status !== "verified" || !observed.source?.oid) return unobserved;
  const status = checkTaskAnchor(observed.bytes, target.anchor);
  return status === "verified" ? { status, bytes: observed.bytes, source: { ...target, oid: observed.source.oid } }
    : { status, ...(status === "invalid" ? { reason: "reference_ambiguous" } : {}) };
}

function *inputsFor(ctx, task, contract, { depth, required }) {
  const inputs = [];
  for (const name of contract.required) {
    const reference = Object.hasOwn(task.inputs, name) ? task.inputs[name] : null;
    const result = reference ? yield* readReference(ctx, reference, depth) : { status: "missing" };
    const admitted = result.reason === "reference_denied" ? null : reference;
    if (result.status !== "verified") {
      const code = result.reason ?? (result.status === "missing" ? "input_missing" : "input_unverified");
      const effect = result.status === "missing" ? "blocked" : "indeterminate";
      ctx.note(code, admitted ?? name, required, { effect, withheld: name });
    }
    inputs.push({ name, required: true, reference: admitted, status: result.status, source: result.source ?? null });
  }
  return inputs;
}

function *taskEvidence(ctx, task, stage, { depth, required }) {
  const run = `${task.taskId}:${task.executionId}`;
  const receiptObservation = task.executionId ? ctx.receipts?.get(run) : null;
  const receipt = selectTaskReceipt(receiptObservation, task, ctx.base, { contract: stage.source, inputs: stage.inputs });
  const bad = { unknown: "evidence_unverified", stale: "evidence_stale", ambiguous: "evidence_ambiguous", invalid: "evidence_unverified" };
  const fallback = stage.fallback.length > 0 && (receipt.status === "missing"
    || receipt.status === "unknown" && (!receiptObservation || receiptObservation.status === "unknown"));
  const unresolved = task.executionId && receipt.status !== "verified";
  if (unresolved) {
    const code = bad[receipt.status] ?? "evidence_missing";
    const effect = ["missing", "stale"].includes(receipt.status) ? "blocked" : "indeterminate";
    ctx.note(code, task.executionId, required, { effect });
    // A conflicting, stale or invalid receipt is not a licence to substitute a documentary summary.
    if (!fallback) return { evidence: null, approval: null, fallback, stages: [] };
  }
  let approval = null;
  if (task.approval) {
    const observed = yield* readReference(ctx, task.approval.source, depth);
    if (observed.status === "verified") approval = { ...task.approval, source: observed.source };
    else {
      const admitted = observed.reason === "reference_denied" ? task.taskId : task.approval.source;
      ctx.note(observed.reason ?? "evidence_unverified", admitted, required, { withheld: task.taskId });
    }
  }
  const stages = receipt.stages ?? (approval && !unresolved && task.stage.id === "plano" ? ["plano"] : []);
  const proof = receipt.chain ? ctx.provenance.track(run, receipt.chain, required) : null;
  return { approval, fallback, stages, proof, evidence: approval
    ? { type: "documentary", stage: task.stage.id, source: approval.source, gaps: ["technical_receipt_unobserved"] } : null };
}

function *dependencyFor(ctx, dependency, active, required) {
  const { taskId } = dependency;
  const reference = taskPath(taskId);
  const entry = { ...dependency, reference, status: "unknown", source: null };
  if (active.includes(taskId)) {
    ctx.note("dependency_cycle", reference, required, { effect: "blocked", chain: [...active, taskId], withheld: taskId });
    return { ...entry, status: "invalid" };
  }
  const child = yield* visit(ctx, taskId, active, required);
  ctx.finalise.push(() => applyDependency(ctx, entry, child, required));
  return entry;
}

function applyDependency(ctx, entry, child, required) {
  const { taskId, condition, reference } = entry;
  let code;
  if (child.issue === "task_not_found") code = "dependency_missing";
  else if (child.issue) code = fatalObservationReasons.includes(child.issue) ? child.issue : "dependency_unverified";
  else if (child.dependencies.some((item) => item?.required && item.status === "invalid")) {
    return Object.assign(entry, { status: "invalid", source: child.source });
  }
  else if (ctx.provenance.issue(child.source) || ctx.provenance.issue(child.contract)) code = "dependency_unverified";
  else if (STAGES.indexOf(child.declared.stage) < STAGES.indexOf(condition.stage)) code = "dependency_incomplete";
  else if (!child.stages.includes(condition.stage)) code = "dependency_unverified";
  if (!code) return Object.assign(entry, { status: "verified", source: child.source });
  const blocked = code === "dependency_incomplete" || code === "dependency_missing";
  const admitted = code === "reference_denied" ? null : reference;
  ctx.note(code, admitted ?? taskId, required, { effect: blocked ? "blocked" : "indeterminate", withheld: taskId });
  Object.assign(entry, { reference: admitted, status: blocked ? "missing" : "unknown", source: child.source ?? null });
}

function *visit(ctx, id, active, required) {
  const path = taskPath(id), depth = active.length;
  const observed = yield* ctx.read(path, depth, "task", id);
  const issue = taskIssue(observed);
  if (issue) return { issue };
  ctx.finalise.push(() => ctx.provenance.use({ path }, { taskId: id, role: "task" }));
  const task = readTaskDeclaration(observed.bytes, id);
  if (task.status !== "verified") return { issue: task.reason, source: observed.source };
  const declared = task.value;
  const stage = yield* readReference(ctx, declared.stage.contract, depth + 1);
  if (stage.status !== "verified") return { issue: stage.reason ?? "source_unavailable", source: observed.source };
  ctx.finalise.push(() => {
    if (!ctx.provenance.issue(observed.source)) {
      ctx.provenance.use(stage.source, { taskId: id, role: "contract", stage: declared.stage.id });
    }
  });
  const contract = readTaskStage(stage.bytes, declared.stage.id, stage.source.path);
  if (contract.status !== "verified") return { issue: contract.reason, source: observed.source };
  const nextActive = [...active, id];
  const scope = { depth: depth + 1, required };
  const inputs = yield* inputsFor(ctx, declared, contract.value, scope);
  const stageEvidence = { source: stage.source, inputs, fallback: contract.value.fallback };
  const { proof, fallback, ...evidence } = yield* taskEvidence(ctx, declared, stageEvidence, scope);
  const dependencies = [];
  for (const dependency of [...declared.dependencies].sort((a, b) => ordinal(a.taskId, b.taskId))) {
    const index = dependencies.length;
    dependencies.push(null);
    if (dependency.required) dependencies[index] = yield* dependencyFor(ctx, dependency, nextActive, required);
    else ctx.optional.push(function *() { dependencies[index] = yield* dependencyFor(ctx, dependency, nextActive, false); });
  }
  const node = { source: observed.source, contract: stage.source,
    declared: { stage: declared.stage.id, state: declared.state },
    inputs, dependencies, ...evidence,
    next: declared.nextTaskId ? { taskId: declared.nextTaskId } : null };
  ctx.finalise.push(() => finaliseTaskProvenance(ctx, node, { proof, fallback, stageEvidence, declared }, required));
  return node;
}

function sortedDiagnostics(values) {
  return [...values].sort((a, b) => a.severity - b.severity || ordinal(a.reference, b.reference)
    || ordinal(a.code, b.code) || Number(b.required) - Number(a.required) || ordinal(JSON.stringify(a.chain), JSON.stringify(b.chain)));
}

function projectIssue(issue, base, source) {
  const resolution = { task_not_found: "not_found", task_ambiguous: "ambiguous", source_unavailable: "unavailable",
    catalog_coverage_insufficient: "unavailable", limit_exceeded: "unavailable" }[issue] ?? "refused";
  return { ...refusal(issue, issue === "task_not_found" ? "blocked" : "indeterminate", resolution), base, source: source ?? null };
}

// Both callers share the same bounded order: the I/O adapter supplies observations, never directs the walk.
export function *observeTaskResumption(input, observations, policy) {
  const denied = accessRefusal(observations);
  if (denied) return denied;
  if (!validTaskId(input?.taskId)) return refusal("invalid_id", "blocked");
  const { base: observedBase, receipts, receiptProvenance } = observations;
  const ctx = { ...collect(limitsFor(policy), observedBase), base: observedBase, receipts, finalise: [] };
  ctx.provenance = collectTaskProvenance({ ...ctx, observed: receiptProvenance });
  const task = yield* visit(ctx, input.taskId, [], true);
  const requiredDocuments = new Set(ctx.documents.keys());
  for (const follow of ctx.optional) yield* follow();
  const lateRefusal = accessRefusal(observations);
  if (lateRefusal) return lateRefusal;
  if (ctx.hasSourceConflict()) return refusal("base_changed");
  // Required decisions are committed only after optional reads can no longer disclose a denied path.
  ctx.provenance.settle(requiredDocuments);
  for (const finalise of ctx.finalise) finalise();
  const contents = [...ctx.documents].filter(([path, doc]) =>
    ctx.visibleReference(path) && doc.status === "verified" && doc.source?.oid)
    .sort(([a], [b]) => ordinal(a, b)).map(([path, doc]) => ({ path, oid: doc.source.oid }));
  const base = { ...ctx.base, contents, provenance: ctx.provenance.project() };
  if (task.issue) return projectIssue(task.issue, base, task.source);
  const diagnostics = sortedDiagnostics([...ctx.diagnostics.values()].map(({ withheld, ...item }) =>
    ({ ...item, reference: ctx.visibleReference(item.reference, withheld) })));
  const fatal = fatalObservationReasons.map((code) => diagnostics.find((item) => item.required && item.code === code))
    .find(Boolean);
  const primary = fatal ?? diagnostics.find((item) => item.required);
  const readiness = diagnostics.some((item) => item.required && item.effect === "indeterminate") ? "indeterminate"
    : primary ? "blocked" : "ready_for_review";
  for (const item of [...task.inputs, ...task.dependencies]) {
    item.reference = ctx.visibleReference(item.reference);
    if (item.source && !ctx.visibleReference(item.source.path)) item.source = null;
  }
  const { contract, stages, ...projection } = task;
  const key = !ctx.provenance.issue(task.source) ? { status: "verified", source: task.source, base } : undefined;
  const contracts = key && !ctx.provenance.issue(contract) ? { status: "verified", source: contract, base } : undefined;
  return { resolution: fatal ? projectIssue(primary.code).resolution : "resolved", reason: primary?.code ?? null,
    readiness, base, ...projection, diagnostics: diagnostics.map(({ severity, effect, ...item }) => item),
    icm: classifyIcmSupport({ contracts, key }) };
}

export function resolveTaskResumption(input, observations, policy) {
  const walk = observeTaskResumption(input, observations, policy);
  let step = walk.next();
  while (!step.done) {
    const { kind, id, path } = step.value;
    step = walk.next(kind === "task" ? observations.tasks?.get(id) : observations.documents?.get(path));
  }
  return step.value;
}
