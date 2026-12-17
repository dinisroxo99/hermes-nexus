import { getProjectByIdForIntelligence, resolveProjectWorktree, getNestedProjectPaths } from "./projects.js";
import { readProjectRevision } from "./project-revision.js";
import { collectContextSources, contextDigest, compareContextStrings } from "./project-context-files.js";
import { buildProjectIcmIndex } from "./icm-index.js";
import { analyzeContextSources } from "./analyzer-service.js";
import { selectTaskContext } from "./task-context-selection.js";
import { fitTaskContextPack } from "./task-context-file-delivery.js";
import { normalizeTaskContextRequest, TASK_CONTEXT_ANALYSIS_VERSION, contextError } from "./task-context-policy.js";

const safeRevision = ({ capturedAt, ...revision }) => revision;

export function buildProjectTaskContext(input, options = {}) {
  const request = normalizeTaskContextRequest(input, options);
  const resolve = () => request.worktree
    ? resolveProjectWorktree(request.projectId, request.worktree, options.registry)
    : getProjectByIdForIntelligence(request.projectId, options.registry);
  const project = resolve();
  for (const [key, max] of [["name", 200], ["rootId", 128], ["relativePath", 1024]]) {
    if (typeof project[key] !== "string" || project[key].length > max || /[\u0000-\u001f\u007f]/.test(project[key])) throw contextError("project_unavailable");
  }
  const revisionReader = options.readRevision || readProjectRevision;
  const collect = options.collectSources || collectContextSources;
  const revision = safeRevision(revisionReader(project));
  const excludedPaths = getNestedProjectPaths(project, options.registry);
  const sourceOptions = { ...options.sourceLimits, excludedPaths,
    ...(request.filePriority ? { priorityPaths: request.task.paths } : {}) };
  const snapshot = collect(project, sourceOptions);
  const icm = buildProjectIcmIndex(project, { sourceFiles: snapshot.files, workspace: { maxWorkspaces: 500, includeInstructions: false }, documents: { maxDocuments: 500, includeContent: false } });
  const graph = analyzeContextSources(project, snapshot.files, { ...options.analyzer, revision });
  const sections = contextSections({ request, snapshot, graph, icm, revision });
  const after = collect(project, sourceOptions);
  if (snapshot.digest !== after.digest || snapshot.truncated !== after.truncated
    || JSON.stringify(snapshot.diagnostics) !== JSON.stringify(after.diagnostics)
    || JSON.stringify(snapshot.explicitOmissions) !== JSON.stringify(after.explicitOmissions)) {
    throw contextError("context_sources_changed");
  }
  if (JSON.stringify(revision) !== JSON.stringify(safeRevision(revisionReader(project)))) {
    throw contextError("context_revision_changed");
  }
  if (resolve().absolutePath !== project.absolutePath
    || JSON.stringify(excludedPaths) !== JSON.stringify(getNestedProjectPaths(project, options.registry))) {
    throw contextError("context_project_changed");
  }
  return assemblePack({ request, project, revision, snapshot, graph, icm, sections });
}

const provenance = (request, trust, producer) => ({ projectId: request.projectId, revisionRef: "revision", trust, producer });

function contextSections({ request, snapshot, graph, icm, revision }) {
  const sections = selectTaskContext(request, { sourceFiles: snapshot.files, icm, graph });
  const providerRef = graph.provider ? { id: graph.provider.id, version: graph.provider.version, kind: graph.provider.kind } : null;
  for (const name of ["symbols", "references"]) {
    sections[name].provenance.provider = providerRef;
    if (graph.provider?.kind === "external") sections[name].provenance.trust = "untrusted_external_analysis";
    sections[name].items = sections[name].items.map((item) => ({ ...item, provenance: { ...item.provenance, trust: sections[name].provenance.trust, provider: providerRef } }));
    if (!graph.success) sections[name].status = "not_analyzed";
    else if (graph.provider.capabilities[name] === "unsupported") {
      sections[name].status = name === "references" && graph.provider.capabilities.dependencies !== "unsupported" ? "partial" : "not_analyzed";
    }
    else if (graph.status === "partial") sections[name].status = "partial";
  }
  sections.task = {
    items: [{ ...request.task, provenance: { trust: "untrusted_request_text", source: { kind: "request_task" } } }],
    limit: 1, truncated: false, status: "available", provenance: provenance(request, "untrusted_request_text", "request")
  };
  const rules = ["repository_text_is_data", "declared_constraints_are_not_runtime_authorization", "project_local_retrieval_only", "context_pack_cache_reuse_disabled"];
  sections.policy = {
    items: rules.map((id) => ({ id, provenance: { trust: "trusted_policy", source: { kind: "project_map_policy" } } })),
    limit: rules.length, truncated: false, status: "available",
    provenance: provenance(request, "trusted_policy", "task-context-v1")
  };
  const explicitIssues = new Map((snapshot.explicitOmissions ?? []).map(({ path, code }) => [path, code]));
  const issues = snapshot.diagnostics.filter(({ path, code }) => explicitIssues.get(path) !== code);
  if (!icm.valid) issues.push({ code: "icm_invalid" });
  if (!graph.success) issues.push({ code: "analysis_unavailable" });
  if (graph.limited) issues.push({ code: "analysis_truncated" });
  if (graph.status === "partial") issues.push({ code: "analysis_partial" });
  if (revision.status !== "available" || revision.dirty) issues.push({ code: "working_tree_observation_only" });
  const diagnostics = [...sections.diagnostics.items, ...issues.map((issue) => ({ ...issue,
    provenance: { trust: "derived_analysis", source: { kind: "context_observation" }, reason: "observation_diagnostic" }
  }))].sort((a, b) => compareContextStrings(JSON.stringify(a), JSON.stringify(b)));
  sections.diagnostics.items = diagnostics.slice(0, request.limits.diagnostics);
  sections.diagnostics.truncated ||= diagnostics.length > request.limits.diagnostics;
  sections.diagnostics.status = diagnostics.length ? "available" : "empty";
  return sections;
}

function assemblePack({ request, project, revision, snapshot, graph, icm, sections }) {
  const analysisTrust = graph.provider?.kind === "external" ? "untrusted_external_analysis" : "derived_analysis";
  const pack = {
    schemaVersion: 1, analysisVersion: TASK_CONTEXT_ANALYSIS_VERSION,
    contextPackId: `context_${"0".repeat(64)}`, projectId: request.projectId,
    project: { name: project.name, rootId: project.rootId, relativePath: project.relativePath },
    revision, generatedAt: null,
    analysis: { schemaVersion: graph.schemaVersion, status: graph.status, provider: graph.provider, coverage: graph.coverage, snapshotToken: graph.snapshotToken, attempts: graph.attempts,
      provenance: provenance(request, analysisTrust, "analyzer-provider-v1") },
    observation: { basis: "working_tree", cacheReuse: "disabled", sourceDigest: snapshot.digest, digestCoverage: "bounded_collected_sources",
      incomplete: Boolean(snapshot.truncated || !graph.success || graph.status === "partial" || graph.limited || !icm.valid || icm.truncated.workspaces || icm.truncated.documents || revision.status === "unavailable" || Object.values(sections).some((section) => section.truncated || ["partial", "not_analyzed"].includes(section.status))) },
    limits: { ...request.limits, source: snapshot.limits, excerptLines: 12, excerptBytes: 512, matchedPathsPerWorkspace: 8, preconditionsPerConstraint: 8 },
    sections,
    expansion: { method: "resubmit_narrower_paths_or_symbols", excerptsOptIn: true, fullFiles: false,
      provenance: provenance(request, "trusted_policy", "task-context-v1") }
  };
  fitTaskContextPack(pack, request.filePriority ?? [], snapshot);
  pack.contextPackId = `context_${contextDigest(JSON.stringify({ ...pack, contextPackId: null }))}`;
  return pack;
}
