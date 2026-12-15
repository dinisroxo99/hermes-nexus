// Supplementary diagnosis only. These observations never enter the primary predictions or Git merges.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { createEffectiveTaskScopeBuilder } from "../../src/lib/effective-task-scope-service.js";
import { normalizeScopeBody } from "../../src/routes/effective-task-scope.routes.js";
import { inRepository, prepareCases } from "./conflict-git.mjs";
import { taskRequests } from "./conflict-observation.mjs";
import { loadCases } from "./check-task-conflicts.mjs";

async function diagnose(directory, project) {
  return inRepository(directory, project, (f) => {
    const { dependencies, projectId, intents } = taskRequests(f);
    const build = createEffectiveTaskScopeBuilder(dependencies);
    const rows = prepareCases(f, project).map((pair) => {
      const scopes = intents(pair).map((side) => {
        const { scope, impact } = build(normalizeScopeBody(projectId, side));
        return {
          status: scope.status,
          reasons: scope.reasons.map((item) => item.code),
          source: impact.completeness.source,
          output: impact.completeness.output
        };
      });
      console.error(project.project, pair.id, ...scopes.map((s) => s.status));
      return { id: pair.id, scopes };
    });
    return { project: project.project, revision: project.revision, rows };
  });
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3, "Pass the same local projects directory as the conflict study");
  const { casesSha256, projects } = loadCases();
  const results = [];
  for (const project of projects) results.push(await diagnose(resolve(process.argv[2]), project));
  console.log(JSON.stringify({ version: 1, casesSha256, results }, null, 2));
}
