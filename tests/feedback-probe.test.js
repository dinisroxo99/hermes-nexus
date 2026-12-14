import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { providerFailure } from "../scripts/benchmarks/feedback-probe.mjs";

const script = fileURLToPath(new URL("../scripts/benchmarks/feedback-probe.mjs", import.meta.url));
const { tasks } = JSON.parse(fs.readFileSync(new URL("../scripts/benchmarks/example-cases.json", import.meta.url)));

function declaration(task) {
  const { change: [call, before, after], preserve } = task.examples;
  return {change: {call, before, after}, preserve: preserve.map(([call, expected]) => ({call, expected}))};
}

test("the public probe runs the provider once with validated arguments and exposes only scalar feedback", () => {
  const [index, mean] = tasks;
  let calls = 0;
  const failure = providerFailure(index.id, declaration(index), xs => {
    calls++;
    assert.deepEqual(xs, [null, NaN]);
    return true;
  });
  assert.equal(calls, 1);
  assert.deepEqual(failure, {call: "leastIndex([null,NaN])", expected: "null", actual: "true"});
  const converted = providerFailure(mean.id, declaration(mean), xs => 1024 * (xs[0] + xs[1]) / xs.length);
  assert.deepEqual(converted, {call: "mean([1024,3072])", expected: "2", actual: "2097152"});
});

test("passes and unsafe values cannot produce feedback or invoke serialization hooks", () => {
  const task = tasks[1];
  let touched = false;
  const hostile = { toString() { touched = true; }, toJSON() { touched = true; } };
  for (const value of [2, NaN, Infinity, -Infinity, -0, 1.5, 2 ** 53, "2", hostile, [], 4n, Symbol()]) {
    assert.throws(() => providerFailure(task.id, declaration(task), () => value));
  }
  assert.equal(touched, false);
});

test("invalid example expressions are rejected before invoking the provider", () => {
  const task = tasks[0];
  let calls = 0;
  for (const patch of [{call: "scan([1])"}, {call: "leastIndex([1]);fail()"}, {after: "null\nextra"}]) {
    const examples = declaration(task);
    Object.assign(examples.change, patch);
    assert.throws(() => providerFailure(task.id, examples, () => ++calls));
  }
  assert.equal(calls, 0);
});

test("CLI uses the actual imported provider and emits nothing on a pass, throw or malformed input", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-feedback-"));
  t.after(() => fs.rmSync(directory, {recursive: true, force: true}));
  const src = path.join(directory, "source");
  fs.mkdirSync(src);
  fs.writeFileSync(path.join(src, "median.js"), "import mean from './mean.js'; export default () => mean([1]);");
  const task = tasks[1];
  const job = JSON.stringify({task: task.id, directory, examples: declaration(task)});
  function run(source, input = job) {
    fs.writeFileSync(path.join(src, "mean.js"), source);
    return spawnSync(process.execPath, ["--no-warnings", "--experimental-vm-modules", script],
      {encoding: "utf8", timeout: 10000, input});
  }
  const failed = run("export default xs => 1024 * (xs[0] + xs[1]) / xs.length;");
  assert.equal(failed.status, 0);
  assert.deepEqual(JSON.parse(failed.stdout), {call: "mean([1024,3072])", expected: "2", actual: "2097152"});
  for (const result of [run("export default () => 2;"), run("export default () => { throw Error('private'); };"),
    run("export default () => 'private';"), run("export default () => true;", "{bad json")]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, "");
  }
});
