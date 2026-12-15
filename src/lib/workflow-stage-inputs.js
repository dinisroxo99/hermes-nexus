import { isMap, isScalar, isSeq, parseDocument } from "yaml";
import { normalizeStageInputNames, safeDependencyId } from "./task-context-policy.js";

const HEADER_BYTES = 2048;

const unknown = (reason) => ({ status: "unknown", reason });
const plainNode = (node) => !node.anchor && !node.tag;
const literal = (node) => isScalar(node) && plainNode(node) && typeof node.value === "string";

function stageList(node) {
  if (!isSeq(node) || !plainNode(node) || node.items.length > 8 || !node.items.every(literal)) return null;
  const ids = node.items.map((item) => item.value);
  if (new Set(ids).size !== ids.length || !ids.every(safeDependencyId)) return null;
  return ids.sort();
}

// Inspect supported fields directly. Never materialize aliases or traverse arbitrary nested values.
function declaration(header, id, options) {
  const doc = parseDocument(header, { schema: "core", uniqueKeys: true, merge: false, prettyErrors: false });
  const fields = doc.contents;
  if (doc.errors.length || doc.warnings.length || !isMap(fields) || !plainNode(fields)
      || !fields.items.every(({ key }) => literal(key))) {
    return unknown("invalid_declaration");
  }
  const lists = [];
  if (options.dependencyStages || options.proposedTransition) lists.push("dependsOn");
  if (options.proposedTransition) lists.push("nextStages", "previousStages");
  const included = lists.filter((key) => fields.has(key));
  if (fields.items.length !== 2 + included.length) return unknown("invalid_declaration");
  const stage = fields.get("stage", true);
  const inputs = fields.get("requiredInputs", true);
  if (!literal(stage) || !isSeq(inputs) || !plainNode(inputs) || !inputs.items.every(literal)) {
    return unknown("invalid_declaration");
  }
  if (stage.value !== id) return unknown("stage_mismatch");
  const required = normalizeStageInputNames(inputs.items.map((item) => item.value));
  if (!required) return unknown("invalid_declaration");
  const result = { required };
  for (const key of included) {
    const values = stageList(fields.get(key, true));
    if (!values) return unknown("invalid_declaration");
    result[key] = values;
  }
  return result;
}

export function readStageDeclaration(source, id, options = {}) {
  const start = /^---\r?\n/.exec(source);
  if (!start) return unknown("no_declaration");
  const end = /\n---(?=\r?\n|$)/.exec(source.slice(0, HEADER_BYTES + 2));
  if (!end || Buffer.byteLength(source.slice(0, end.index + 4)) > HEADER_BYTES) {
    return unknown("incomplete_header");
  }
  try {
    return declaration(source.slice(start[0].length, end.index + 1), id, options);
  } catch {
    // Keep parser details and invalid repository text out of the context pack.
    return unknown("invalid_declaration");
  }
}

export function checkStageInputs(stage, source, excerpt) {
  if (excerpt?.truncated) return unknown("truncated_excerpt");
  const result = readStageDeclaration(source, stage.id, stage);
  if (!result.required) return result;
  const missing = result.required.filter((name) => !stage.suppliedInputs.includes(name));
  return { status: missing.length ? "missing" : "covered", required: result.required, missing };
}
