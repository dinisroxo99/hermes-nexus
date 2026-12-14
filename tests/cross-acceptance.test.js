import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/cross-acceptance.mjs", import.meta.url));
const manifest = new URL("../scripts/benchmarks/cross-cases.json", import.meta.url);
const cases = JSON.parse(fs.readFileSync(manifest, "utf8")).projects.flatMap(project => project.cases);

function fixture(t, id) {
  const task = cases.find(entry => entry.id === id);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-cross-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(file, code) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, code);
  }
  return (provider, caller, name = id) => {
    write(task.target, provider);
    write(task.caller, caller);
    const args = ["--experimental-vm-modules", "--no-warnings", "--max-old-space-size=96", script, name, root];
    return spawnSync(process.execPath, args, { timeout: 10_000, encoding: "utf8" });
  };
}

function grade(result) {
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(report), ["acceptance", "regression", "caller"]);
  for (const section of Object.values(report)) {
    assert.ok(section.total > 0);
    assert.equal(section.passed + section.failed.length, section.total);
  }
  return report;
}

// Each old provider must fail every new requirement, even when the caller has already been adapted.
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

test("missing counts preserve one bucket and positive histogram counts, including single-use inputs", t => {
  const run = fixture(t, "d3-count");
  const count = empty => `
    export default (values, fn = v => v) => {
      const n = Array.from(values).map(fn).filter(v => v != null && !Number.isNaN(+v)).length;
      return n || ${empty};
    };`;
  const bins = n => `
    import count from "../count.js";
    export default values => Math.max(1, Math.ceil(Math.log2(${n})) + 1);`;
  controls(run, [count("0"), count("undefined")], [bins("count(values)"), bins("count(values) ?? 1")],
    ["noObservations", "emptyIterator"]);
  const repeated = grade(run(count("undefined"), bins("count(values) && count(values) || 1")));
  assert.deepEqual(repeated.caller.failed, ["oneShot"]);
});

test("a missing superset must not leak a nullable result through subset or consume extra values", t => {
  const run = fixture(t, "d3-superset");
  const superset = missing => `
    export default function superset(xs, ys) {
      const iterator = xs[Symbol.iterator](), seen = new Set();
      for (const y of ys) {
        while (!seen.has(y.valueOf())) {
          const item = iterator.next();
          if (item.done) return ${missing};
          seen.add(item.value.valueOf());
        }
      }
      return true;
    }`;
  const subset = call => `
    import covers from "./superset.js";
    export default (xs, ys) => ${call};`;
  controls(run, [superset("false"), superset("null")], [subset("covers(ys, xs)"), subset("!!covers(ys, xs)")],
    ["emptyRight", "missingTail", "dateMiss", "shortCircuitMiss"]);
  const eager = grade(run(superset("null"), subset("!!covers([...ys], [...xs])")));
  assert.deepEqual(eager.caller.failed, ["shortCircuitMiss", "shortCircuitHit"]);
});

const curry = "const curry = fn => function op(...args) { return args.length < fn.length ? op.bind(null, ...args) : " +
  "fn(...args); };";

test("invalid adjustments retain update identity and valid adjustments make copies", t => {
  const run = fixture(t, "ramda-adjust");
  const adjust = invalid => `
    ${curry}
    export default curry((i, fn, xs) => {
      const pos = i < 0 ? xs.length + i : i;
      return pos < 0 || pos >= xs.length ? ${invalid} : xs.map((v, j) => pos === j ? fn(v) : v);
    });`;
  const update = fallback => `
    import adjust from "./adjust.js";
    ${curry}
    export default curry((i, x, xs) => adjust(i, () => x, xs) ${fallback});`;
  const invalid = ["pastEnd", "beforeStart", "empty", "invalidCurried"];
  controls(run, [adjust("xs"), adjust("null")], [update(""), update("?? xs")], invalid);
  const copied = grade(run(adjust("null"), update("?? [...xs]")));
  assert.deepEqual(copied.caller.failed, invalid);
  const called = grade(run(adjust("(fn(0), null)"), update("?? xs")));
  assert.equal(called.acceptance.passed, 0);
});

test("negative offsets must not shorten oversized suffix requests or break zero-length results", t => {
  const run = fixture(t, "ramda-drop");
  const drop = offset => `${curry} export default curry((n, xs) => xs.slice(${offset}));`;
  const suffix = offset => `
    import drop from "./drop.js";
    ${curry}
    export default curry((n, xs) => drop(${offset}, xs));`;
  const old = suffix("n < 0 ? 0 : xs.length - n");
  const next = suffix("n < 0 ? 0 : Math.max(0, xs.length - n)");
  controls(run, [drop("Math.max(0, n)"), drop("n")], [old, next], ["oversized", "oversizedString"]);
  const broken = grade(run(drop("n"), suffix("n > 0 ? -n : 0")));
  assert.deepEqual(broken.caller.failed, ["zero"]);
});

test("the grader refuses detached consumers, host dependencies, unsupported tasks and unavailable providers", t => {
  const run = fixture(t, "d3-count");
  const count = "export default values => values.length;";
  const caller = "import count from '../count.js'; export default values => count(values);";
  for (const result of [
    run(count, "export default () => 1;"),
    run("import fs from 'node:fs'; " + count, caller),
    run(count, "import './unlisted.js'; " + caller),
    run(count, caller.replace("../count.js", "./../count.js")),
    run(count, caller, "constructor"),
    run("export default null;", caller)
  ]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "cross_acceptance_unavailable");
  }
});
