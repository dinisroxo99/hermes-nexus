// Run via Node with VM modules enabled, using disposable Git fixtures only.
import assert from "node:assert/strict";
import { gitFixture } from "./git-fixture.js";
import { pathSlot } from "../../scripts/benchmarks/contract-path-slot.mjs";
import { pathReader } from "../../scripts/benchmarks/contract-path-reader.mjs";
import { checkTree } from "../../scripts/benchmarks/merge-contract-runner.mjs";

const cleanups = [];
const entries = ["src/a.js", "src/b.js"];
function fixture() {
  const f = gitFixture({ after(fn) { cleanups.push(fn); } }, { committed: false });
  for (const name of entries) f.write(name, "let n = 0; export default () => ++n;\n");
  const revision = f.commit();
  return { f, binding: { project: "demo", revision, tree: f.git(["rev-parse", "HEAD^{tree}"]) } };
}

try {
  const { f, binding } = fixture();
  const clone = fixture();
  assert.deepEqual(binding, clone.binding);
  const slot = pathSlot();
  async function check(repo, base, paths, hit) {
    const calls = { revisions: 0, queries: 0, blobs: 0 };
    const result = await slot(repo, base, { entries: paths }, calls);
    assert.equal(result.hit, hit);
    assert.deepEqual(calls, { revisions: 2, queries: hit ? 0 : paths.length, blobs: hit ? 0 : paths.length });
    assert.deepEqual(result.graph.paths, [...paths].sort());
    return result;
  }

  const first = await check(f, binding, entries, false);
  first.graph.paths.push("src/poisoned.js");
  for (let i = 0; i < 2; i++) {
    const { candidates } = await check(f, binding, entries, true);
    const { reader, stats } = pathReader(f, binding, candidates);
    const run = await checkTree(reader, f.repo, binding.tree,
      { entries, expressions: { fresh: "api() === 1 && caller() === 1" } });
    assert.equal(run.results.fresh, true);
    assert.equal(stats.blob.calls, 1);
    assert.equal(stats.hits, 1);
  }
  await check(clone.f, binding, entries, false);
  await check(clone.f, { ...binding, project: "other" }, entries, false);
  await check(clone.f, { ...binding, project: "other" }, entries.toReversed(), false);
  await check(f, binding, entries, false);
  const request = (base) => slot(f, base, { entries }, { revisions: 0, queries: 0, blobs: 0 });
  for (const bad of [{ revision: "" }, { tree: null }, { project: "" }, { tree: "0".repeat(40) }]) {
    await assert.rejects(request({ ...binding, ...bad }), { code: "ERR_ASSERTION" });
  }
  await check(f, binding, entries, false);
  f.git(["commit", "--allow-empty", "-m", "Same tree, different commit"]);
  await assert.rejects(request(binding), { code: "ERR_ASSERTION" });
  await check(f, { ...binding, revision: f.git(["rev-parse", "HEAD"]) }, entries, false);
} finally {
  for (const cleanup of cleanups) cleanup();
}
