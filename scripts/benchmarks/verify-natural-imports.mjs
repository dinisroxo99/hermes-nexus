// Second parser for this frozen sample. No resolution, linking or
// evaluation. A project with unreadable sources needs separate coverage.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { naturalReport } from "./check-natural-graphs.mjs";
import { offlineGit } from "./natural-graph-cases.mjs";
import { blobId } from "./select-merge-checks.mjs";

export function staticImports(bytes) {
  const file = ts.createSourceFile("module.js", bytes.toString("utf8"), ts.ScriptTarget.Latest,
    false, ts.ScriptKind.JS);
  assert.equal(file.parseDiagnostics.length, 0);
  const names = new Set();
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    if (!statement.moduleSpecifier) continue;
    assert.ok(ts.isStringLiteral(statement.moduleSpecifier) && !statement.attributes);
    names.add(statement.moduleSpecifier.text);
  }
  return [...names].sort();
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const raw = readFileSync(new URL("../../docs/development/natural-graphs-inventory.json", import.meta.url));
  naturalReport(raw);
  for (const { repo, revision, blobs } of JSON.parse(raw).records) {
    const dir = join(process.argv[2], revision);
    let links = 0;
    for (const [id, length, requests] of blobs) {
      assert.ok(Array.isArray(requests) && length <= 262144);
      const bytes = offlineGit(dir, ["cat-file", "blob", id], undefined, 262144);
      assert.equal(bytes.length, length);
      assert.equal(blobId(bytes), id);
      const names = staticImports(bytes);
      assert.deepEqual(names, [...new Set(requests)].sort(), id);
      links += names.length;
    }
    console.log(ts.version, repo, blobs.length, links);
  }
}
