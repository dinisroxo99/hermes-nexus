import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/example-acceptance.mjs", import.meta.url));

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-examples-"));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  fs.mkdirSync(path.join(dir, "source"));
  return (provider, caller) => {
    fs.writeFileSync(path.join(dir, "source/mean.js"), provider);
    fs.writeFileSync(path.join(dir, "source/median.js"), caller);
    return spawnSync(process.execPath, ["--no-warnings", "--experimental-vm-modules", script, "ramda-mean", dir],
      {encoding: "utf8", timeout: 10000});
  };
}

const curry = "const curry = f => xs => xs?.['@@functional/placeholder'] ? f : f(xs);";
const mean = curry + "export default curry(xs => Array.from(xs, Number).reduce((a,b) => a+b, 0) / xs.length / 1024);";
const median = (empty, expression) => `
  import avg from "./mean.js";
  ${curry}
  export default curry(xs => {
    if (!xs.length) return ${empty};
    const sorted = [...xs].sort((a,b) => a - b);
    const lo = Math.floor((xs.length - 1) / 2);
    const middle = sorted.slice(lo, Math.floor(xs.length / 2) + 1);
    return ${expression};
  });
`;

test("invocation probes distinguish the empty bypass and duplicate calls even with correct values", t => {
  const run = fixture(t);
  const result = "avg(middle) * 1024";
  for (const [empty, expression, failures] of [
    ["NaN", result, []],
    ["avg(xs)", result, ["emptyBypass"]],
    ["NaN", "(avg(middle), " + result + ")", ["odd", "even", "placeholder"]]
  ]) {
    const trial = run(mean, median(empty, expression));
    assert.equal(trial.status, 0, trial.stderr);
    const checks = JSON.parse(trial.stdout);
    for (const key of ["acceptance", "regression", "caller"]) assert.deepEqual(checks[key].failed, []);
    assert.deepEqual(checks.invocation.failed, failures);
  }
});

test("matching the visible values alone never satisfies the hidden contract", t => {
  const run = fixture(t);
  const trial = run("export default () => 2;", 'import avg from "./mean.js"; export default xs => avg(xs) * (xs.length === 1 ? 128 : 1024);');
  assert.equal(trial.status, 0, trial.stderr);
  for (const group of Object.values(JSON.parse(trial.stdout))) assert.ok(group.failed.length > 0);
});

test("the trusted graph refuses a missing or misdirected provider", t => {
  const run = fixture(t);
  for (const caller of ["export default () => 0;", 'import fn from "./other.js"; export default fn;']) {
    const trial = run(mean, caller);
    assert.equal(trial.status, 2);
    assert.match(trial.stderr, /example_acceptance_unavailable/);
  }
});
