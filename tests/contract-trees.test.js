import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gitFixture, treeListingBytes } from "./helpers/git-fixture.js";
import { parseListing, treeEntryLimit, treeReader } from "../scripts/benchmarks/contract-tree-reader.mjs";
import { replayTrees, treeReport } from "../scripts/benchmarks/check-contract-trees.mjs";
import { moduleSource } from "../scripts/benchmarks/merge-contract-runner.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

const source = "export default () => 1;\n";
const tree = "1".repeat(40);
const path = "src/table.js";
const record = (name = path, id = blobId(source)) => "100644 blob " + id + "\t" + name;
const listing = (...entries) => Buffer.from(entries.join("\0") + "\0");
const fixture = {
  root: resolve("example"), repo: resolve("example", "main"),
  git: () => record(), readBlob: () => Buffer.from(source)
};
const options = { indexed: true, reuse: true };
const report = JSON.parse(readFileSync(new URL("../docs/development/tree-results.json", import.meta.url)));

test("accept bounded NUL records and discard ambiguous or incomplete listings as a whole", () => {
  const valid = Array.from({ length: treeEntryLimit }, (_, i) => record("src/p" + i + ".js"));
  assert.equal(parseListing(listing(...valid), "src").size, treeEntryLimit);
  const a = record();
  for (const invalid of [
    Buffer.alloc(0), Buffer.from(a), Buffer.concat([listing(a), Buffer.from([255, 0])]),
    listing(a, a), listing(a, record(path, tree)), listing(a, record(path + "/a.js")),
    listing(record(path + "/a.js"), a), listing(a, record("src/../b.js")),
    listing(a, record("src//b.js")), listing(a, record("src/b\n.js")),
    listing(a, record("source/b.js")), listing(a, a.replace("100644", "120000")),
    listing(a.replace("blob", "tree")), listing(record(path, "0".repeat(40))),
    listing(record(path, "abc")), listing(...valid, a),
    Buffer.alloc(treeListingBytes + 1), listing(record("src/" + "a".repeat(255))),
    listing(record("src/" + "x/".repeat(8) + "b.js"))
  ]) {
    assert.equal(parseListing(invalid, "src"), null);
    const { reader, stats } = treeReader({ ...fixture, listTree: () => invalid }, options);
    assert.equal(moduleSource(reader, fixture.repo, tree, path), source);
    assert.equal(stats.listings.invalid, 1);
    assert.equal(stats.listings.served, 0);
    assert.equal(stats["ls-tree"].calls, 1);
  }
});

test("one active listing is bound to the exact clone, tree and directory", () => {
  const seen = [];
  const { reader, stats } = treeReader({ ...fixture, listTree(oid, prefix, dir) {
    seen.push([dir, oid, prefix]);
    return listing(record(prefix + "/table.js"));
  } }, options);
  const other = resolve("example", "other");
  const second = "2".repeat(40);
  const sequence = [[fixture.repo, tree, "src"], [other, tree, "src"], [other, second, "src"],
    [other, second, "source"], [fixture.repo, tree, "src"]];
  for (const [dir, oid, prefix] of sequence) {
    for (let i = 0; i < 2; i++) assert.equal(moduleSource(reader, dir, oid, prefix + "/table.js"), source);
  }
  assert.deepEqual(seen, sequence);
  assert.equal(stats.listings.served, 10);
  assert.equal(stats["ls-tree"].calls, 0);
  assert.equal(stats.blob.calls, 2);
});

test("absent or failed listings use exact Git evidence and never invent a module", () => {
  for (const listTree of [() => listing(record("src/other.js")), () => { throw Error("overflow"); }]) {
    const { reader, stats } = treeReader({ ...fixture, listTree }, options);
    assert.equal(moduleSource(reader, fixture.repo, tree, path), source);
    assert.throws(() => moduleSource(reader, fixture.repo, tree, "src/missing.js"), /regular module/);
    assert.equal(stats.listings.calls, 1);
    assert.equal(stats["ls-tree"].calls, 2);
    assert.equal(stats.listings.served, 0);
  }
  const { reader } = treeReader({ ...fixture, listTree: () => listing(record(path, tree)) }, options);
  assert.throws(() => moduleSource(reader, fixture.repo, tree, path), /Unverified/);
});

test("a real oversized listing falls back without admitting a partial Git response", (t) => {
  const f = gitFixture(t, { committed: false });
  f.write(path, source);
  const oid = f.git(["hash-object", "-w", path]);
  const names = Array.from({ length: 330 }, (_, i) => "src/" + "a".repeat(150) + i + ".js");
  for (const name of names) f.write(name, source);
  f.commit();
  const actual = f.git(["rev-parse", "HEAD^{tree}"]);
  assert.equal(f.git(["rev-parse", "HEAD:" + path]), oid);
  assert.throws(() => f.listTree(actual, "src"), (e) => e.code === "ENOBUFS");
  const { reader, stats } = treeReader(f, options);
  assert.equal(moduleSource(reader, f.repo, actual, path), source);
  assert.equal(stats.listings.invalid, 1);
  assert.equal(stats["ls-tree"].calls, 1);
});

test("indexing retains independent VMs and rejects changed modes and deleted entries", () => {
  const helper = fileURLToPath(new URL("./helpers/check-blob-fixture.mjs", import.meta.url));
  execFileSync(process.execPath, ["--experimental-vm-modules", helper, "--listed"], { timeout: 30000 });
});

test("both processes replay the same lookup evidence and paired decisions", () => {
  assert.deepEqual(replayTrees(report), report);
  assert.equal(report.controlsPass, true);
  for (const project of report.results) {
    for (const [mode, before, after] of [
      ["fresh", "individual", "listed"], ["reuse", "individualReuse", "listedReuse"]
    ]) {
      const qualified = project.samples.every(({ rounds }) => {
        const differences = rounds.map((r) => {
          const a = r.find((s) => s.arm === before);
          const b = r.find((s) => s.arm === after);
          assert.equal(b.evidence, a.evidence);
          assert.equal(b.blob.calls, a.blob.calls);
          assert.equal(b.listings.served + b["ls-tree"].calls, a["ls-tree"].calls);
          assert.ok(b.listings.calls + b["ls-tree"].calls < a["ls-tree"].calls);
          return a.total - b.total;
        });
        return differences.filter((x) => x > 0).length >= 6 && differences.reduce((a,b) => a+b) > 0;
      });
      assert.equal(project.repeatable[mode], qualified);
    }
  }
});

test("a changed path digest, physical counts, bounds, order or failure invalidates the replay", () => {
  for (const mutate of [
    (s) => { s.evidence = "0".repeat(64); }, (s) => { s.blob.calls--; }, (s) => { s.hits++; },
    (s) => { s.listings.served--; }, (s) => { s["ls-tree"].calls++; },
    (s) => { s.listings.calls--; }, (s) => { s.listings.ns = s.total; },
    (s) => { s.listings.bytes = treeListingBytes * s.listings.calls + 1; },
    (s) => { s.listings.entries = treeEntryLimit * s.listings.calls + 1; },
    (s) => { s.arm = "individual"; }
  ]) {
    const changed = structuredClone(report);
    mutate(changed.results[0].samples[0].rounds[0].find((s) => s.arm === "listed"));
    assert.throws(() => replayTrees(changed));
  }
  assert.throws(() => treeReport({ failure: {} }, {}), /Rejected/);
});
