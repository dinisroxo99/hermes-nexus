import { taskReference } from "./task-declarations.js";

const ordinal = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const gitOid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const digest = /^[0-9a-f]{64}$/u;
const controls = /[\u0000-\u0020\u007f]/u;
const inputName = /^[a-z][a-z0-9]{0,47}$/u;
const baseFields = ["repository", "worktree", "revision", "policy"];
const inconclusive = new Set(["unknown", "unavailable", "limit"]);
const sameBase = (left, right) => baseFields.every((field) =>
  typeof left?.[field] === "string" && left[field].length > 0 && left[field] === right?.[field]);
const mapValue = (map, key) => map instanceof Map ? map.get(key) : undefined;

function canonicalPath(path) {
  const reference = taskReference(path);
  return reference && reference.anchor === undefined && !controls.test(path);
}

function origin(source, anchorAllowed = true) {
  const { kind, path, oid, anchor } = source ?? {};
  if (!canonicalPath(path) || typeof oid !== "string" || controls.test(oid)) return null;
  if (!(kind === "git" ? gitOid.test(oid) : kind === "local" && digest.test(oid))) return null;
  if (anchor !== undefined && (!anchorAllowed || typeof anchor !== "string" || controls.test(anchor)
      || taskReference(`${path}#${anchor}`)?.anchor !== anchor)) return null;
  return { kind, path, oid, ...(anchor === undefined ? {} : { anchor }) };
}

export const directKind = (source, base) => source?.kind === undefined && base?.kind === "git" ? "git" : source?.kind;
const identity = (source) => JSON.stringify([source.kind, source.oid]);
const sameContent = (a, b) => a && b && a.kind === b.kind && a.oid === b.oid;
const sameOrigin = (a, b) => sameContent(a, b) && a.path === b.path && a.anchor === b.anchor;

function completeInputs(inputs, observed) {
  const names = new Set(inputs.map(({ name }) => name));
  return observed instanceof Map && observed.size === names.size && names.size === inputs.length
    && [...names].every((name) => observed.has(name));
}

function receiptClaims({ receipt, priorBinding }, observation, direct) {
  const { taskId, executionId, id: receiptId, stage } = receipt;
  const proof = observation?.status === "verified" && observation.stage === stage
    && observation.previous === receipt.previous ? observation : null;
  const complete = completeInputs(receipt.inputs, proof?.inputs);
  const claim = (role, declared, observed, { binding, input } = {}) => {
    const source = origin(declared, role !== "receipt");
    const trusted = origin(observed, role !== "receipt");
    const bindingMatches = role === "receipt" || (priorBinding ? sameOrigin(source, origin(binding))
      : sameContent(source, direct.get(source?.path)));
    const admitted = complete && bindingMatches && (input === undefined || inputName.test(input) && !controls.test(input));
    const use = { taskId, role, stage, executionId, receiptId, ...(input === undefined ? {} : { input }) };
    return { path: declared?.path, source: sameOrigin(source, trusted) ? trusted : null, admitted, use };
  };
  return [claim("receipt", receipt.source, proof?.source),
    claim("receipt_contract", receipt.contract, proof?.contract, { binding: priorBinding?.contract }),
    ...receipt.inputs.map(({ name, source }) => claim("receipt_input", source, mapValue(proof?.inputs, name),
      { binding: priorBinding?.inputs.find((item) => item.name === name)?.source, input: name }))];
}

function reconcile(chains, { base, observed, documents, absentDocuments, visibleReference }, requiredDocuments) {
  const direct = new Map(), identities = new Map();
  function record(source) {
    if (!source) return;
    if (!identities.has(source.path)) identities.set(source.path, new Set());
    identities.get(source.path).add(identity(source));
  }
  for (const [path, doc] of documents) {
    if (doc.status !== "verified" || !(doc.bytes instanceof Uint8Array) || !visibleReference(path)) continue;
    const source = origin({ path, oid: doc.source?.oid, kind: directKind(doc.source, base) }, false);
    if (!source) continue;
    direct.set(path, source);
    record(source);
  }
  const runs = sameBase(base, observed?.base) ? observed.runs : null;
  for (const item of chains) {
    const run = mapValue(runs, item.run);
    item.claims = item.chain.flatMap((node) => {
      const proof = mapValue(run, node.receipt.id);
      if (proof?.status === "denied") item.denied = true;
      return receiptClaims(node, proof, direct);
    });
    for (const { source } of item.claims) if (source && visibleReference(source.path)) record(source);
  }
  const conflicts = new Set([...identities].filter(([, values]) => values.size > 1).map(([path]) => path));
  // An inconclusive optional lookup cannot contradict an attestation or erase a previous absence.
  const blocksProof = (path, required) => absentDocuments.has(path) || (documents.has(path) && !direct.has(path)
    && !(required && !requiredDocuments.has(path) && inconclusive.has(documents.get(path).status)));
  for (const item of chains) {
    if (item.denied || item.claims.some(({ path }) => canonicalPath(path) && !visibleReference(path))) {
      item.failure = "reference_denied";
    } else if (item.claims.some(({ source, admitted }) => !admitted || !source || conflicts.has(source.path)
      || blocksProof(source.path, item.required))) {
      item.failure = "evidence_unverified";
    } else {
      item.source = item.claims[0].source;
    }
  }
  return { direct, conflicts };
}

function project(claims) {
  const entries = new Map();
  for (const { source, use } of claims) {
    const { path, anchor, kind, oid } = source;
    const key = JSON.stringify([path, anchor ?? "", kind, oid]);
    if (!entries.has(key)) entries.set(key, { source, uses: new Map() });
    // The ordered tuple is independent of receipt field insertion order.
    const consumer = JSON.stringify([use.taskId, use.role, use.stage, use.executionId, use.receiptId, use.input]);
    entries.get(key).uses.set(consumer, use);
  }
  return [...entries.values()].sort((a, b) => ordinal(a.source.path, b.source.path)
    || ordinal(a.source.anchor ?? "", b.source.anchor ?? "")).map(({ source, uses }) => {
    const { oid, ...reference } = source;
    return { ...reference, ...(source.kind === "git" ? { oid } : { digest: oid }),
      usedBy: [...uses.keys()].sort(ordinal).map((key) => uses.get(key)) };
  });
}

// The only technical authority is the separate, scoped observation; this collector performs no reads.
export function collectTaskProvenance(context) {
  const chains = [], claims = [];
  let ledger;
  function pathIssue(reference) {
    const path = reference?.path;
    if (path && !context.visibleReference(path)) return "reference_denied";
    return ledger.conflicts.has(path) ? "evidence_unverified" : null;
  }
  return {
    pathIssue,
    issue(reference) {
      return pathIssue(reference) ?? (ledger.direct.has(reference?.path) ? null : "evidence_unverified");
    },
    track(run, chain, required) {
      const item = { run, chain, required };
      chains.push(item);
      return item;
    },
    settle(requiredDocuments) { ledger = reconcile(chains, context, requiredDocuments); },
    use(reference, use) {
      const source = ledger.direct.get(reference?.path);
      if (source && !pathIssue(reference)) claims.push({ source: origin({ ...source, anchor: reference.anchor }), use });
    },
    project() {
      const technical = chains.flatMap((item) => item.failure ? [] : item.claims);
      return project([...claims.filter(({ source }) => source), ...technical]);
    }
  };
}

function applyInputs(ctx, node, { fallback, proof, declared, stageEvidence }, required) {
  const bound = proof && !proof.failure && node.stages.includes(declared.stage.id);
  const canUse = fallback || bound;
  for (const item of node.inputs) {
    if (item.status !== "verified") continue;
    const pathIssue = ctx.provenance.pathIssue(item.source);
    const issue = canUse ? ctx.provenance.issue(item.source) : pathIssue;
    if (pathIssue === "reference_denied") {
      ctx.note(pathIssue, item.name, required);
      Object.assign(item, { status: "invalid", source: null, reference: null });
    } else if (canUse && !issue) {
      ctx.provenance.use(item.source, { taskId: declared.taskId, role: "input", stage: declared.stage.id, input: item.name });
    } else {
      Object.assign(item, { status: "unknown", source: null });
      if (issue || (proof && !proof.failure) || !stageEvidence.fallback.includes(item.name)) {
        ctx.note(pathIssue ?? "input_unverified", item.reference, required, { withheld: item.name });
      }
    }
    // Missing origin alone withholds the summary, not an independently verified approval.
    if (pathIssue && fallback) node.stages = [];
  }
}

export function finaliseTaskProvenance(ctx, node, evidence, required) {
  const { proof, declared } = evidence;
  const { taskId, executionId } = declared;
  const { issue, pathIssue } = ctx.provenance;
  const taskIssue = issue(node.source), contractIssue = issue(node.contract);
  const approvalIssue = node.approval && issue(node.approval.source);
  const direct = [taskIssue, contractIssue].includes("reference_denied") ? "reference_denied" : taskIssue ?? contractIssue;
  if (approvalIssue) {
    node.approval = null;
    if (!proof && node.evidence?.type === "documentary") Object.assign(node, { evidence: null, stages: [] });
    ctx.note(approvalIssue, taskId, required);
  }
  if (proof) proof.failure = direct === "reference_denied" ? direct : proof.failure ?? direct;
  if (proof?.failure || direct) {
    ctx.note(proof?.failure || direct, executionId ?? taskId, required);
    Object.assign(node, { stages: [], evidence: null, approval: null });
  } else if (proof) {
    node.evidence = { type: "technical", stage: proof.chain[0].receipt.stage, source: proof.source, gaps: [] };
  }
  if (pathIssue(node.source)) {
    Object.assign(node, { source: null, declared: null, next: null, contract: null, inputs: [], dependencies: [] });
    return;
  }
  if (node.approval) ctx.provenance.use(node.approval.source, { taskId, role: "approval", stage: declared.stage.id });
  applyInputs(ctx, node, { ...evidence, fallback: evidence.fallback && !direct }, required);
}
