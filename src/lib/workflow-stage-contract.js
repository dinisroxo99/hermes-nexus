import { readStageDeclaration } from "./workflow-stage-inputs.js";
import { ambiguousStagePath } from "./workflow-stage-references.js";

// Both checks use the same bounded index and already collected bytes. A binding never initiates a read.
export function observedStage({ id, contextPath }, { indexed, byPath }, options) {
  if (!contextPath) return { reason: "missing_binding" };
  const docs = indexed.filter((doc) => doc?.path === contextPath);
  if (docs.length > 1) return { reason: "ambiguous_document" };
  const source = byPath.get(contextPath);
  const [doc] = docs;
  if (doc?.kind !== "context" || typeof doc.title !== "string" || doc.title.length > 1024 || !source) {
    return { reason: "not_observed" };
  }
  if (ambiguousStagePath(contextPath, byPath.keys())) return { reason: "ambiguous_path" };
  return { sha256: source.sha256, ...readStageDeclaration(source.text, id, options) };
}

function endpoint(id, declaration, field, other) {
  const result = { id };
  if (declaration.sha256) result.sha256 = declaration.sha256;
  if (declaration.reason) return { ...result, reason: declaration.reason };
  if (!declaration[field]) {
    return { ...result, reason: field === "nextStages" ? "missing_next_stages" : "missing_previous_stages" };
  }
  return { ...result, listed: declaration[field].includes(other) };
}

export function checkStageTransition(stage, observation, excerpt) {
  const target = stage.proposedTransition;
  const source = excerpt?.truncated ? { reason: "truncated_excerpt" } : observedStage(stage, observation, stage);
  const destination = target.id === stage.id ? source : observedStage(target, observation, stage);
  const from = endpoint(stage.id, source, "nextStages", target.id);
  const to = endpoint(target.id, destination, "previousStages", stage.id);
  // Only a complete pair can establish agreement or contradiction. Missing lists are not empty lists.
  const status = from.reason || to.reason ? "unknown" : from.listed && to.listed ? "declared" : "contradicted";
  return { status, from, to };
}
