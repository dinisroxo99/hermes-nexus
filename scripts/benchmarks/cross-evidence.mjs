// The model sees only the selected projection. Retain the graph witness for independent replay.
import fs from "node:fs";
import path from "node:path";
import { buildChangeContractBrief } from "../../src/lib/change-contract-brief.js";

const { root, projectId, revision, cases } = JSON.parse(fs.readFileSync(0, "utf8"));
const registry = { roots: [{ id: "bench", path: root }], manualProjectsFile: path.join(root, "projects.json"),
  discoveredProjectsFile: path.join(root, "discovered-projects.json") };
for (const { id, target, caller, examples } of cases) {
  const start = performance.now();
  const brief = buildChangeContractBrief(projectId, { target, caller, examples }, { registry });
  if (brief.projectId !== projectId || brief.revision.commitSha !== revision || brief.revision.dirty !== false) {
    throw new Error("contract_revision_mismatch");
  }
  process.stdout.write(JSON.stringify({ id, brief, generationMs: performance.now() - start }) + "\n");
}
