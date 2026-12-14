import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/calibration-acceptance.mjs", import.meta.url));
const counted = fileURLToPath(new URL("../scripts/benchmarks/once-check.mjs", import.meta.url));

function fixture(t, id, files, oracle = script) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-calibration-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(name, code) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, code);
  }
  for (const [file, text] of Object.entries(files.dependencies)) write(file, text);
  return (provider, caller, task = id) => {
    write(files.provider, provider);
    write(files.caller, caller);
    const args = ["--experimental-vm-modules", "--no-warnings", "--max-old-space-size=96", oracle, task, root];
    return spawnSync(process.execPath, args, { timeout: 10_000, encoding: "utf8" });
  };
}

function grade(result) {
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(report), ["acceptance", "regression", "caller"]);
  for (const group of Object.values(report)) {
    assert.ok(group.total > 0);
    assert.equal(group.passed + group.failed.length, group.total);
  }
  return report;
}

function controls(run, providers, callers, broken) {
  for (const [i, provider] of providers.entries()) {
    for (const [j, caller] of callers.entries()) {
      const report = grade(run(provider, caller));
      assert.equal(report.acceptance.passed, i ? report.acceptance.total : 0);
      assert.deepEqual(report.regression.failed, []);
      assert.deepEqual(report.caller.failed, i && !j ? broken : []);
    }
  }
}

function d3(t, oracle) {
  return fixture(t, "d3-transpose", {
    provider: "src/transpose.js",
    caller: "src/zip.js",
    dependencies: { "src/min.js": "export default values => Math.min(...values);" }
  }, oracle);
}

const transpose = fallback => `
  import min from "./min.js";
  export default function transpose(rows) {
    if (!rows.length) return ${fallback};
    const width = min(Array.from(rows, row => row.length));
    return Array.from({length: width}, (_, i) => Array.from(rows, row => row[i]));
  }`;
const zip = fallback => `
  import transpose from "./transpose.js";
  const shared = [];
  export default function zip() { return transpose(arguments) ${fallback}; }`;

test("transpose changes only zero-row matrices and zip always returns independent empty arrays", t => {
  const run = d3(t);
  controls(run, [transpose("[]"), transpose("null")], [zip(""), zip("?? []")], ["noArguments", "fresh"]);
  const reused = grade(run(transpose("null"), zip("?? shared")));
  assert.deepEqual(reused.caller.failed, ["fresh"]);
  const noColumns = transpose("null").replace("return Array.from", "if (!width) return null; return Array.from");
  const ragged = grade(run(noColumns, zip("?? []")));
  assert.deepEqual(ragged.regression.failed, ["emptyRow", "raggedEmpty"]);
  assert.deepEqual(ragged.caller.failed, []);
});

function ramda(t, oracle) {
  return fixture(t, "ramda-isnil", {
    provider: "source/isNil.js",
    caller: "source/isNotNil.js",
    dependencies: {
      "source/internal/_isPlaceholder.js": "export default x => x != null && x['@@functional/placeholder'] === true;",
      "source/internal/_curry1.js": `
        import hole from './_isPlaceholder.js';
        export default fn => function op(x) { return !arguments.length || hole(x) ? op : fn(x); };`
    }
  }, oracle);
}

const nil = expression => `
  import curry from "./internal/_curry1.js";
  export default curry(x => ${expression});`;
const notNil = expression => `
  import isNil from "./isNil.js";
  import curry from "./internal/_curry1.js";
  export default curry(x => ${expression});`;

test("the supplemental count identifies lost and repeated invocations even when the caller still works", t => {
  const extra = "?? []";
  const twice = zip(extra).replace("return transpose", "transpose(arguments); return transpose");
  const skipped = notNil("x === '' || !isNil(x)");
  for (const [result, failures] of [
    [d3(t, counted)(transpose("null"), zip(extra)), 0],
    [d3(t, counted)(transpose("null"), twice), 4],
    [ramda(t, counted)(nil("x == null || x === ''"), notNil("!isNil(x) || x === ''")), 0],
    [ramda(t, counted)(nil("x == null || x === ''"), skipped), 1]
  ]) {
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(report.caller.failed, []);
    assert.equal(report.invocation.total, 4);
    assert.equal(report.invocation.failed.length, failures);
  }
});

test("isNil distinguishes the primitive empty string from coercible values and isNotNil keeps booleans", t => {
  const run = ramda(t);
  const next = nil("x == null || x === ''");
  const caller = notNil("!isNil(x) || x === ''");
  controls(run, [nil("x == null"), next], [notNil("!isNil(x)"), caller], ["emptyString", "partialEmpty"]);
  const loose = grade(run(nil("x == null || x == ''"), caller));
  assert.deepEqual(loose.regression.failed, ["numeric", "booleans", "objects", "partial"]);
  const truthy = grade(run(next, notNil("!isNil(x) || (x === '' ? 1 : false)")));
  assert.deepEqual(truthy.caller.failed, ["emptyString", "partialEmpty"]);
  const noCurry = grade(run("export default x => x == null || x === '';", caller));
  assert.deepEqual(noCurry.acceptance.failed, ["partial", "placeholder"]);
  assert.deepEqual(noCurry.regression.failed, ["partial"]);
});

test("reject detached, unsupported and host-dependent calibration graphs before measurement", t => {
  const run = d3(t);
  for (const result of [
    run(transpose("null"), "export default () => [];"),
    run("import fs from 'node:fs';" + transpose("null"), zip("")),
    run(transpose("null"), zip("").replace("./transpose.js", "././transpose.js")),
    run(transpose("null"), zip(""), "constructor"),
    run(transpose("null"), zip(""), "d3-count"),
    run("export default null;", zip(""))
  ]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "calibration_acceptance_unavailable");
  }
});
