import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { arms, bounds, limitCases, orders, padding } from "../scripts/benchmarks/contract-limit-cases.mjs";
import { treeReader } from "../scripts/benchmarks/contract-tree-reader.mjs";
import { moduleSource } from "../scripts/benchmarks/merge-contract-runner.mjs";
import { limitReport, paired, replayLimits } from "../scripts/benchmarks/check-contract-limits.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";

const data = JSON.parse(readFileSync(new URL("../docs/development/limit-results.json", import.meta.url)));
const source = "export default () => 1;\n";
const header = "100644 blob " + blobId(source) + "\t";
const a = "a".repeat(40), b = "b".repeat(40);
const path = "src/table.js";
const root = resolve("fixture");
const repo = resolve(root, "first");
const other = resolve(root, "other");
const options = { indexed: true, reuse: true, rememberOverflow: true };
const record = (name) => header + name;
const fixture = { root, repo, readBlob: () => Buffer.from(source), git: (args) => record(args[3]) };
const over = Buffer.from(Array.from({ length: 513 }, (_, i) => record("src/p" + i + ".js") + "\0").join(""));
const tooLarge = () => { throw Object.assign(Error("overflow"), { code: "ENOBUFS" }); };

test("an interrupted second group retains partial evidence and disqualifies the session", () => {
  const helper = fileURLToPath(new URL("./helpers/check-limit-fixture.mjs", import.meta.url));
  execFileSync(process.execPath, ["--experimental-vm-modules", helper], { timeout: 30000 });
});

test("padding crosses only the requested boundary", () => {
  const cases = limitCases();
  assert.equal(cases.length, 8);
  assert.equal(new Set(cases.map((s) => s.id)).size, 8);
  for (const [i, spec] of cases.entries()) {
    const { reference } = data.results[i];
    const { paths, shape } = padding(spec, reference.original);
    assert.equal(new Set(paths).size, paths.length);
    assert.ok(paths.every((p) => p.startsWith(spec.prefix + "/limit/") && p.endsWith(".txt")));
    const bytes = paths.reduce((n, name) => n + Buffer.byteLength(record(name) + "\0"), reference.original.bytes);
    assert.deepEqual(shape, { entries: reference.original.entries + paths.length, bytes });
    assert.equal(shape[spec.dimension], bounds[spec.dimension] + Number(spec.over));
    assert.deepEqual(reference.shapes, Array(5).fill(shape));
  }
});

test("overflow hints are exact to clone, tree, source prefix and batch", () => {
  for (const [dimension, listTree] of [["bytes", tooLarge], ["entries", () => over]]) {
    const f = { ...fixture, listTree };
    const { reader, stats, overflow } = treeReader(f, options);
    for (const [dir, tree, name] of [[repo, a, path], [other, a, path], [repo, b, path],
      [repo, a, "source/table.js"], [repo, a, path]]) {
      assert.equal(moduleSource(reader, dir, tree, name), source);
    }
    assert.equal(stats.listings.calls, 4);
    assert.equal(stats["ls-tree"].calls, 5);
    assert.equal(overflow[dimension], dimension === "entries" ? 3 : 4);
    assert.equal(overflow.skipped, 1);
    const fresh = treeReader(f, options);
    moduleSource(fresh.reader, repo, a, path);
    assert.equal(fresh.stats.listings.calls, 1);
    assert.equal(fresh.overflow.skipped, 0);
  }
});

test("a skipped listing still fails closed if the exact module lookup fails", () => {
  let available = true;
  const f = { ...fixture, listTree: tooLarge, git: () => available ? record(path) : "" };
  const { reader, overflow } = treeReader(f, options);
  moduleSource(reader, repo, a, path);
  moduleSource(reader, repo, b, path);
  available = false;
  assert.throws(() => moduleSource(reader, repo, a, path), /regular module/);
  assert.equal(overflow.skipped, 1);
});

test("transient, incomplete and malformed responses cannot suppress a later listing", () => {
  for (const fail of [() => { throw Error("offline"); }, () => Buffer.from(record(path)),
    () => Buffer.from(record("src/other.js") + "\0")]) {
    let calls = 0;
    const f = { ...fixture, listTree: () => ++calls === 1 ? fail() : Buffer.from(record(path) + "\0") };
    const { reader, stats, overflow } = treeReader(f, options);
    for (const tree of [a, b, a]) moduleSource(reader, repo, tree, path);
    assert.equal(calls, 3);
    assert.equal(overflow.skipped, 0);
    assert.equal(stats.listings.served, 2);
    assert.equal(stats["ls-tree"].calls, 1);
  }
});

test("remember at most five overflow hints without losing exact path checks", () => {
  const { reader, stats, overflow } = treeReader({ ...fixture, listTree: tooLarge }, options);
  for (const n of [1, 2, 3, 4, 5, 6, 1, 6]) moduleSource(reader, repo, String(n).repeat(40), path);
  assert.equal(overflow.skipped, 1);
  assert.equal(stats.listings.calls, 7);
  assert.equal(stats["ls-tree"].calls, 8);
});

test("each strategy occupies each position twice and savings must survive slow runs", () => {
  assert.equal(new Set(orders.map((order) => order.join())).size, 6);
  for (const arm of arms) {
    for (let i = 0; i < 3; i++) assert.equal(orders.filter((r) => r[i] === arm).length, 2);
  }
  const base = Array(6).fill(100);
  assert.equal(paired(base, [95, 95, 95, 95, 95, 125]).passes, false);
  assert.equal(paired(base, [95, 95, 95, 95, 95, 124]).passes, true);
  assert.equal(paired(base, [80, 80, 80, 80, 100, 100]).passes, false);
});

test("all measurements and named failures replay against the pinned unpadded control", () => {
  assert.deepEqual(replayLimits(data), data);
  assert.equal(data.controlsPass, true);
  for (const item of data.results) {
    for (const [name, passed] of Object.entries(item.repeatable)) {
      assert.equal(passed, item.summaries.every((s) => s.results[name].wins >= 5 && s.results[name].saving > 0));
    }
  }
});

test("invalid references, counter drift, missing samples and failed sessions cannot qualify", () => {
  for (const change of [
    (s) => { s.reference.shapes[1].bytes++; },
    (s) => { s.reference.observed[0].files[0].after = a; },
    (s) => { s.reference.runs.left.results.nan = true; },
    (s) => { s.reference.parent = b; },
    (s) => { s.samples[1].pop(); },
    (s) => { s.samples[0][0][2].evidence = "0".repeat(64); },
    (s) => { s.samples[1][0][2].overflow.skipped--; },
    (s) => { s.samples[1][0][2].listings.invalid--; },
    (s) => { s.samples[0][0][1].listings.ns = s.samples[0][0][1].total; },
    (s) => { s.samples[1][0][1]["ls-tree"].calls--; },
    (s) => { s.samples[1][0][1].hits++; }
  ]) {
    const copy = structuredClone(data);
    change(copy.results[1]);
    assert.throws(() => replayLimits(copy));
  }
  assert.throws(() => limitReport({ failure: {} }, {}), /Rejected/);
});
