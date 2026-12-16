import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gitFixture } from "./helpers/git-fixture.js";
import { naturalReport, summarizeProject } from "../scripts/benchmarks/check-natural-graphs.mjs";
import { scanProject } from "../scripts/benchmarks/scan-natural-graphs.mjs";
import { blobId } from "../scripts/benchmarks/select-merge-checks.mjs";
import { staticImports } from "../scripts/benchmarks/verify-natural-imports.mjs";

const hash = (n) => (n + 1).toString(16).padStart(40, "0");
const inventory = (rows, nonregular = []) => ({
  paths: rows.map(([name], i) => ["src/" + name, hash(i)]),
  blobs: rows.map(([, length, links = []], i) => [hash(i), length, links]),
  nonregular
});
const read = (suffix) => readFileSync(new URL("../docs/development/natural-graphs-" + suffix + ".json", import.meta.url));

test("static cycles terminate and large IDs are counted once at the inclusive cutoff", () => {
  const base = inventory([["a.js", 65536, ["./internal/b.js", "./same.js"]],
    ["internal/b.js", 65535, ["../a.js"]]]);
  base.paths.push(["src/same.js", hash(0)]);
  assert.equal(summarizeProject(base).together, 0);
  base.blobs[1][1]++;
  const result = summarizeProject(base);
  assert.equal(result.eligible, 3);
  assert.equal(result.distinct, 2);
  assert.equal(result.candidates[0].paths, 3);
  assert.equal(result.candidates[0].payload, 131072);
  assert.equal(result.candidates[0].listingBytes, base.paths.reduce((n, [p]) => n + p.length + 62, 0));
});

test("aliases with identical bytes resolve relative specifiers from their own directories", () => {
  const record = inventory([["a.js", 65536, ["./dep.js"]], ["dep.js", 65536], ["internal/dep.js", 1]]);
  record.paths.push(["src/internal/a.js", hash(0)]);
  assert.deepEqual(summarizeProject(record).candidates.map((c) => c.root), ["src/a.js"]);
});

test("incomplete closures retain known pairs and all unsupported edge reasons", () => {
  const row = inventory([
    ["a.js", 65536, ["./b.js", "external", "./missing", "../outside.js", "./exec.js",
      { attributed: "./data.js" }, "./bad.js", "./syntax.js", "./huge.js"]],
    ["b.js", 65536], ["bad.js", 3, "invalidText"], ["syntax.js", 3, "syntax"],
    ["huge.js", 262145, "oversize"]
  ], [["src/exec.js", "100755"]]);
  const s = summarizeProject(row);
  assert.equal(s.roots, 2);
  assert.equal(s.together, 1);
  assert.equal(s.resolved, 0);
  assert.equal(s.eligible, 0);
  assert.deepEqual(s.candidates[0].issues,
    ["attributes", "external", "invalidText", "missing", "mode", "outside", "oversize", "syntax"]);
  row.blobs.at(-1)[2] = [];
  assert.throws(() => summarizeProject(row));
});

test("a resolved nested graph can meet the size limits and still fail the literal path grammar", () => {
  for (const extra of [0, 1]) {
    const s = summarizeProject(inventory([["a.js", 130000, ["./deep/path.js"]], ["deep/path.js", 132036 + extra]]));
    assert.equal(s.bounded, 1);
    assert.equal(s.eligible, 0);
    assert.equal(s.excluded.literalPath, 1);
    assert.equal(s.candidates[0].split, Boolean(extra));
  }
});

test("a closure is checked against path, name, listing and payload budgets independently", () => {
  function fan(n, width = 4, size = 1) {
    const rest = Array.from({ length: n - 1 }, (_, i) => [String(i).padStart(width, "x") + ".js", i ? size : 65536]);
    return summarizeProject(inventory([["main.js", 65536, rest.map(([p]) => "./" + p)], ...rest]));
  }
  assert.equal(fan(96).eligible, 1);
  assert.deepEqual(fan(97).candidates[0].limits, ["pathCount"]);
  assert.deepEqual(fan(96, 170).candidates[0].limits, ["nameBytes"]);
  assert.deepEqual(fan(2, 250).candidates[0].limits, ["pathLength"]);
  assert.deepEqual(fan(300, 180).candidates[0].limits, ["pathCount", "nameBytes", "listingBytes"]);
  assert.deepEqual(fan(20, 4, 262144).candidates[0].limits, ["payload"]);
});

test("bare Git scan checks content and parses static imports without evaluating source", (t) => {
  const f = gitFixture(t);
  const source = Buffer.from([
    'import "./dep.js"; export * from "./again.js";',
    'throw new Error("never execute this module");',
    'import("./dynamic.js"); require("./common.js");',
    '// export * from "./comment.js";'
  ].join("\n"));
  const names = ["./again.js", "./dep.js"];
  assert.deepEqual(staticImports(source), names);
  f.write("src/main.js", source);
  f.write("src/dep.js", "export default 0;");
  f.write("src/again.js", "export const x = 1;");
  f.write("src/bad.js", Buffer.from([255]));
  f.write("src/invalid.js", "export {");
  f.write("src/padded.js", "//" + "x".repeat(262142));
  f.write("src/huge.js", "x".repeat(262145));
  f.write("test/outside.js", "throw Error()");
  const revision = f.commit("Test static inspection");
  const dir = join(f.root, "bare");
  f.git(["clone", "--bare", "--no-local", f.repo, dir]);
  assert.throws(() => scanProject(f.repo, { revision }));
  assert.throws(() => scanProject(dir, { revision: "HEAD" }));
  const cli = new URL("../scripts/benchmarks/scan-natural-graphs.mjs", import.meta.url);
  const code = `import { scanProject, inspectSource } from ${JSON.stringify(cli.href)};
    import assert from "node:assert/strict";
    assert.throws(() => inspectSource(Buffer.from("sample"), "0".repeat(40)));
    const row = scanProject(process.argv[1], { revision: process.argv[2] });
    console.log(JSON.stringify(row));`;
  const r = JSON.parse(execFileSync(process.execPath, ["--experimental-vm-modules",
    "--input-type=module", "-e", code, dir, revision], { stdio: ["ignore", "pipe", "pipe"] }));
  assert.equal(r.paths.length, 7);
  const result = (p) => r.blobs.find(([id]) => id === r.paths.find(([n]) => n === "src/" + p)[1]);
  assert.equal(result("main.js")[0], blobId(source));
  assert.deepEqual(result("main.js")[2].sort(), names);
  assert.equal(result("bad.js")[2], "invalidText");
  assert.equal(result("invalid.js")[2], "syntax");
  assert.deepEqual(result("padded.js")[2], []);
  assert.equal(result("huge.js")[2], "oversize");
});

test("the pinned inventory reproduces every exclusion and preserves the zero eligible result", () => {
  const raw = read("inventory");
  const report = naturalReport(raw);
  assert.deepEqual(report, JSON.parse(read("results")));
  assert.deepEqual(report.results.map((r) =>
    [r.files, r.large.length, r.together, r.resolved, r.bounded, r.eligible]), [
    [361, 2, 0, 0, 0, 0], [709, 5, 8, 0, 0, 0], [193, 10, 17, 7, 7, 0],
    [81, 0, 0, 0, 0, 0], [58, 0, 0, 0, 0, 0]
  ]);
  const pdf = report.results[2].candidates;
  assert.equal(pdf.filter((c) => c.split).length, 7);
  for (const c of pdf.filter((c) => !c.issues.length)) {
    assert.equal(c.unsupported, c.paths);
    assert.equal(c.split, false);
    assert.deepEqual(c.large, ["src/display/annotation_layer.js", "src/display/editor/tools.js"]);
  }
  const changed = JSON.parse(raw);
  changed.records[0].paths.pop();
  assert.throws(() => naturalReport(Buffer.from(JSON.stringify(changed) + "\n")));
});
