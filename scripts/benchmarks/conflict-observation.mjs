import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buildProjectTaskContext } from "../../src/lib/task-context.js";
import { createTaskConflictsHandler } from "../../src/routes/task-conflicts.routes.js";

const projectId = "PrJ_Conflicts";

function checkout(f, name, registry, parent) {
  const dir = f.worktree(name);
  if (parent) {
    assert.match(parent, /^[a-f0-9]{40}$/);
    f.git(["switch", "--detach", parent], dir);
  }
  const worktree = { rootId: "study", relativePath: name };
  const task = { title: "Observe starting revision" };
  const { revision } = buildProjectTaskContext({ projectId, worktree, task }, { registry });
  const { status, commitSha, branch, dirty, isLinkedWorktree, repositoryIdentity, worktreeId } = revision;
  assert.equal(status, "available");
  assert.equal(commitSha, parent ?? f.git(["rev-parse", "HEAD"]));
  assert.equal(isLinkedWorktree, true);
  assert.equal(dirty, false);
  assert.equal(f.git(["status", "--porcelain"], dir), "");
  return { worktree, expectedRevision: {
    status, commitSha, branch, dirty, isLinkedWorktree, repositoryId: repositoryIdentity, worktreeId
  } };
}

function compactOverlap({ path, categories, severity, dependency, sourceHash }) {
  const row = { path, categories, severity };
  if (sourceHash) row.sourceHash = sourceHash;
  if (dependency) {
    const { originPath, citations } = dependency;
    row.dependency = { originPath, citations: citations.map(({ minimumDistance, basis }) => ({ minimumDistance, basis })) };
  }
  return row;
}

// Run the real request handler in memory, using only the ephemeral registry.
async function predict(handler, left, right, includeAdvisory) {
  const req = Readable.from([JSON.stringify({ left, right })]);
  req.method = "POST";
  req.headers = { "content-type": "application/json" };
  const res = {
    writeHead(status) { this.status = status; },
    end(body) { this.payload = JSON.parse(body); }
  };
  await handler(req, res, { projectId });
  if (res.status !== 200) {
    assert.ok(Number.isInteger(res.status));
    const code = res.payload.error;
    return { http: res.status, error: typeof code === "string" && /^[a-z_]{1,80}$/.test(code) ? code : "request_failed" };
  }
  const { data } = res.payload;
  assert.equal(data.analysisVersion, "task-conflict-comparison-v2");
  const { status, findingState, recommendedAction, severity, reasons, overlaps, totalOverlaps, truncated } = data;
  return { http: 200, status, findingState, recommendedAction, severity, reasons, truncated,
    totalOverlaps, overlaps: overlaps.map(compactOverlap),
    ...(includeAdvisory && data.sharedPathAdvisory ? { sharedPathAdvisory: data.sharedPathAdvisory } : {}) };
}

export function taskRequests(f, rightParent) {
  const manualProjectsFile = join(f.root, "projects.json");
  const registry = { roots: [{ id: "study", path: f.root }], manualProjectsFile,
    discoveredProjectsFile: join(f.root, "discovered-projects.json") };
  f.write("projects.json", JSON.stringify([{ name: "study", rootId: "study", relativePath: "main", projectId }]), f.root);
  const a = checkout(f, "left", registry);
  const b = checkout(f, "right", registry, rightParent);
  assert.notEqual(a.expectedRevision.worktreeId, b.expectedRevision.worktreeId);
  const dependencies = {
    getProjectConfig: () => ({ dataDir: f.root }), getConfiguredProjectRoots: () => registry.roots
  };
  const intent = (binding, id, { title, paths }) => ({
    ...binding, task: { id, title, paths }, includeTests: true, changeSemantics: { category: "local_implementation" }
  });
  const intents = (pair) => [intent(a, pair.id + "-a", pair.left), intent(b, pair.id + "-b", pair.right)];
  return { projectId, dependencies, intents };
}

export function observePairs(f, compactBytes, includeAdvisory = false, rightParent) {
  const { dependencies, intents } = taskRequests(f, rightParent);
  const handler = createTaskConflictsHandler(dependencies);
  return async (pair) => {
    const [left, right] = intents(pair);
    if (compactBytes !== undefined) {
      left.limits = { compactBytes };
      right.limits = { compactBytes };
    }
    const forward = await predict(handler, left, right, includeAdvisory);
    const reverse = await predict(handler, right, left, includeAdvisory);
    return { forward, reverse: isDeepStrictEqual(forward, reverse) ? "same" : reverse };
  };
}
