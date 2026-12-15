import { compareContextStrings } from "./project-context-files.js";
import { observedStage } from "./workflow-stage-contract.js";

const byId = (a, b) => compareContextStrings(a.id, b.id);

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
    const result = observedStage({ id, contextPath: paths.get(id) }, observation, stage);
    if (!result.dependsOn) {
      issues.push({ id, reason: result.reason ?? "missing_dependencies" });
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
