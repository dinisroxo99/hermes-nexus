import { compareContextStrings } from "./project-context-files.js";
import { readStageDeclaration } from "./workflow-stage-inputs.js";
import { ambiguousStagePath } from "./workflow-stage-references.js";

const byId = (a, b) => compareContextStrings(a.id, b.id);

function resolve(id, path, observation) {
  if (!path) return { reason: "missing_binding" };
  const { indexed, byPath } = observation;
  const docs = indexed.filter((doc) => doc?.path === path);
  if (docs.length > 1) return { reason: "ambiguous_document" };
  const source = byPath.get(path);
  const [doc] = docs;
  if (doc?.kind !== "context" || typeof doc.title !== "string" || doc.title.length > 1024 || !source) {
    return { reason: "not_observed" };
  }
  if (ambiguousStagePath(path, byPath.keys())) return { reason: "ambiguous_path" };
  const declaration = readStageDeclaration(source.text, id, true);
  if (!declaration.dependsOn) return { reason: declaration.reason ?? "missing_dependencies" };
  return { sha256: source.sha256, dependsOn: declaration.dependsOn };
}

// Each valid binding is visited once. A shared predecessor in a diamond is not a cycle.
// Only an edge to an ancestor on the active path proves a cycle.
export function checkStageDependencies(stage, observation, excerpt) {
  const paths = new Map([stage, ...stage.dependencyStages].map((s) => [s.id, s.contextPath]));
  const evidence = [];
  const issues = [];
  const visited = new Set();
  const active = [];
  let cycle = null;
  function visit(id) {
    const ancestor = active.indexOf(id);
    if (ancestor >= 0) {
      cycle ??= [...active.slice(ancestor), id];
      return;
    }
    if (visited.has(id)) return;
    visited.add(id);
    const result = resolve(id, paths.get(id), observation);
    if (result.reason) {
      issues.push({ id, reason: result.reason });
      return;
    }
    evidence.push({ id, sha256: result.sha256, dependsOn: result.dependsOn });
    active.push(id);
    for (const dependency of result.dependsOn) visit(dependency);
    active.pop();
  }
  if (excerpt?.truncated) issues.push({ id: stage.id, reason: "truncated_excerpt" });
  else visit(stage.id);
  const status = cycle ? "cycle" : issues.length ? "unknown" : "acyclic";
  return { status, cycle, evidence: evidence.sort(byId), issues: issues.sort(byId).slice(0, 16),
    issueCount: issues.length, issuesTruncated: issues.length > 16 };
}
