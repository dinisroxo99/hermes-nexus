import assert from "node:assert/strict";
import { gitFixture } from "./git-fixture.js";
import { createDrafts, mergeDrafts, prepareCases } from "../../scripts/benchmarks/conflict-git.mjs";
import { observeDraft } from "../../scripts/benchmarks/draft-inspection.mjs";
import { captureProject } from "../../scripts/benchmarks/measure-contract-blobs.mjs";
import { runLimitArm } from "../../scripts/benchmarks/measure-contract-limits.mjs";
import { limitReport } from "../../scripts/benchmarks/check-contract-limits.mjs";
import { runContracts } from "../../scripts/benchmarks/merge-contract-runner.mjs";

const cleanup = [];
try {
  const f = gitFixture({ after(fn) { cleanup.push(fn); } }, { committed: false });
  const entries = ["src/inc.js", "src/next.js"];
  f.write(entries[0], "export default x => x + 1;\n");
  f.write(entries[1], 'import inc from "./inc.js";\nexport default x => inc(x);\n');
  const revision = f.commit();
  f.git(["branch", "codex/base", revision]);
  const [pair] = prepareCases(f, {
    edits: { a: [entries[0], "x + 1", "1 + x"], b: [entries[1], "inc(x)", "inc(+x)"] },
    pairs: [["trial", "direct-import", ["a"], ["b"]]]
  });
  const drafts = createDrafts(f, pair);
  const observed = [drafts.left, drafts.right].map((id) => observeDraft(f, drafts.dir, id));
  const row = { git: mergeDrafts(f, drafts), final: { observed } };
  const groups = [
    { entries, expressions: { first: "api(1) === 2" } },
    { entries, expressions: { second: "caller(2) === 3" } }
  ];
  const expected = [];
  for (const suite of groups) expected.push(await runContracts(f, row, drafts, { revision, suite }));
  const trial = { reference: { revision }, drafts, row, groups, expected };
  const success = await runLimitArm(f, trial, "once", {});
  assert.equal(success.listings.calls, 10);
  assert.match(success.evidence, /^[a-f0-9]{64}$/);

  groups[1].expressions.second = "throw Error('interrupted second group')";
  const session = { results: [] };
  const accepted = await captureProject(session, "trial", (progress) => {
    Object.assign(progress, { phase: "measurement", rounds: [[success]] });
    return runLimitArm(f, trial, "once", progress);
  });
  assert.equal(accepted, false);
  const saved = JSON.parse(JSON.stringify(session));
  const { failure } = saved;
  assert.match(failure.error.message, /interrupted second group/);
  assert.deepEqual(failure.rounds, [[success]]);
  assert.deepEqual(failure.rejected.results, [expected[0]]);
  assert.equal(failure.rejected.completedGroups, 1);
  const { sample } = failure.rejected;
  assert.ok(sample.total > 0 && sample.blob.calls > 0);
  assert.equal(sample.listings.calls, 6);
  assert.equal(sample.listings.served, 12);
  assert.equal(sample.evidence, undefined);
  assert.throws(() => limitReport(saved, {}), /Rejected/);
} finally {
  for (const fn of cleanup) fn();
}
