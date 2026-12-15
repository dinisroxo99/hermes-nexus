// Exercise a single policy instance across real base changes in a disposable repository.
import assert from "node:assert/strict";
import { gitFixture } from "./git-fixture.js";
import { createSwitch } from "../../scripts/benchmarks/contract-overflow-switch.mjs";
import { pathReader } from "../../scripts/benchmarks/contract-path-reader.mjs";
import { checkTree } from "../../scripts/benchmarks/merge-contract-runner.mjs";

const cleanups = [];
const entry = "src/example.js";
const suite = { entries: [entry], expressions: { fresh: "api() === 1" } };
try {
  const f = gitFixture({ after(fn) { cleanups.push(fn); } }, { committed: false });
  f.write(entry, "let count = 0; export default () => ++count;\n");
  f.write("source/other.js", "export default () => 1;\n");
  const original = f.commit("Original");
  for (let i = 0; i < 512; i++) f.write("src/padding/" + i + ".txt", "unrelated\n");
  const padded = f.commit("513 entries");
  const largeTree = f.git(["rev-parse", "HEAD^{tree}"]);
  const policy = createSwitch();

  async function visit(mode, reason, hit, project = "demo") {
    const binding = { project, revision: f.git(["rev-parse", "HEAD"]), tree: f.git(["rev-parse", "HEAD^{tree}"]) };
    const plan = policy.select(f, binding, suite);
    assert.deepEqual([plan.mode, plan.reason], [mode, reason]);
    let input = plan.recursive;
    if (mode === "two") {
      const calls = { revisions: 0, queries: 0, blobs: 0 };
      const lookup = await plan.slot(f, binding, suite, calls);
      assert.equal(lookup.hit, hit);
      assert.equal(calls.queries, hit ? 0 : 1);
      assert.equal(plan.probeNs > 0, reason !== null);
      input = pathReader(f, binding, lookup.candidates);
    }
    const result = await checkTree(input.reader, f.repo, binding.tree, suite);
    input.finish();
    assert.equal(result.results.fresh, true);
    assert.equal(input.stats.blob.calls, 1);
    assert.equal(input.stats.listings.calls, 1);
    assert.equal(input.stats["ls-tree"].calls, 0);
  }

  f.git(["switch", "--detach", original]);
  await visit("recursive", null);
  f.git(["switch", "--detach", padded]);
  await visit("two", "entries", false);
  await visit("two", null, true);
  await visit("two", "entries", false, "other");
  await visit("two", "entries", false);
  f.git(["commit", "--allow-empty", "-m", "Same tree, new base"]);
  assert.equal(f.git(["rev-parse", "HEAD^{tree}"]), largeTree);
  await visit("two", "entries", false);
  f.git(["switch", "--detach", original]);
  await visit("recursive", null);
  f.git(["switch", "--detach", padded]);
  await visit("two", "entries", false);
  const binding = { project: "demo", revision: padded, tree: largeTree };
  assert.equal(policy.select(f, binding, { entries: ["source/other.js"] }).mode, "recursive");
  await visit("two", "entries", false);

  // A real listing beyond the probe buffer is inconclusive, even when
  // its source is a regular tree. Retry it and verify the exact fallback.
  f.git(["switch", "--detach", original]);
  for (let i = 0; i < 400; i++) f.write(("src/p" + i + "-").padEnd(113, "x"), "padding\n");
  const revision = f.commit("Beyond the transport limit");
  const tree = f.git(["rev-parse", "HEAD^{tree}"]);
  const raw = f.git(["ls-tree", "-rz", "--full-tree", tree, "--", "src/"]);
  assert.equal(raw.split("\0").length - 1, 401);
  assert.ok(Buffer.byteLength(raw) > 65537);
  for (let i = 0; i < 2; i++) {
    const plan = policy.select(f, { project: "demo", revision, tree }, suite);
    assert.equal(plan.mode, "recursive");
    assert.equal(plan.reason, null);
    const { reader, stats, finish } = plan.recursive;
    const result = await checkTree(reader, f.repo, tree, suite);
    finish();
    assert.equal(result.results.fresh, true);
    assert.equal(stats.listings.calls, 1);
    assert.equal(stats.listings.invalid, 1);
    assert.equal(stats["ls-tree"].calls, 1);
    assert.equal(stats.blob.calls, 1);
  }
} finally {
  for (const cleanup of cleanups) cleanup();
}
