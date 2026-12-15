import assert from "node:assert/strict";
import { gitFixture } from "./git-fixture.js";
import { createDrafts, mergeDrafts, prepareCases } from "../../scripts/benchmarks/conflict-git.mjs";
import { observeDraft } from "../../scripts/benchmarks/draft-inspection.mjs";
import { checkTree, runContracts } from "../../scripts/benchmarks/merge-contract-runner.mjs";
import { classify } from "../../scripts/benchmarks/check-merge-contracts.mjs";

const cleanup = [];
try {
  const f = gitFixture({ after(fn) { cleanup.push(fn); } }, { committed: false });
  const provider = "src/table.js";
  const caller = "src/list.js";
  f.write(provider, "export default function table() { return Array(3); }\n");
  f.write(caller, `import table from "./table.js";
export default function list() {
  const a = table();
  for (let i = 0; i < 3; i++) a[i] = i;
  return a;
}
`);
  f.write("src/outside.js", "import fs from 'node:fs'; export default () => fs;");
  f.write("src/bad.js", "import bad from '../outside.js'; export default bad;");
  const revision = f.commit();
  f.git(["branch", "codex/base", revision]);
  const [pair] = prepareCases(f, {
    edits: { a: [provider, "Array(3)", "[]"], b: [caller, "i < 3", "i < a.length"] },
    pairs: [["trial", "direct-import", ["a"], ["b"]]]
  });
  const drafts = createDrafts(f, pair);
  const observed = [drafts.left, drafts.right].map((id) => observeDraft(f, drafts.dir, id));
  const git = mergeDrafts(f, drafts);
  const row = { git, final: { observed } };
  const suite = { entries: [provider, caller], expressions: {
    populated: "same(caller(), [0,1,2])", stable: "Array.isArray(api())",
    isolated: "globalThis.seen === undefined && (globalThis.seen = true)"
  } };
  // Both checkout copies now have the combined changes. An unstaged edit
  // would also invalidate evaluation from disk instead of the recorded tree.
  f.write(caller, "throw new Error('dirty copy');", drafts.dir);
  const runs = await runContracts(f, row, drafts, { revision, suite });
  assert.equal(classify(git, runs, Object.keys(suite.expressions)), "interaction");
  assert.deepEqual(runs.forward.results, { populated: false, stable: true, isolated: true });
  const check = (entries, expr) => checkTree(f, f.repo, runs.base.tree, { entries, expressions: { check: expr } });
  await assert.rejects(check(["src/outside.js"], "true"), /relative import/);
  await assert.rejects(check(["src/bad.js"], "true"), /left the source directory/);
  await assert.rejects(check(["src/missing.js"], "true"), /regular module/);
  await assert.rejects(check([provider], "1"), /Non-Boolean/);
  await assert.rejects(check([provider], "missing()"), /not defined/);
  await assert.rejects(runContracts(f, row, drafts, { revision: "0".repeat(40), suite }));
  const changed = structuredClone(row);
  changed.git.forward.tree = changed.git.reverse.tree = runs.base.tree;
  await assert.rejects(runContracts(f, changed, drafts, { revision, suite }));
} finally {
  for (const fn of cleanup) fn();
}
