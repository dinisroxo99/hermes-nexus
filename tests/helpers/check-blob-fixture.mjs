import assert from "node:assert/strict";
import { gitFixture } from "./git-fixture.js";
import { batchReader } from "../../scripts/benchmarks/contract-blob-reader.mjs";
import { treeReader } from "../../scripts/benchmarks/contract-tree-reader.mjs";
import { checkTree } from "../../scripts/benchmarks/merge-contract-runner.mjs";

const cleanup = [];
try {
  const f = gitFixture({ after(fn) { cleanup.push(fn); } }, { committed: false });
  const provider = "src/counter.js";
  const caller = "src/next.js";
  f.write(provider, "let count = 0; export default () => ++count;");
  f.write(caller, "import counter from './counter.js'; export default () => counter();");
  f.commit();
  const original = f.git(["rev-parse", "HEAD^{tree}"]);
  const listed = process.argv[2] === "--listed";
  const { reader, stats } = listed ? treeReader(f, { indexed: true, reuse: true }) : batchReader(f, true);
  const check = (tree, value) => checkTree(reader, f.repo, tree, {
    entries: [provider, caller],
    expressions: {
      isolated: "globalThis.seen === undefined && (globalThis.seen = true)",
      first: "api() === " + value,
      linked: "caller() === " + (value + 1)
    }
  });
  const pass = { isolated: true, first: true, linked: true };
  assert.deepEqual((await check(original, 1)).results, pass);
  assert.deepEqual((await check(original, 1)).results, pass);
  assert.deepEqual((await check(original, 3)).results, { isolated: true, first: false, linked: false });
  assert.equal(stats.blob.calls, 2);
  assert.equal(stats.hits, 4);

  f.write(provider, "let count = 2; export default () => ++count;");
  f.commit();
  const edited = f.git(["rev-parse", "HEAD^{tree}"]);
  f.write(provider, "throw Error('dirty copy');");
  assert.deepEqual((await check(edited, 3)).results, pass);
  assert.deepEqual((await check(original, 1)).results, pass);
  assert.equal(stats.blob.calls, 3);
  assert.equal(stats.hits, 7);

  // The same bytes at the same path with an unexpected mode must fail.
  f.write(provider, "let count = 2; export default () => ++count;");
  f.git(["update-index", "--chmod=+x", provider]);
  assert.equal(f.git(["rev-parse", ":" + provider]), f.git(["rev-parse", edited + ":" + provider]));
  await assert.rejects(check(f.git(["write-tree"]), 3), /regular module/);
  f.git(["update-index", "--force-remove", provider]);
  await assert.rejects(check(f.git(["write-tree"]), 3), /regular module/);
  assert.equal(stats["ls-tree"].calls, listed ? 2 : 12);
  if (listed) {
    assert.equal(stats.listings.served, 10);
    assert.equal(stats.listings.invalid, 1);
    assert.equal(stats.listings.missing, 1);
  }
  assert.equal(stats.hits, 7);
} finally {
  for (const fn of cleanup) fn();
}
