// Build the same public producer outputs used by the Nexus service in the disposable benchmark registry.
import fs from "node:fs";
import path from "node:path";
import { buildProjectTaskContext } from "../../src/lib/task-context.js";
import { buildProjectImpact } from "../../src/lib/project-impact-service.js";
import { buildStaticImportBrief } from "../../src/lib/static-import-brief.js";
import { buildBehaviorBrief } from "../../src/lib/behavior-brief.js";

const job = JSON.parse(fs.readFileSync(0, "utf8"));
const { root, revision, cases, projectId = "PrJ_Bench", diagnostics = false } = job;
const registry = { roots: [{ id: "bench", path: root }], manualProjectsFile: path.join(root, "projects.json"),
  discoveredProjectsFile: path.join(root, "discovered-projects.json") };

function verifyAdaptive(adaptive, impact, example) {
  // Behavior evidence has a dedicated, narrower source snapshot. Bind the same worktree and target.
  const sameSnapshot = example.kind === "behavior"
    ? adaptive.revision.repositoryId === impact.revision.repositoryId
      && adaptive.revision.worktreeId === impact.revision.worktreeId
      && adaptive.target.path === example.target
    : adaptive.snapshotToken === impact.snapshotToken;
  if (adaptive.revision.commitSha !== revision || adaptive.revision.dirty !== false || !sameSnapshot
      || adaptive.projectId !== projectId || adaptive.target.hash !== impact.observation.targetSource?.hash) {
    throw new Error("adaptive_revision_mismatch");
  }
}

function observe(example) {
  const task = { id: example.id, title: example.title, paths: [example.target] };
  const start = performance.now();
  const pack = buildProjectTaskContext({ projectId, task }, { registry });
  const impact = buildProjectImpact(projectId, { paths: task.paths, includeTests: true }, { registry });
  const standardMs = performance.now() - start;
  if (pack.analysis.snapshotToken !== impact.snapshotToken ||
      [pack, impact].some((result) => result.revision.commitSha !== revision || result.revision.dirty !== false
      || result.projectId !== projectId)) {
    throw new Error("benchmark_revision_mismatch");
  }
  const evidence = {
    projectId: pack.projectId, revision, provider: pack.analysis.provider,
    symbols: pack.sections.symbols.items.map(({ name, path }) => ({ name, path })),
    affected: impact.affectedFiles.map((file) => file.path),
    testCandidates: impact.affectedTests.candidates.map((file) => file.path),
    finding: impact.findingState, status: impact.status,
    sourceIncomplete: pack.observation.incomplete || impact.observation.incomplete
  };
  const coverage = diagnostics ? {
    impact: impact.completeness, tests: impact.affectedTests.status, testsFinding: impact.affectedTests.findingState,
    targetObserved: Boolean(impact.observation.targetSource), analysis: pack.analysis.status,
    diagnostics: pack.sections.diagnostics.items.map(({ code }) => code), sourceDigest: pack.observation.sourceDigest
  } : undefined;
  const result = { id: example.id, evidence, coverage };
  if (diagnostics) result.generationMs = { standard: standardMs };
  if (job.adaptive && diagnostics) {
    const behavior = example.kind === "behavior";
    const request = { target: example.target, kind: example.kind };
    const before = performance.now();
    let adaptive;
    try {
      adaptive = behavior
        ? buildBehaviorBrief(projectId, { target: example.target }, { registry })
        : buildStaticImportBrief(projectId, request, { registry });
    } catch (error) {
      // A shared identity or observation failure still invalidates the comparison.
      if (!["static_import_evidence_unavailable", "behavior_evidence_unavailable"].includes(error.message)) throw error;
      result.adaptiveError = error.message;
      result.generationMs.adaptive = performance.now() - before;
      return result;
    }
    verifyAdaptive(adaptive, impact, example);
    result.adaptive = adaptive;
    result.generationMs.adaptive = performance.now() - before;
  }
  return result;
}

for (const example of cases) {
  try {
    process.stdout.write(JSON.stringify(observe(example)) + "\n");
  } catch (error) {
    if (!diagnostics) throw error;
    const reason = ["benchmark_revision_mismatch", "adaptive_revision_mismatch", "static_import_evidence_unavailable"]
      .includes(error.message) ? error.message : "evidence_producer_failed";
    process.stdout.write(JSON.stringify({ id: example.id, error: reason }) + "\n");
  }
}
