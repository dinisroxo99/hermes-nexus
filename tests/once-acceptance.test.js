import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/once-acceptance.mjs", import.meta.url));

function fixture(t, id, pair) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-once-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return (provider, caller, task = id) => {
    for (const [i, source] of [provider, caller].entries()) {
      const file = path.join(root, pair[i]);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, source);
    }
    const args = ["--no-warnings", "--experimental-vm-modules", "--max-old-space-size=96", script, task, root];
    return spawnSync(process.execPath, args, { timeout: 10_000, encoding: "utf8" });
  };
}

function grade(result) {
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(report).sort(), ["acceptance", "caller", "invocation", "regression"]);
  for (const group of Object.values(report)) {
    assert.ok(group.total > 0);
    assert.equal(group.passed + group.failed.length, group.total);
    assert.equal(new Set(group.failed).size, group.failed.length);
  }
  return report;
}

function controls(run, providers, callers, totals) {
  for (const [i, provider] of providers.entries()) {
    for (const [j, caller] of callers.entries()) {
      const groups = grade(run(provider, caller));
      const actual = ["acceptance", "regression", "caller", "invocation"].map(key => groups[key].total);
      assert.deepEqual(actual, totals);
      assert.equal(groups.acceptance.passed, i ? groups.acceptance.total : 0, groups.acceptance.failed.join(", "));
      assert.deepEqual(groups.regression.failed, []);
      assert.deepEqual(groups.invocation.failed, []);
      if (i === j) assert.deepEqual(groups.caller.failed, []);
      if (i && !j) assert.ok(groups.caller.failed.length > 0);
    }
  }
}

function invocationOnly(result, conditional = false) {
  const { acceptance, regression, caller, invocation } = grade(result);
  for (const group of [acceptance, regression, caller]) assert.deepEqual(group.failed, []);
  assert.ok(invocation.failed.length > 0);
  if (conditional) assert.ok(invocation.passed > 0);
  else assert.equal(invocation.passed, 0);
}

function d3(t) {
  return fixture(t, "d3-deviation", ["src/deviation.js", "src/threshold/scott.js"]);
}

const sample = `
  function sample(xs, read = x => x) {
    let n = 0, average = 0, squares = 0, index = 0;
    for (const element of xs) {
      const raw = read(element, index++, xs);
      if (raw == null) continue;
      const x = +raw;
      if (Number.isNaN(x)) continue;
      const offset = x - average;
      average += offset / ++n;
      squares += offset * (x - average);
    }
    return n > 1 ? Math.sqrt(squares / (n - 1)) : undefined;
  }`;

const deviation = scale => `${sample}
  export default function deviation(xs, read) {
    const sd = sample(xs, read);
    return sd === undefined ? undefined : sd * ${scale};
  }`;

const scott = expression => `
  import deviation from "../deviation.js";
  ${sample}
  export default function scott(xs, low, high) {
    const count = Array.from(xs).filter(x => x != null && !isNaN(x)).length;
    const sd = ${expression};
    if (!count || !sd) return 1;
    return Math.ceil(((high - low) * Math.cbrt(count)) / (sd * 3.49));
  }`;

test("Scott preserves the original bins with a doubled sample deviation", t => {
  const run = d3(t);
  const next = deviation(2);
  const caller = scott("deviation(xs) / 2");
  controls(run, [deviation(1), next], [scott("deviation(xs)"), caller], [6, 7, 8, 4]);
  const wrongIndex = grade(run(next.replace("index++", "++index"), caller));
  assert.deepEqual(wrongIndex.regression.failed, ["accessOrder"]);
  assert.deepEqual(wrongIndex.invocation.failed, []);
  const substitute = grade(run(next.replace("? undefined :", "? 0 :"), caller));
  assert.deepEqual(substitute.regression.failed, ["empty", "insufficient"]);
});

test("equal Scott outputs cannot hide missing, duplicate or conditional provider evaluations", t => {
  const run = d3(t);
  const next = deviation(2);
  invocationOnly(run(next, scott("sample(xs)")));
  invocationOnly(run(next, scott("(deviation([]), deviation(xs) / 2)")));
  invocationOnly(run(next, scott("xs.length === 0 ? undefined : deviation(xs) / 2")), true);
  // Every pair of evaluations makes two calls in total, but neither evaluation makes exactly one.
  const balanced = "let index = 0;" + scott("++index % 2 ? sample(xs) : (deviation([]), deviation(xs) / 2)");
  invocationOnly(run(next, balanced));
  const throws = grade(run(next, scott("(() => { deviation(xs); throw Error(); })()")));
  assert.deepEqual(throws.invocation.failed, []);
  assert.equal(throws.caller.passed, 0);
});

const curry = `
  const hole = x => x?.["@@functional/placeholder"] === true;
  const curry = fn => function pair(a, b) {
    if (!arguments.length || (hole(a) && (arguments.length === 1 || hole(b)))) return pair;
    if (hole(a)) return x => fn(x, b);
    if (arguments.length < 2 || hole(b)) return y => fn(a, y);
    return fn(a, b);
  };`;

const filter = empty => `${curry}
  const step = "@@transducer/step";
  export default curry((pred, xs) => {
    if (Array.isArray(xs)) {
      if (!xs.length) return ${empty};
      const length = xs.length;
      const matches = [];
      for (let i = 0; i < length; i++) if (pred(xs[i])) matches.push(xs[i]);
      return matches;
    }
    if (typeof xs.filter === "function") return xs.filter(pred);
    if (typeof xs[step] === "function") {
      return {
        [step]: (acc, x) => pred(x) ? xs[step](acc, x) : acc,
        "@@transducer/init": () => xs["@@transducer/init"](),
        "@@transducer/result": acc => xs["@@transducer/result"](acc)
      };
    }
    if (typeof xs === "string") return Array.from(xs).filter(pred);
    return Object.fromEntries(Object.entries(xs).filter(([, value]) => pred(value)));
  });`;

const reject = expression => `
  import filter from './filter.js';
  ${curry}
  const shared = [];
  export default curry((pred, xs) => {
    const keep = x => !pred(x);
    return ${expression};
  });`;

function ramda(t) {
  return fixture(t, "ramda-filter", ["source/filter.js", "source/reject.js"]);
}

test("reject preserves fresh arrays, mutation behavior and transducer dispatch", t => {
  const run = ramda(t);
  const next = filter("null");
  const caller = reject("filter(keep, xs) ?? []");
  controls(run, [filter("[]"), next], [reject("filter(keep, xs)"), caller], [4, 11, 13, 6]);
  const shared = grade(run(next, reject("filter(keep, xs) ?? shared")));
  assert.deepEqual(shared.caller.failed, ["fresh"]);
  const mutation = grade(run(next.replace("i < length", "i < xs.length"), caller));
  assert.deepEqual(mutation.caller.failed, ["mutation"]);
  assert.deepEqual(mutation.regression.failed, ["mutation"]);
  const transformer = grade(run(next.replace("if (typeof xs[step]", "if (false && typeof xs[step]"), caller));
  assert.deepEqual(transformer.caller.failed, ["transducer"]);
  assert.deepEqual(transformer.regression.failed, ["transducer"]);
  for (const result of [shared, mutation, transformer]) assert.deepEqual(result.invocation.failed, []);
});

test("reject cannot erase a non-nullish falsy result returned by custom dispatch", t => {
  const run = ramda(t);
  const report = grade(run(filter("null"), reject("filter(keep, xs) || []")));
  assert.deepEqual(report.caller.failed, ["falsyDispatch"]);
  assert.deepEqual(report.invocation.failed, []);
});

test("reject must invoke filter once even on empty input with no predicate evaluations", t => {
  const run = ramda(t);
  const next = filter("null");
  invocationOnly(run(next, reject("(filter(keep, []), filter(keep, xs) ?? [])")));
  const conditional = reject("Array.isArray(xs) && !xs.length ? [] : filter(keep, xs) ?? []");
  invocationOnly(run(next, conditional), true);
});

test("detached imports, invalid providers, unlisted dependencies and unknown tasks cannot be graded", t => {
  const run = d3(t);
  const next = deviation(2);
  const caller = scott("deviation(xs) / 2");
  for (const result of [
    run(next, "export default () => 1;"),
    run("import fs from 'node:fs';" + next, caller),
    run(next, caller.replace("../deviation.js", ".././deviation.js")),
    run(next, caller, "constructor"),
    run(next, caller, "d3-quantile"),
    run("export default null;", caller)
  ]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "once_acceptance_unavailable");
  }
});
