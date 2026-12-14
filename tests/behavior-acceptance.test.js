import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/behavior-acceptance.mjs", import.meta.url));

function fixture(t, task, file, helpers = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-behavior-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const entry = path.join(root, file);
  fs.mkdirSync(path.dirname(entry), { recursive: true });
  for (const helper of helpers) {
    const internal = path.join(root, "source/internal");
    fs.mkdirSync(internal, { recursive: true });
    fs.writeFileSync(path.join(internal, helper + ".js"), "export default (a, b) => a / b;");
  }
  return code => {
    fs.writeFileSync(entry, code);
    const args = ["--experimental-vm-modules", "--no-warnings", "--max-old-space-size=96", script, task, root];
    return spawnSync(process.execPath, args, { timeout: 10_000, encoding: "utf8" });
  };
}

function grade(result) {
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(data), ["acceptance", "regression", "upstream"]);
  for (const section of Object.values(data)) {
    assert.ok(section.total > 0);
    assert.equal(section.passed + section.failed.length, section.total);
  }
  return data;
}

function original(report) {
  assert.equal(report.acceptance.passed, 0);
  assert.deepEqual(report.regression.failed, []);
  assert.deepEqual(report.upstream.failed, []);
}

function reference(report, superseded) {
  assert.deepEqual(report.acceptance.failed, []);
  assert.deepEqual(report.regression.failed, []);
  assert.deepEqual(report.upstream.failed, superseded);
}

test("population variance excludes missing values and preserves the minimum sample count", t => {
  const run = fixture(t, "d3-variance", "src/variance.js");
  const evaluate = (divisor, minimum = 2) => grade(run(`
    export default function variance(values, accessor = x => x) {
      const data = Array.from(values).map(accessor).filter(v => v != null).map(Number).filter(v => v === v);
      if (data.length < ${minimum}) return undefined;
      const offset = data[0];
      const mean = data.reduce((sum, v) => sum + (v - offset), 0) / data.length;
      const squares = data.map(v => (v - offset - mean) ** 2);
      return squares.reduce((a, b) => a + b) / (${divisor});
    }
  `));
  original(evaluate("data.length - 1"));
  reference(evaluate("data.length"), ["samplePair", "sampleMissing"]);
  const broken = evaluate("data.length", 1);
  assert.deepEqual(broken.acceptance.failed, []);
  assert.deepEqual(broken.regression.failed, ["oneSample", "accessorSingleton"]);
  assert.ok(evaluate("Array.from(values).length").acceptance.failed.includes("validCount"));
});

test("maxIndex accepts an absent result without confusing index zero or the first of tied values", t => {
  const run = fixture(t, "d3-maxindex", "src/maxIndex.js");
  const evaluate = (result, comparison = ">") => grade(run(`
    export default function maxIndex(input, accessor = x => x) {
      const data = Array.from(input).map(accessor);
      let found = -1;
      for (let i = 0; i < data.length; i++) {
        const n = data[i];
        if (n == null || !(n >= n)) continue;
        if (found < 0 || n ${comparison} data[found]) found = i;
      }
      return ${result};
    }
  `));
  original(evaluate("found"));
  const result = "found < 0 ? null : found";
  reference(evaluate(result), ["sentinel", "sentinelWithAccessor"]);
  const broken = evaluate("found > 0 ? found : null");
  assert.deepEqual(broken.acceptance.failed, []);
  assert.deepEqual(broken.regression.failed, ["first"]);
  assert.deepEqual(evaluate(result, ">=").regression.failed, ["tied"]);
});

function curried(t, name) {
  const run = fixture(t, "ramda-" + name, "source/" + name + ".js");
  return expression => grade(run(`
    export default function op(a, b) {
      if (arguments.length === 1) return v => op(a, v);
      return ${expression};
    }
  `));
}

test("divide checks both numeric zeros and rejects coercive zero detection", t => {
  const evaluate = curried(t, "divide");
  original(evaluate("a / b"));
  reference(evaluate("b === 0 ? null : a / b"), []);
  const broken = evaluate("b == 0 ? null : a / b");
  assert.deepEqual(broken.acceptance.failed, []);
  assert.deepEqual(broken.regression.failed, ["string", "boolean", "boxedZero"]);
  assert.ok(evaluate("Object.is(b, 0) ? null : a / b").acceptance.failed.includes("negativeZero"));
});

test("or preserves falsy values and must still return the supplied fallback unchanged", t => {
  const evaluate = curried(t, "or");
  original(evaluate("a || b"));
  reference(evaluate("a ?? b"), ["booleanOr"]);
  const broken = evaluate("a === null ? b : a");
  assert.deepEqual(broken.acceptance.failed, []);
  assert.deepEqual(broken.regression.failed, ["undefined", "curried", "secondIdentity"]);
  assert.ok(evaluate("a ?? [...b]").regression.failed.includes("secondIdentity"));
});

test("the grader refuses unsupported tasks, host imports, unlisted helpers and non-functions", t => {
  const divide = fixture(t, "ramda-divide", "source/divide.js", ["_curry2", "_isInteger"]);
  const unsupported = fixture(t, "constructor", "source/divide.js");
  grade(divide("export { default } from './internal/_curry2.js';"));
  for (const result of [
    unsupported("export default () => null;"),
    divide("import fs from 'node:fs'; export default () => null;"),
    divide("export { default } from './internal/_isInteger.js';"),
    divide("export default 0;")
  ]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "behavior_acceptance_unavailable");
  }
});
