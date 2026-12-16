import { observeStageDeclaration } from "../icm/stage-observation.js";
import { readStageDeclaration } from "./workflow-stage-inputs.js";
import { ambiguousStagePath } from "./workflow-stage-references.js";

const stageObservationPolicy = {
  isStageDocument: (doc) => doc?.kind === "context" && typeof doc.title === "string" && doc.title.length <= 1024,
  ambiguousPath: ambiguousStagePath,
  readDeclaration: readStageDeclaration,
};

export function observedStage(binding, observation, options) {
  return observeStageDeclaration(binding, observation, options, stageObservationPolicy);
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
