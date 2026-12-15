import { compareStrings } from "./effective-task-scope-policy.js";
import { isContextPathAllowed } from "./project-context-files.js";
import { boundedContextText } from "./task-context-policy.js";
import { matchesImpactBinding } from "./task-conflict-impact.js";

const MAX_PATHS = 16;
const hash = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function eligible(scope) {
  if (scope.status === "available" || scope.status === "incomplete") return scope.stale?.state === "bound";
  if (scope.reasons?.length !== 1) return false;
  const [{ stage, code }] = scope.reasons;
  if (scope.status === "rejected") return stage === "binding" && code === "scope_budget_exceeded";
  return scope.status === "not_evaluated" && stage === "evaluation" && code === "impact_not_evaluated"
    && scope.stale?.state === "bound";
}

// A rejected scope may have no task or revision fields. Check each original normalized
// intent against the service's own Impact observation before comparing declared paths.
function bind({ request, evidence }) {
  const { projectId, worktree, expectedRevision: revision, task } = request;
  const { impact, scope } = evidence;
  if (!eligible(scope) || request.operationIntent || task.symbols.length || !hash(impact?.snapshotToken)) return null;
  if (revision.status !== "available" || !revision.commitSha || revision.dirty !== false || revision.isLinkedWorktree !== true
      || !hash(revision.repositoryId) || !hash(revision.worktreeId)) return null;
  const binding = { projectId, project: worktree, revisionBinding: revision,
    sourceBinding: { impactSnapshotToken: impact.snapshotToken } };
  if (!matchesImpactBinding(impact, binding) || !Array.isArray(impact.targets)
      || impact.targets.length !== task.paths.length) return null;
  const targets = new Map(impact.targets.map((target) => [target.originPath, target]));
  if (task.paths.some((path) => !targets.has(path))) return null;
  return { binding, targets, limited: impact.completeness?.source?.includes("source_limit") === true };
}

function compatible(left, right) {
  const a = left.revisionBinding;
  const b = right.revisionBinding;
  if (left.projectId !== right.projectId || a.repositoryId !== b.repositoryId) return false;
  const sameLocator = left.project.rootId === right.project.rootId
    && left.project.relativePath === right.project.relativePath;
  const sameSnapshot = left.sourceBinding.impactSnapshotToken === right.sourceBinding.impactSnapshotToken;
  if (a.worktreeId !== b.worktreeId) return !sameLocator && !sameSnapshot;
  return sameLocator && sameSnapshot && a.commitSha === b.commitSha && a.branch === b.branch;
}

function observation(side, path) {
  const source = side.targets.get(path)?.targetSource;
  if (source?.path === path && hash(source.hash)) return "observed";
  // With a collection limit we cannot distinguish an absent file from an unobserved one.
  return source === null && side.limited ? "unobserved" : null;
}

function sharedPaths(left, right) {
  const paths = [];
  for (const path of [...left.targets.keys()].sort(compareStrings)) {
    if (!right.targets.has(path) || !isContextPathAllowed(path) || boundedContextText(path, 4096) !== path) continue;
    const a = observation(left, path);
    const b = observation(right, path);
    if (a && b) paths.push({ path, observedOnBoth: a === "observed" && b === "observed" });
  }
  return paths;
}

export function sharedPathAdvisory(comparison, first, second) {
  if (comparison.status !== "not_evaluated" || comparison.severity !== null || comparison.overlaps.length
      || !comparison.revalidation.required || first.request.task.id === second.request.task.id) return null;
  if (!comparison.reasons.length || comparison.reasons.some((code) =>
    code !== "scope_rejected" && code !== "scope_not_evaluated")) return null;
  const left = bind(first);
  const right = bind(second);
  if (!left || !right || !compatible(left.binding, right.binding)) return null;
  const paths = sharedPaths(left, right);
  if (!paths.length) return null;
  // Normal sibling comparison cannot perform its final check when a scope is unavailable.
  for (const [side, bound] of [[first, left], [second, right]]) {
    const latest = side.evidence.impactForPaths(side.request.task.paths);
    if (!matchesImpactBinding(latest, bound.binding)) {
      throw Object.assign(new Error("Task observation changed."), { code: "impact_sources_changed", source: "impact" });
    }
  }
  return { kind: "shared_declared_paths", declaredOnly: true, trust: "untrusted_request_text",
    revalidationRequired: true, paths: paths.slice(0, MAX_PATHS),
    totalPaths: paths.length, truncated: paths.length > MAX_PATHS };
}
