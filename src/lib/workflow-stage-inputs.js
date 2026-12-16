import { readStageDeclaration as readDeclaration } from "../icm/stage-declaration.js";
import { normalizeStageInputNames, safeDependencyId } from "./task-context-policy.js";

const unknown = (reason) => ({ status: "unknown", reason });
const names = { normalizeStageInputNames, safeDependencyId };

export function readStageDeclaration(source, id, options = {}) {
  return readDeclaration(source, id, options, names);
}

export function checkStageInputs(stage, source, excerpt) {
  if (excerpt?.truncated) return unknown("truncated_excerpt");
  const result = readStageDeclaration(source, stage.id, stage);
  if (!result.required) return result;
  const missing = result.required.filter((name) => !stage.suppliedInputs.includes(name));
  return { status: missing.length ? "missing" : "covered", required: result.required, missing };
}
