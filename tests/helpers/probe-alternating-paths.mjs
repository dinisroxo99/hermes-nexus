// Invoke with VM modules enabled. All source and Git state is disposable.
import assert from "node:assert/strict";
import { gitFixture } from "./git-fixture.js";
import { pathSlot } from "../../scripts/benchmarks/contract-path-slot.mjs";
import { pathReader } from "../../scripts/benchmarks/contract-path-reader.mjs";
import { checkTree } from "../../scripts/benchmarks/merge-contract-runner.mjs";

const cleanups = [];
const a = "src/a.js", b = "src/longer.js", c = "src/c.js";
const suite = (name) => ({ entries: [name], expressions: { fresh: "api() === 1" } });
function create() {
  const f = gitFixture({ after(fn) { cleanups.push(fn); } }, { committed: false });
  for (const name of [a, b, c]) f.write(name, "let n = 0; export default () => ++n;\n");
  f.commit();
  return f;
}
function current(f) {
  return { project: "café", revision: f.git(["rev-parse", "HEAD"]), tree: f.git(["rev-parse", "HEAD^{tree}"]) };
}
function size(f, base, name) {
  return Buffer.byteLength(JSON.stringify([f.repo, base.project, base.revision, base.tree, [name]])) +
    Buffer.byteLength(JSON.stringify([name]));
}
try {
  const f = create(), other = create();
  const base = current(f);
  assert.deepEqual(current(other), base);
  const bytesA = size(f, base, a), bytesB = size(f, base, b);
  const lookup = (slot, name, binding = base, repo = f) =>
    slot(repo, binding, suite(name), { revisions: 0, queries: 0, blobs: 0 });
  const slot = (byteLimit) => pathSlot({ capacity: 2, byteLimit });
  const exact = slot(bytesA + bytesB);
  const first = await lookup(exact, a);
  assert.equal(first.size, bytesA);
  first.candidates.paths[0] = c;
  const second = await lookup(exact, b);
  assert.deepEqual(second.storage, { count: 2, retained: bytesA + bytesB, evictions: 0, admitted: true });
  const again = await lookup(exact, a);
  assert.equal(again.hit, true);
  assert.deepEqual(again.graph.paths, [a]);
  const third = await lookup(exact, c);
  assert.equal(third.storage.evictions, 1);
  assert.equal((await lookup(exact, a)).hit, true);
  assert.equal((await lookup(exact, b)).hit, false);

  const short = slot(bytesA + bytesB - 1);
  await lookup(short, a);
  assert.deepEqual((await lookup(short, b)).storage,
    { count: 1, retained: bytesB, evictions: 1, admitted: true });
  assert.equal((await lookup(short, a)).hit, false);

  const small = slot(bytesB - 1);
  await lookup(small, a);
  const oversize = await lookup(small, b);
  assert.equal(oversize.candidates, undefined);
  assert.deepEqual(oversize.storage, { count: 1, retained: bytesA, evictions: 0, admitted: false });
  const { reader, stats } = pathReader(f, base, oversize.candidates);
  assert.equal((await checkTree(reader, f.repo, base.tree, suite(b))).results.fresh, true);
  assert.equal(stats.listings.calls, 0);
  assert.equal(stats["ls-tree"].calls, 1);
  assert.equal((await lookup(small, a)).hit, true);

  const bound = slot(2048);
  await lookup(bound, a);
  assert.equal((await lookup(bound, a, base, other)).hit, false);
  assert.equal((await lookup(bound, a, { ...base, project: "other" })).hit, false);
  assert.equal((await lookup(bound, a)).hit, false);
  f.git(["commit", "--allow-empty", "-m", "New base, same tree"]);
  await assert.rejects(lookup(bound, a), { code: "ERR_ASSERTION" });
  const next = current(f);
  assert.equal(next.tree, base.tree);
  assert.equal((await lookup(bound, a, next)).hit, false);
  f.write(a, 'import value from "./c.js"; export default value;\n');
  f.commit("New base and import");
  await assert.rejects(lookup(bound, a, next), { code: "ERR_ASSERTION" });
  const changed = await lookup(bound, a, current(f));
  assert.equal(changed.hit, false);
  assert.deepEqual(changed.graph.paths, [a, c]);
  await assert.rejects(lookup(bound, a, { ...current(f), tree: base.tree }), { code: "ERR_ASSERTION" });
} finally {
  for (const cleanup of cleanups) cleanup();
}
