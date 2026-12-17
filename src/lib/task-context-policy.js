import { validateProjectId } from "./project-registry.js";
import { matchWorkspaceScopes } from "./workspace-scope.js";
import { compareContextStrings, isContextPathAllowed } from "./project-context-files.js";
import { validateRelativeProjectPath } from "./project-roots.js";

export const TASK_CONTEXT_ANALYSIS_VERSION = "task-context-v1";
export const TASK_CONTEXT_LIMITS = Object.freeze({
  files: [16, 32], symbols: [24, 64], references: [32, 64], tests: [8, 16],
  workspaces: [8, 16], documents: [8, 16], constraints: [16, 32], diagnostics: [20, 40],
  maxBytes: [64 * 1024, 128 * 1024]
});
export const contextError = (code, message = "Task context request could not be processed.") => Object.assign(new Error(message), { code });
const record = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function normalizeStageInputNames(names) {
  if (!Array.isArray(names) || names.length > 16) return null;
  const unique = new Set();
  for (const name of names) {
    if (typeof name !== "string" || !/^[a-z][a-z0-9-]{0,47}$/.test(name)) return null;
    if (unique.has(name) || boundedContextText(name) !== name) return null;
    unique.add(name);
  }
  return [...unique].sort();
}

function normalizeReferences(references, supplied, invalid) {
  if (!Array.isArray(references) || references.length > supplied.length) throw invalid();
  const result = [];
  const seen = new Set();
  for (const ref of references) {
    if (!record(ref) || Object.keys(ref).length !== 3
        || !["name", "path", "sha256"].every((key) => Object.hasOwn(ref, key))) throw invalid();
    const { name, path, sha256 } = ref;
    if (!supplied.includes(name) || seen.has(name)) throw invalid();
    if (!isContextPathAllowed(path) || boundedContextText(path, 4096) !== path) throw invalid();
    if (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256)) throw invalid();
    result.push({ name, path, sha256 });
    seen.add(name);
  }
  return result.sort((a, b) => compareContextStrings(a.name, b.name));
}

const stageId = (id) => typeof id === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(id);
const stagePath = (path) => isContextPathAllowed(path) && /(?:^|\/)CONTEXT\.md$/.test(path);
export const safeDependencyId = (id) => stageId(id) && boundedContextText(id) === id;

function stageBinding(entry, invalid) {
  if (!record(entry) || Object.keys(entry).length !== 2
      || !Object.hasOwn(entry, "id") || !Object.hasOwn(entry, "contextPath")) throw invalid();
  const { id, contextPath } = entry;
  if (!safeDependencyId(id) || !stagePath(contextPath) || boundedContextText(contextPath, 4096) !== contextPath) {
    throw invalid();
  }
  return { id, contextPath };
}

function normalizeDependencies(stage, invalid) {
  const stages = stage.dependencyStages;
  if (!safeDependencyId(stage.id) || !Array.isArray(stages) || stages.length > 15) throw invalid();
  const ids = new Set([stage.id]);
  const paths = new Set([stage.contextPath]);
  const result = [];
  for (const entry of stages) {
    const { id, contextPath } = stageBinding(entry, invalid);
    if (ids.has(id) || paths.has(contextPath)) throw invalid();
    ids.add(id);
    paths.add(contextPath);
    result.push({ id, contextPath });
  }
  return result.sort((a, b) => compareContextStrings(a.id, b.id));
}

function normalizeWorkflowStage(stage, invalid) {
  const { id, contextPath, suppliedInputs, inputReferences } = stage;
  if (!stageId(id) || !stagePath(contextPath)) throw invalid();
  const result = { id, contextPath };
  if (stage.dependencyStages !== undefined) result.dependencyStages = normalizeDependencies(stage, invalid);
  if (stage.proposedTransition !== undefined) {
    if (!safeDependencyId(id) || boundedContextText(contextPath, 4096) !== contextPath) throw invalid();
    const target = stageBinding(stage.proposedTransition, invalid);
    // Sharing a binding is valid, including an explicit loop. Reinterpreting an ID or path is ambiguous.
    for (const bound of [result, ...(result.dependencyStages ?? [])]) {
      if ((target.id === bound.id) !== (target.contextPath === bound.contextPath)) throw invalid();
    }
    result.proposedTransition = target;
  }
  if (suppliedInputs === undefined && inputReferences === undefined) return result;
  const names = normalizeStageInputNames(suppliedInputs);
  if (!names) throw invalid();
  result.suppliedInputs = names;
  if (inputReferences !== undefined) result.inputReferences = normalizeReferences(inputReferences, names, invalid);
  return result;
}

export function normalizeTaskContextRequest(input, { prioritizeExplicit = false } = {}) {
  const invalid = () => contextError("invalid_task_context_request", "Invalid bounded task context request.");
  const fields = (object, allowed) => {
    if (!record(object) || Object.keys(object).some((key) => !allowed.includes(key))) throw invalid();
  };
  fields(input, ["projectId", "task", "worktree", "limits", "includeExcerpts", "includeExecutionHints", "workflowStage"]);
  validateProjectId(input.projectId);
  fields(input.task, ["id", "title", "description", "paths", "symbols"]);
  const text = (value, max, required = false) => {
    if (value === undefined && !required) return "";
    if (typeof value !== "string" || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) || (required && !value.trim())) throw invalid();
    return value.trim();
  };
  let paths;
  try { paths = matchWorkspaceScopes([], input.task.paths ?? [], { maxTaskPaths: 32 }).paths; } catch { throw invalid(); }
  if (paths.some((p) => !isContextPathAllowed(p))) throw invalid();
  const filePriority = prioritizeExplicit && paths.length
    ? [...new Set(input.task.paths.map((p) => validateRelativeProjectPath(p).relativePath))] : null;
  const rawSymbols = input.task.symbols ?? [];
  if (!Array.isArray(rawSymbols) || rawSymbols.length > 8) throw invalid();
  const symbols = [...new Set(rawSymbols.map((s) => text(s, 128, true)))].sort();
  const limits = {};
  if (input.limits !== undefined) fields(input.limits, Object.keys(TASK_CONTEXT_LIMITS));
  for (const [key, [fallback, max]] of Object.entries(TASK_CONTEXT_LIMITS)) {
    const value = input.limits?.[key];
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) throw invalid();
    limits[key] = value === undefined ? fallback : Math.max(key === "maxBytes" ? 16384 : 0, Math.min(max, Math.floor(value)));
  }
  if (input.includeExcerpts !== undefined && typeof input.includeExcerpts !== "boolean") throw invalid();
  if (input.includeExecutionHints !== undefined && typeof input.includeExecutionHints !== "boolean") throw invalid();
  let workflowStage;
  if (input.workflowStage !== undefined) {
    fields(input.workflowStage, [
      "id", "contextPath", "suppliedInputs", "inputReferences", "dependencyStages", "proposedTransition"
    ]);
    workflowStage = normalizeWorkflowStage(input.workflowStage, invalid);
  }
  let worktree;
  if (input.worktree !== undefined) {
    fields(input.worktree, ["rootId", "relativePath"]);
    let location;
    try { location = matchWorkspaceScopes([], [input.worktree.relativePath]).paths[0]; } catch { throw invalid(); }
    if (!isContextPathAllowed(location)) throw invalid();
    worktree = { rootId: input.worktree.rootId === undefined ? "default" : text(input.worktree.rootId, 128, true), relativePath: location };
  }
  const task = { id: text(input.task.id, 128) || null, title: text(input.task.title, 200, true),
    description: text(input.task.description, 2000), paths, symbols };
  return { projectId: input.projectId, task, ...(worktree ? { worktree } : {}), limits,
    ...(filePriority ? { filePriority } : {}),
    includeExcerpts: input.includeExcerpts === true,
    ...(input.includeExecutionHints === true ? { includeExecutionHints: true } : {}),
    ...(workflowStage ? { workflowStage } : {}) };
}

export function boundedContextText(value, maxBytes = 512) {
  const text = String(value ?? "")
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g, "[REDACTED]")
    .replace(/\b(?:sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,})\b/g, "[REDACTED]")
    .replace(/^.*\b(?:api[_-]?key|secret|password|access[_-]?token|authorization)["']?\s*[:=].*$/gim, "[REDACTED]");
  const buffer = Buffer.from(text);
  if (buffer.length <= maxBytes) return text;
  let end = maxBytes;
  while (end > 0 && (buffer[end] & 0xc0) === 0x80) end -= 1;
  return buffer.subarray(0, end).toString("utf8");
}
