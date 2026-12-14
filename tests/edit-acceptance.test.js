import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/edit-acceptance.mjs", import.meta.url));

function sourceFixture(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-edit-test-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const write = (name, code) => {
    const file = path.join(repo, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, code);
  };
  return { repo, write };
}

function run(task, repo) {
  const args = ["--experimental-vm-modules", "--no-warnings", "--max-old-space-size=96", script, task, repo];
  return spawnSync(process.execPath, args, { timeout: 10_000, encoding: "utf8" });
}

function measure(task, repo) {
  const result = run(task, repo);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(report), ["acceptance", "regression", "upstream"]);
  for (const section of Object.values(report)) {
    assert.ok(section.total > 0);
    assert.equal(section.passed + section.failed.length, section.total);
  }
  return report;
}

function unavailable(task, repo) {
  const result = run(task, repo);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr.trim(), "edit_acceptance_unavailable");
}

test("range distinguishes two descending arguments from a single negative bound and explicit steps", (t) => {
  const f = sourceFixture(t);
  const install = (condition) => f.write("src/range.js", `
    export default function range(start, stop, step) {
      if (arguments.length === 1) [start, stop] = [0, start];
      start = Number(start);
      stop = Number(stop);
      if (arguments.length < 3) step = ${condition} ? -1 : 1;
      step = Number(step);
      if (!step) return [];
      const length = Math.ceil((stop - start) / step);
      return Array.from({length}, (_, i) => start + i * step);
    }
  `);
  install("false");
  const initial = measure("d3-range", f.repo);
  assert.equal(initial.acceptance.passed, 0);
  assert.deepEqual(initial.regression.failed, []);
  assert.deepEqual(initial.upstream.failed, []);
  install("start > stop");
  const broken = measure("d3-range", f.repo);
  assert.deepEqual(broken.acceptance.failed, []);
  assert.deepEqual(broken.regression.failed, ["negativeStop"]);
  install("arguments.length === 2 && start > stop");
  const changed = measure("d3-range", f.repo);
  assert.deepEqual(changed.acceptance.failed, []);
  assert.deepEqual(changed.regression.failed, []);
  assert.equal(changed.upstream.passed, 0);
});

test("ascending measures non-comparable inputs and isolates thrown comparisons to the affected cases", (t) => {
  const f = sourceFixture(t);
  f.write("src/ascending.js", `
    export default function compare(a, b) {
      if (a == null || b == null) return Number(a == null) - Number(b == null);
      if (Number.isNaN(a) || Number.isNaN(b)) throw new Error("bad comparison");
      return Number(a > b) - Number(a < b);
    }
  `);
  const report = measure("d3-ascending", f.repo);
  assert.deepEqual(report.acceptance.failed, []);
  assert.deepEqual(report.regression.failed, ["invalidNumber"]);
  assert.equal(report.upstream.passed, 0);
});

function ramdaFixture(t) {
  const f = sourceFixture(t);
  f.write("source/internal/_curry2.js", `
    export default operation => function(a, ...args) {
      return args.length ? operation(a, args[0]) : b => operation(a, b);
    };
  `);
  return f;
}

test("mathMod checks safe-integer precision and distinguishes negative zero from positive zero", (t) => {
  const f = ramdaFixture(t);
  const install = (expression) => f.write("source/mathMod.js", `
    import curry from "./internal/_curry2.js";
    export default curry((m, p) => {
      if (!Number.isInteger(m) || !Number.isInteger(p) || p <= 0) return NaN;
      const residue = m % p;
      return ${expression};
    });
  `);
  install("(p + residue) % p");
  const initial = measure("ramda-mathmod", f.repo);
  assert.equal(initial.acceptance.passed, 0);
  assert.deepEqual(initial.regression.failed, []);
  assert.deepEqual(initial.upstream.failed, []);
  install("residue < 0 ? residue + p : residue");
  const broken = measure("ramda-mathmod", f.repo);
  assert.deepEqual(broken.acceptance.failed, []);
  assert.deepEqual(broken.regression.failed, ["signedZero"]);
  install("residue < 0 ? residue + p : Math.abs(residue)");
  const changed = measure("ramda-mathmod", f.repo);
  for (const section of Object.values(changed)) assert.deepEqual(section.failed, []);
});

test("defaultTo rejects a truthiness shortcut even if empty-string acceptance passes", (t) => {
  const f = ramdaFixture(t);
  f.write("source/defaultTo.js", `
    import curry from "./internal/_curry2.js";
    export default curry((fallback, value) => value || fallback);
  `);
  const report = measure("ramda-default", f.repo);
  assert.deepEqual(report.acceptance.failed, []);
  assert.deepEqual(report.regression.failed, ["zero", "falseValue"]);
  assert.equal(report.upstream.passed, 0);
});

test("missing inputs and disallowed dependencies cannot yield scored responses", (t) => {
  const f = sourceFixture(t);
  unavailable("unknown", f.repo);
  unavailable("d3-range", f.repo);
  for (const name of ["node:fs", "./extra.js", "../extra.js"]) {
    f.write("extra.js", "export default 0;");
    f.write("src/extra.js", "export default 0;");
    f.write("src/range.js", "import '" + name + "'; export default () => [];");
    unavailable("d3-range", f.repo);
  }
  f.write("src/range.js", "export default 1;");
  unavailable("d3-range", f.repo);
});

test("the test context excludes Node globals and dynamic code generation", (t) => {
  const f = sourceFixture(t);
  f.write("src/range.js", `
    if (typeof process !== "undefined" || typeof require !== "undefined") throw Error("unexpected host");
    let blocked = false;
    try { Function("return 1")(); } catch { blocked = true; }
    if (!blocked) throw Error("dynamic evaluation enabled");
    export default () => [];
  `);
  const report = measure("d3-range", f.repo);
  assert.equal(report.acceptance.passed, 0);
  assert.ok(report.regression.failed.length > 0);
});
