import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { collectDrafts, draftCases } from "./collect-draft-drift.mjs";
import { rangeCases } from "./collect-edit-ranges.mjs";
import { inspectFinalRanges } from "./inspect-final-ranges.mjs";

export function finalCases() {
  const groups = draftCases();
  const prior = [...Object.values(rangeCases()), groups.challenge];
  const bytes = readFileSync(new URL("./final-range-cases.json", import.meta.url));
  const casesSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(casesSha256, "c60cf378b8b582ae5603b57c7926a15586da243f2b13cc19f9e730c2cc4e5528");
  const { projects } = JSON.parse(bytes);
  for (const [i, project] of projects.entries()) {
    for (const group of prior) {
      const original = group.projects[i];
      assert.deepEqual([project.project, project.revision], [original.project, original.revision]);
      const seen = new Set(Object.values(original.edits).map(([path]) => path));
      assert.ok(Object.values(project.edits).every(([path]) => !seen.has(path)));
    }
  }
  return { ...groups, fresh: { casesSha256, projects } };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, group, name] = process.argv.slice(2);
  const project = finalCases()[group].projects.find((item) => item.project === name);
  console.log(JSON.stringify(await collectDrafts(resolve(directory), project, inspectFinalRanges)));
}
