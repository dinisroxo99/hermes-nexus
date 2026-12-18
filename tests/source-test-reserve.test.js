import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { collectContextSources } from "../src/lib/project-context-files.js";
import { buildProjectImpact } from "../src/lib/project-impact-service.js";
import { buildTaskBrief } from "../src/lib/task-brief.js";
import { buildProjectTaskContext } from "../src/lib/task-context.js";

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "source-test-reserve-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const absolutePath = path.join(root, "project");
  fs.mkdirSync(absolutePath);
  return { root, absolutePath, write(file, text) {
    const destination = path.join(absolutePath, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, text);
  } };
}

const paths = (observation) => observation.files.map((file) => file.path);
const bytes = (observation) => observation.files.reduce((sum, file) => sum + file.byteSize, 0);
const target = "src/item.ts";

function observeReads(t, f) {
  const read = fs.readSync;
  const reads = [];
  t.mock.method(fs, "readSync", (fd, ...args) => {
    const count = read(fd, ...args);
    const absolute = fs.readlinkSync(`/proc/self/fd/${fd}`);
    if (absolute.startsWith(f.absolutePath + path.sep)) reads.push([path.relative(f.absolutePath, absolute), count]);
    return count;
  });
  return reads;
}

test("reserve admits an eligible test under byte pressure without losing the explicit source", (t) => {
  const f = fixture(t);
  f.write(target, "item");
  f.write("archive.txt", "a".repeat(96));
  f.write("tests/item.test.ts", "test!!");
  const result = collectContextSources(f, { priorityPaths: [target], maxTotalBytes: 100 });
  assert.ok(paths(result).includes(target));
  assert.deepEqual(result.explicitOmissions, []);
  assert.equal(result.truncated, true);
  assert.ok(result.diagnostics.some(({ code }) => code === "source_byte_limit"));
  assert.ok(bytes(result) <= 100);
  assert.deepEqual(paths(result), [target, "tests/item.test.ts"], "the byte budget must leave room for the eligible test");
});

for (const [maxFiles, advanced] of [[3, 1], [19, 8]]) {
  test(`reserve under file pressure advances ${advanced} tests with ${maxFiles} total places`, (t) => {
    const f = fixture(t);
    f.write(target, "item");
    const production = Array.from({ length: 19 }, (_, i) => `src/block-${String(i).padStart(2, "0")}.ts`);
    const tests = Array.from({ length: 10 }, (_, i) => `tests/unit-${i}.test.ts`);
    for (const file of [...production, ...tests]) f.write(file, "x");
    const result = collectContextSources(f, { priorityPaths: [target], maxFiles });
    assert.equal(result.files.length, maxFiles);
    assert.equal(result.truncated, true);
    assert.ok(result.diagnostics.some(({ code }) => code === "source_file_limit"));
    assert.deepEqual(result.explicitOmissions, []);
    const expected = [...production.slice(0, maxFiles - 1 - advanced), target, ...tests.slice(0, advanced)];
    assert.deepEqual(paths(result), expected, "the reserve must respect both the remaining-place fraction and the eight-file cap");
  });
}

test("explicit sources take all available places before any non-explicit test", (t) => {
  const f = fixture(t);
  f.write("a.test.ts", "T");
  f.write(target, "item");
  f.write("src/second.ts", "next");
  const result = collectContextSources(f, { priorityPaths: ["src/second.ts", target], maxFiles: 2, maxTotalBytes: 8 });
  assert.deepEqual(paths(result), [target, "src/second.ts"]);
  assert.deepEqual(result.explicitOmissions, []);
  assert.equal(bytes(result), 8);
});

test("unused reserved bytes and places are available to the ordinary queue", (t) => {
  const f = fixture(t);
  f.write(target, "item");
  f.write("tests/only.test.ts", "t");
  const production = Array.from({ length: 5 }, (_, i) => `a/block-${i}.ts`);
  for (const file of production) f.write(file, "x".repeat(19));
  const result = collectContextSources(f, { priorityPaths: [target], maxFiles: 7, maxTotalBytes: 100 });
  assert.deepEqual(paths(result), [...production, target, "tests/only.test.ts"]);
  assert.equal(bytes(result), 100);
  assert.equal(result.truncated, false);
  assert.deepEqual(result.diagnostics, []);
});

test("a test over the reserve can use the normal queue without duplicate reads or charges", (t) => {
  const f = fixture(t);
  f.write(target, "item");
  f.write("a-fill.ts", "x".repeat(80));
  f.write("b-keep.ts", "xxx");
  const large = "tests/a-large.test.ts";
  const small = "tests/b-small.test.ts";
  f.write(large, "1234567");
  f.write(small, "123456");
  f.write("zz/overflow.ts", "x");
  const reads = observeReads(t, f);
  const result = collectContextSources(f, { priorityPaths: [target, "src", target], maxTotalBytes: 100 });
  assert.deepEqual(paths(result), ["a-fill.ts", "b-keep.ts", target, large, small]);
  assert.deepEqual([...reads].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
    result.files.map((file) => [file.path, file.byteSize]));
  assert.equal(bytes(result), 100);
  assert.equal(result.truncated, true);
  assert.deepEqual(result.diagnostics, [{ code: "source_byte_limit", path: "zz/overflow.ts" }]);
  const readPaths = reads.map(([file]) => file);
  assert.ok(readPaths.indexOf(large) > readPaths.indexOf("b-keep.ts"), "seven bytes must not fit in the six-byte reserve");
  assert.equal(readPaths[1], small, "the six-byte test must be advanced after the explicit source");
});

test("reserve respects exclusions, symlinks, nested roots and the individual file cap", (t) => {
  const f = fixture(t);
  f.write(target, "item");
  f.write("tests/accepted.test.ts", "ok");
  f.write("tests/oversized.test.ts", "123456789");
  f.write("tests/.env.test.ts", "x");
  f.write("tests/private/unit.test.ts", "x");
  f.write("tests/nested/.git", "gitdir: elsewhere");
  f.write("tests/nested/unit.test.ts", "x");
  fs.symlinkSync(path.join(f.absolutePath, target), path.join(f.absolutePath, "tests/link.test.ts"));
  const reads = observeReads(t, f);
  const result = collectContextSources(f, { priorityPaths: [target], maxFileBytes: 8, maxTotalBytes: 164,
    excludedPaths: ["tests/private"] });
  assert.deepEqual(paths(result), [target, "tests/accepted.test.ts"]);
  assert.deepEqual(reads.map(([file]) => file).sort(), paths(result));
  assert.equal(result.truncated, true);
  assert.deepEqual(result.diagnostics, [{ code: "source_byte_limit", path: "tests/oversized.test.ts" }]);
});

test("when everything fits, priority leaves the canonical sources and digest unchanged", (t) => {
  const f = fixture(t);
  f.write("tests/a.test.ts", "a");
  f.write("src/second.ts", "next");
  f.write(target, "item");
  f.write("README.md", "notes");
  const ordinary = collectContextSources(f);
  const prioritized = collectContextSources(f, { priorityPaths: ["src/second.ts", target] });
  assert.deepEqual(paths(ordinary), ["README.md", target, "src/second.ts", "tests/a.test.ts"]);
  assert.deepEqual(prioritized, { ...ordinary, explicitOmissions: [] });
  assert.deepEqual(collectContextSources(f, { priorityPaths: [target, "src/second.ts"] }), prioritized);
});

// Only the Git revision boundary is doubled: collect, analyze, compose and reverify on real fixture files.
function projectFixture(t) {
  const f = fixture(t);
  const projectId = "PrJ_ReserveFixture";
  const gitDir = path.join(f.absolutePath, ".git");
  fs.mkdirSync(gitDir);
  const git = new Map([
    ["rev-parse --is-inside-work-tree", "true\n"], ["rev-parse --show-toplevel", f.absolutePath],
    ["rev-parse --absolute-git-dir", gitDir], ["rev-parse --path-format=absolute --git-common-dir", gitDir],
    ["symbolic-ref --quiet --short HEAD", "main\n"], ["rev-parse --verify --quiet HEAD", "1".repeat(40)],
    ["status --porcelain=v1 -z --untracked-files=all --ignore-submodules=none", ""]
  ]);
  const stub = t.mock.method(childProcess, "execFileSync", (command, args) => {
    assert.equal(command, "git");
    assert.deepEqual(args.slice(0, 4), ["-c", "core.fsmonitor=false", "-C", f.absolutePath]);
    const query = args.slice(4).join(" ");
    assert.ok(git.has(query), query);
    return git.get(query);
  });
  syncBuiltinESMExports();
  t.after(() => { stub.mock.restore(); syncBuiltinESMExports(); });
  f.write("package.json", "{}\n");
  f.write(target, "export class Item {}\n");
  f.write("src/second.ts", "export class Second {}\n");
  f.write("src/client.ts", "import { Item } from './item'; export function useItem() { return Item; }\n");
  f.write("tests/item.test.ts", "import { Item } from '../src/item'; export function itemTest() { return Item; }\n");
  f.write("tests/second.test.ts", "export function unrelatedTest() { return 1; }\n");
  const manualProjectsFile = path.join(f.root, "projects.json");
  fs.writeFileSync(manualProjectsFile, JSON.stringify([{ name: "Fixture", projectId, rootId: "test", relativePath: "project" }]));
  const options = { prioritizeExplicit: true, registry: { roots: [{ id: "test", path: f.root }], manualProjectsFile,
    discoveredProjectsFile: path.join(f.root, "discovered.json") } };
  return { ...f, projectId, options, task: { title: "Inspect sources", paths: ["src/second.ts", target] } };
}

test("an admitted test without a graph connection does not become an Impact candidate", (t) => {
  const { projectId, task, options } = projectFixture(t);
  const context = buildProjectTaskContext({ projectId, task }, options);
  const impact = buildProjectImpact(projectId, { paths: task.paths, includeTests: true }, options);
  assert.ok(context.sections.tests.items.some(({ path }) => path === "tests/second.test.ts"));
  assert.equal(impact.snapshotToken, context.analysis.snapshotToken);
  assert.deepEqual(impact.affectedTests.candidates.map(({ path }) => path), ["tests/item.test.ts"]);
  assert.equal(impact.affectedTests.candidates[0].origins[0].minimumDistance, 1);
});

test("Context, Impact and Task Brief reverify the same reserved snapshot under pressure", (t) => {
  const f = projectFixture(t);
  const { projectId, task } = f;
  const options = { ...f.options, sourceLimits: { maxFiles: 7 } };
  for (let i = 0; i < 4; i++) f.write(`store/archive-${i}.txt`, "archive\n");
  const context = buildProjectTaskContext({ projectId, task, limits: { files: 1 } }, options);
  const reversed = [...task.paths].reverse();
  const impact = buildProjectImpact(projectId, { paths: reversed, includeTests: true }, options);
  const withoutTests = buildProjectImpact(projectId, { paths: task.paths, includeTests: false }, options);
  const brief = buildTaskBrief(projectId, { task, expectedSnapshotToken: impact.snapshotToken }, options);
  assert.deepEqual(context.sections.files.items.map(({ path }) => path), ["src/second.ts"]);
  assert.equal(context.sections.files.truncated, true);
  assert.equal(context.observation.incomplete, true);
  assert.equal(impact.observation.incomplete, true);
  assert.ok(impact.completeness.source.includes("source_limit"));
  assert.equal(brief.coverage.source.truncated, true);
  assert.equal(brief.coverage.incomplete, true);
  assert.equal(impact.snapshotToken, context.analysis.snapshotToken);
  assert.equal(withoutTests.snapshotToken, impact.snapshotToken);
  assert.deepEqual(withoutTests.affectedTests, { status: "not_requested", candidates: [] });
  assert.equal(brief.binding.snapshotToken, impact.snapshotToken);
  assert.equal(brief.binding.sourceDigest, context.observation.sourceDigest);
  assert.deepEqual(context.sections.tests.items.map(({ path }) => path), ["tests/item.test.ts", "tests/second.test.ts"],
    "both eligible tests must reach the shared bounded snapshot");
  assert.deepEqual(impact.affectedTests.candidates.map(({ path }) => path), ["tests/item.test.ts"]);
  assert.match(brief.text, /Tests tests\/item\.test\.ts/);
});
