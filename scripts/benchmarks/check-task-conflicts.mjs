import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inRepository, mergeBothWays, prepareCases } from "./conflict-git.mjs";
import { observePairs } from "./conflict-observation.mjs";
import { scorePairs } from "./conflict-score.mjs";

export function loadCases() {
  const bytes = readFileSync(new URL("./conflict-cases.json", import.meta.url));
  const casesSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(casesSha256, "951006e6021d4be2506924f5789c689974972931c5a32111bdb577b9995674ed");
  const { projects } = JSON.parse(bytes);
  assert.deepEqual(projects.map((entry) => entry.project), ["d3-array", "ramda"]);
  return { casesSha256, projects };
}

export async function collectProject(directory, project, compactBytes, includeAdvisory = false) {
  return inRepository(directory, project, async (f) => {
    const cases = prepareCases(f, project);
    const observe = observePairs(f, compactBytes, includeAdvisory);
    const predictions = [];
    // Complete both request orders on the pinned base before constructing any competing commit.
    for (const pair of cases) {
      const prediction = await observe(pair);
      predictions.push(prediction);
      const { http, status, severity } = prediction.forward;
      console.error(project.project, pair.id, http, status, severity);
    }
    const rows = cases.map((pair, i) => {
      const { id, kind, left, right, shared } = pair;
      return { id, kind, paths: [left.paths, right.paths], shared, prediction: predictions[i], git: mergeBothWays(f, pair) };
    });
    return { project: project.project, revision: project.revision, rows };
  });
}

if (process.argv[1] === import.meta.filename) {
  const diagnostic = process.argv[3] === "--d3-scope-128k";
  assert.equal(process.argv.length, diagnostic ? 4 : 3, "Pass the projects directory and optionally --d3-scope-128k");
  const { casesSha256, projects } = loadCases();
  const results = [];
  const compactBytes = diagnostic ? 131072 : undefined;
  for (const project of projects) {
    if (diagnostic && project.project !== "d3-array") continue;
    results.push(await collectProject(resolve(process.argv[2]), project, compactBytes));
  }
  const rows = results.flatMap((result) => result.rows);
  const summary = { forward: scorePairs(rows, "forward"), reverse: scorePairs(rows, "reverse") };
  console.log(JSON.stringify({ version: 1, casesSha256, compactBytes, results, summary }, null, 2));
}
