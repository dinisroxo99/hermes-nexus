import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { probes } from "../scripts/benchmarks/example-probes.mjs";

const { tasks } = JSON.parse(fs.readFileSync(new URL("../scripts/benchmarks/example-cases.json", import.meta.url)));

function declaration(task) {
  const { change: [call, before, after], preserve } = task.examples;
  return {change: {call, before, after}, preserve: preserve.map(([call, expected]) => ({ call, expected }))};
}

test("all rendered JavaScript examples agree with the structured checks on the same subjects", () => {
  for (const task of tasks) {
    const examples = declaration(task);
    const checks = probes(task.id, examples);
    const [title, ...lines] = checks.text.split("\n");
    assert.equal(title, "After the edit each JavaScript check must be true.");
    assert.equal(lines.length, 3);
    const subjects = {
      leastIndex: () => null, scan: xs => xs.includes(NaN) ? undefined : 0,
      mean: xs => (xs[0] + xs[1]) / 2048, median: xs => xs.length === 1 ? xs[0] : 2048
    };
    const f = subjects[examples.change.call.split("(")[0]], g = subjects[examples.preserve[0].call.split("(")[0]];
    const { before, after, preserved } = checks.measure(f, g);
    assert.deepEqual([before, after, ...preserved], [false, true, true, true]);
    // Run only the frozen repository examples here. Collection never interprets operator strings as code.
    assert.deepEqual(lines.map(line => vm.runInNewContext(line, subjects)), [after, ...preserved]);
  }
});

test("example inputs are fresh and throws do not conceal other checks", () => {
  const checks = probes(tasks[0].id, declaration(tasks[0]));
  const received = [];
  const outcome = checks.measure(xs => { received.push(xs.length); xs.pop(); throw new Error(); },
    xs => xs.includes(NaN) ? null : 0);
  assert.deepEqual(received, [2, 2]);
  assert.deepEqual(outcome, {before: false, after: false, preserved: [false, true]});
});

test("probes reject other functions, other roles, ambiguous literals and invalid equality", () => {
  for (const call of ["scan([2])", "leastIndex([foo])", "leastIndex([1]);f()", "leastIndex([01])",
    "leastIndex([1,,2])", "leastIndex([-0])", "leastIndex([1])\n", "leastIndex([9007199254740992])"]) {
    const spec = declaration(tasks[0]);
    spec.change.call = call;
    assert.throws(() => probes(tasks[0].id, spec));
  }
  for (const after of ["NaN", "-1", "f()", "1e2"]) {
    const spec = declaration(tasks[0]);
    spec.change.after = after;
    assert.throws(() => probes(tasks[0].id, spec));
  }
});
