import { readStageDeclaration } from "./stage-declaration.js";

export const STAGES = Object.freeze(["diagnostico", "plano", "implementacao", "validacao"]);
export const DOCUMENT_BYTES = 64 * 1024;
const PLAN = "docs/workflows/icm/02-plano/CONTEXT.md";
const PLAN_FALLBACK = "Se não existir execução local, usar o pedido e o diagnóstico referidos pela ficha canónica e assinalar a ausência dos artefactos locais.";
const decoder = new TextDecoder("utf-8", { fatal: true });
const invalid = (reason) => ({ status: "invalid", reason });
const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const shape = (value, required, optional = []) => record(value)
  && required.every((key) => Object.hasOwn(value, key))
  && Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
const inputName = (value) => /^[a-z][a-z0-9]{0,47}$/.test(value);
export const validTaskId = (id) => typeof id === "string" && id.length <= 64 && /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$/.test(id);

export function taskReference(value) {
  if (typeof value !== "string" || value.length > 1024) return null;
  const [path, anchor, extra] = value.split("#");
  if (extra !== undefined || !/\.md$/u.test(path) || !path.split("/").every((part) =>
    /^[A-Za-z0-9][A-Za-z0-9_.-]*$/u.test(part) && !part.endsWith("."))) return null;
  if (anchor !== undefined && !/^[\p{L}\p{M}\p{N}_-]+$/u.test(anchor)) return null;
  return anchor === undefined ? { path } : { path, anchor };
}

function decode(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected bounded UTF-8 bytes");
  return decoder.decode(bytes);
}

function markdown(text) {
  const lines = [], json = [];
  let fence = null;
  for (const line of text.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/.exec(line);
    if (!fence) {
      if (!marker) lines.push(line);
      else fence = { delimiter: marker[1], json: marker[2].trim() === "json", body: [] };
    } else if (marker && marker[1][0] === fence.delimiter[0]
        && marker[1].length >= fence.delimiter.length && !marker[2].trim()) {
      if (fence.json) json.push(fence.body.join("\n"));
      fence = null;
    } else if (fence.json) fence.body.push(line);
  }
  return { lines, json, incomplete: Boolean(fence?.json) };
}

// JSON.parse checks grammar, then a token pass rejects duplicate decoded keys at every depth.
function uniqueJson(text) {
  const value = JSON.parse(text);
  const stack = [];
  const tokens = /"(?:[^"\\]|\\[\s\S])*"|[{}\[\]:,]|[^\s{}\[\]:,"]+/gu;
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    if (token === "{" || token === "[") {
      if (stack.length === 24) throw new RangeError("Excess JSON nesting");
      stack.push(token === "{" ? new Set() : null);
    } else if (token === "}" || token === "]") stack.pop();
    else if (token[0] === '"' && stack.at(-1)) {
      let at = match.index + token.length;
      while (at < text.length && /[ \r\n\t]/.test(text[at])) at += 1;
      if (text[at] !== ":") continue;
      const key = JSON.parse(token);
      if (stack.at(-1).has(key)) throw new SyntaxError("Duplicate JSON key");
      stack.at(-1).add(key);
    }
  }
  return value;
}

function validDependencies(dependencies) {
  if (!Array.isArray(dependencies)) return false;
  const seen = new Set();
  for (const dependency of dependencies) {
    if (!shape(dependency, ["taskId", "required", "condition"]) || !validTaskId(dependency.taskId)
        || seen.has(dependency.taskId) || typeof dependency.required !== "boolean"
        || !shape(dependency.condition, ["stage"]) || !STAGES.includes(dependency.condition.stage)) return false;
    seen.add(dependency.taskId);
  }
  return true;
}

function validTask(value) {
  return shape(value, ["schema", "taskId", "stage", "state", "inputs", "dependencies"],
    ["approval", "nextTaskId", "executionId"])
    && value.schema === "nexus-icm-task/v1" && validTaskId(value.taskId)
    && shape(value.stage, ["id", "contract"]) && STAGES.includes(value.stage.id)
    && typeof value.stage.contract === "string" && value.state === "orientacao_aprovada"
    && record(value.inputs) && Object.entries(value.inputs).every(([key, ref]) => inputName(key) && typeof ref === "string")
    && validDependencies(value.dependencies)
    && (!Object.hasOwn(value, "nextTaskId") || validTaskId(value.nextTaskId))
    && (!Object.hasOwn(value, "executionId") || (typeof value.executionId === "string" && /^[a-z0-9](?:[a-z0-9-]{0,63})$/.test(value.executionId)))
    && (!Object.hasOwn(value, "approval") || (shape(value.approval, ["decision", "scope", "source"])
      && value.approval.decision === "aprovada" && value.approval.scope === "orientacao_arquitetural"
      && typeof value.approval.source === "string"));
}

export function readTaskDeclaration(bytes, taskId) {
  if (bytes?.byteLength > DOCUMENT_BYTES) return invalid("limit_exceeded");
  let value;
  try {
    const { json, incomplete } = markdown(decode(bytes));
    if (json.length !== 1 || incomplete) return invalid("invalid_task_metadata");
    value = uniqueJson(json[0]);
  } catch {
    return invalid("invalid_task_metadata");
  }
  if (!validTask(value)) return invalid("invalid_task_metadata");
  if (value.taskId !== taskId) return invalid("identity_mismatch");
  const contract = taskReference(value.stage.contract);
  const references = [...Object.values(value.inputs), ...(value.approval ? [value.approval.source] : [])];
  if (!contract?.path.endsWith("/CONTEXT.md") || references.some((ref) => !taskReference(ref))) return invalid("reference_denied");
  return { status: "verified", value };
}

const names = {
  normalizeStageInputNames: (items) => items.length <= 16 && items.every(inputName)
    && new Set(items).size === items.length ? items.sort() : null,
  safeDependencyId: (id) => STAGES.includes(id)
};

export function readTaskStage(bytes, id, path) {
  if (bytes?.byteLength > DOCUMENT_BYTES) return invalid("limit_exceeded");
  try {
    const text = decode(bytes);
    const result = readStageDeclaration(text, id, { proposedTransition: true }, names);
    if (!result.required) return invalid("invalid_contract");
    if (Object.keys(result).length > 1) return { status: "unknown", reason: "source_unavailable" };
    const fallback = id === "plano" && path === PLAN && result.required.join(",") === "diagnostico,pedido"
      && markdown(text).lines.some((line) => line.includes(PLAN_FALLBACK)) ? result.required : [];
    return { status: "verified", value: { required: result.required, fallback } };
  } catch {
    return invalid("invalid_contract");
  }
}

export function checkTaskAnchor(bytes, anchor) {
  try {
    const text = decode(bytes);
    if (anchor === undefined) return "verified";
    const matches = markdown(text).lines.filter((line) => {
      const heading = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
      return heading?.[1].toLowerCase().replace(/[^\p{L}\p{M}\p{N}_ -]/gu, "").replace(/ /g, "-") === anchor;
    });
    return matches.length === 1 ? "verified" : matches.length ? "invalid" : "missing";
  } catch {
    return "invalid";
  }
}

const sameOrigin = (left, right) => left?.path === right?.path && left?.anchor === right?.anchor
  && typeof left?.oid === "string" && left.oid === right?.oid;
const ordinal = (left, right) => left < right ? -1 : left > right ? 1 : 0;
const receiptId = (id) => typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,63}$/.test(id);

function boundReceipt(receipt, binding) {
  if (!sameOrigin(receipt.contract, binding?.contract) || !Array.isArray(binding?.inputs) || !Array.isArray(receipt.inputs)
      || receipt.inputs.length !== binding.inputs.length || receipt.inputs.length > 16
      || !receipt.inputs.every((item) => item && typeof item.name === "string")) return false;
  const inputs = [...receipt.inputs].sort((a, b) => ordinal(a.name, b.name));
  return inputs.every((entry, i) => entry.name === binding.inputs[i]?.name
    && sameOrigin(entry.source, binding.inputs[i]?.source));
}

function receiptHead(applicable) {
  if (!applicable.size) return null;
  const highest = Math.max(...[...applicable.values()].map(({ rank }) => rank));
  const superseded = new Set();
  for (const start of applicable.values()) {
    const chain = new Set([start.receipt.id]);
    let node = start;
    while (node.receipt.previous !== null) {
      const previous = applicable.get(node.receipt.previous);
      if (!previous || previous.rank > node.rank || chain.has(previous.receipt.id)) return null;
      chain.add(previous.receipt.id);
      superseded.add(previous.receipt.id);
      node = previous;
    }
  }
  const latest = [...applicable.values()].filter(({ receipt, rank }) => rank === highest && !superseded.has(receipt.id));
  return latest.length === 1 ? latest[0] : null;
}

function receiptChain(head, applicable) {
  const chain = [];
  for (let node = head; node;) {
    chain.push(node);
    node = applicable.get(node.receipt.previous);
  }
  return chain;
}

// Operates on observations in scope, not on a receipt's claim that its prerequisites were verified.
export function selectTaskReceipt(observed, declared, base, current) {
  if (!declared.executionId || observed?.status === "missing") return { status: "missing" };
  if (["stale", "ambiguous", "invalid"].includes(observed?.status)) return { status: observed.status };
  if (observed?.status !== "verified" || !Array.isArray(observed.items) || observed.items.length > 32) return { status: "unknown" };
  const applicable = new Map(), ids = new Set();
  let stale = false, unknown = false, ambiguous = false;
  const stage = STAGES.indexOf(declared.stage.id);
  for (const receipt of observed.items) {
    if (!receipt || !receiptId(receipt.id) || receipt.taskId !== declared.taskId || receipt.executionId !== declared.executionId
        || (receipt.previous !== null && !receiptId(receipt.previous))) {
      unknown = true;
      continue;
    }
    if (ids.has(receipt.id)) ambiguous = true;
    ids.add(receipt.id);
    if (receipt.repository !== base?.repository || receipt.worktree !== base?.worktree || receipt.revision !== base?.revision) {
      stale = true;
      continue;
    }
    const rank = STAGES.indexOf(receipt.stage);
    if (rank < 0 || !receipt.source?.oid || !taskReference(receipt.source.path)) {
      unknown = true;
      continue;
    }
    if (rank > stage) continue;
    const binding = rank === stage ? current : observed.bindings?.get(receipt.stage);
    if (!boundReceipt(receipt, binding)) {
      unknown = true;
      continue;
    }
    applicable.set(receipt.id, { receipt, rank, priorBinding: rank === stage ? null : binding });
  }
  if (unknown || ambiguous) return { status: unknown ? "unknown" : "ambiguous" };
  if (!applicable.size) return { status: stale ? "stale" : "missing" };
  const head = receiptHead(applicable);
  if (!head) return { status: "ambiguous" };
  const chain = receiptChain(head, applicable);
  const stages = STAGES.filter((stage) => chain.some(({ receipt }) => receipt.stage === stage));
  return { status: "verified", chain, stages };
}
