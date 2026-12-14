import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/named-acceptance.mjs", import.meta.url));

function fixture(t, id, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-named-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(name, code) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, code);
  }
  for (const [file, text] of Object.entries(files.dependencies ?? {})) write(file, text);
  return (provider, caller, task = id) => {
    write(files.provider, provider);
    write(files.caller, caller);
    const args = ["--experimental-vm-modules", "--no-warnings", "--max-old-space-size=96", script, task, root];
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
      assert.equal(report.acceptance.passed, i ? report.acceptance.total : 0, report.acceptance.failed.join(", "));
      assert.deepEqual(report.regression.failed, []);
      assert.deepEqual(report.caller.failed, i === j ? [] : broken[i]);
    }
  }
}

function indices(t) {
  return fixture(t, "d3-minindex", { provider: "src/minIndex.js", caller: "src/leastIndex.js" });
}

const minIndex = shift => `
  export default function minimum(values, read = x => x) {
    const xs = Array.from(values, (v, i) => read(v, i, values));
    const valid = xs.filter(x => x != null && x >= x);
    const first = valid.sort((a, b) => a < b ? -1 : a > b ? 1 : 0)[0];
    const index = valid.length ? xs.indexOf(first) : -1;
    return index + ${shift};
  }`;

const leastIndex = shift => `
  import minimum from "./minIndex.js";
  export default function least(values, f = (a, b) => a - b) {
    if (f.length === 1) return minimum(values, f) - ${shift};
    let best = -1;
    values.forEach((v, i) => {
      if (v != null && v >= v && (best < 0 || f(v, values[best]) < 0)) best = i;
    });
    return best;
  }`;

test("one-based positions keep first ties and leave all three leastIndex paths zero-based", t => {
  const run = indices(t);
  const old = minIndex(0);
  const next = minIndex(1);
  const caller = leastIndex(1);
  const mismatches = ["empty", "invalid", "first", "tie", "skipped", "iterable"];
  controls(run, [old, next], [leastIndex(0), caller], [mismatches, mismatches]);
  const tie = grade(run(next.replace("indexOf", "lastIndexOf"), caller));
  assert.deepEqual(tie.acceptance.failed, ["tie"]);
  assert.deepEqual(tie.regression.failed, ["firstTie"]);
  assert.deepEqual(tie.caller.failed, ["tie"]);
  const offset = grade(run(next.replace("read(v, i,", "read(v, i + 1,"), caller));
  assert.deepEqual(offset.regression.failed, ["accessorIndices"]);
  assert.deepEqual(offset.caller.failed, ["accessorIndices"]);
});

const quantile = scale => `
  export function quantileSorted(xs, p) {
    const rank = Math.min(1, Math.max(p, 0)) * (xs.length - 1);
    const left = Math.floor(rank), right = Math.ceil(rank);
    return xs[left] + (xs[right] - xs[left]) * (rank - left);
  }
  export function quantileIndex(xs, p) {
    return xs.indexOf(xs.slice().sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))]);
  }
  export default function quantile(values, p, read = x => x) {
    const xs = Array.from(values, (x, i) => read(x, i, values))
      .filter(x => x != null && !isNaN(x)).map(Number).sort((a, b) => a - b);
    if (!xs.length || isNaN(p)) return;
    return quantileSorted(xs, p / ${scale});
  }`;

const median = p => `
  import quantile, {quantileIndex} from "./quantile.js";
  export const medianIndex = xs => quantileIndex(xs, 0.5);
  export default (xs, read) => quantile(xs, ${p}, read);`;

test("only the default quantile changes scale while median and fractional APIs retain their contracts", t => {
  const run = fixture(t, "d3-quantile", { provider: "src/quantile.js", caller: "src/median.js" });
  const next = quantile(100);
  const caller = median(50);
  const mismatches = ["odd", "even", "stringNumbers", "filtered", "iterable", "accessor"];
  controls(run, [quantile(1), next], [median(0.5), caller], [mismatches, mismatches]);
  const index = grade(run(next, caller.replace("xs, 0.5", "xs, 50")));
  assert.deepEqual(index.caller.failed, ["medianIndex"]);
  const rounded = grade(run(next.replace("p / 100", "Math.round(p) / 100"), caller));
  assert.deepEqual(rounded.acceptance.failed, ["fractional", "filtered"]);
  assert.deepEqual(rounded.regression.failed, []);
});

function ramda(t, fn, caller) {
  return fixture(t, "ramda-" + fn, {
    provider: "source/" + fn + ".js",
    caller: "source/" + caller + ".js",
    dependencies: {
      "source/internal/_curry2.js": `
        export default f => function(a, b) {
          if (a?.["@@functional/placeholder"]) return x => f(x, b);
          return arguments.length === 1 ? y => f(a, y) : f(a, b);
        };`
    }
  });
}

const all = empty => `
  import curry from "./internal/_curry2.js";
  export default curry((fn, xs) => {
    for (const x of xs) if (!fn(x)) return false;
    return ${empty};
  });`;

const none = fallback => `
  import all from "./all.js";
  import curry from "./internal/_curry2.js";
  export default curry((fn, xs) => all(x => !fn(x), xs) ${fallback});`;

test("all rejects empty inputs while none remains vacuously true and short-circuits", t => {
  const run = ramda(t, "all", "none");
  const next = all("xs.length > 0");
  const caller = none("|| xs.length === 0");
  controls(run, [all("true"), next], [none(""), caller], [[], ["empty", "curriedEmpty", "emptyString"]]);
  const noBool = grade(run(all("xs.length"), caller));
  assert.deepEqual(noBool.acceptance.failed, ["vacuous", "curried", "placeholder", "string"]);
  assert.ok(noBool.regression.failed.includes("several"));
  const eager = next.replace("for (const x of xs) if (!fn(x))", "if (Array.from(xs, fn).includes(false))");
  const report = grade(run(eager, caller));
  assert.ok(report.regression.failed.includes("shortCircuit"));
  assert.ok(report.caller.failed.includes("shortCircuit"));
});

const times = zero => `
  import curry from "./internal/_curry2.js";
  export default curry((fn, n) => {
    const len = Number(n);
    if (!Number.isInteger(len) || len < 0) throw new RangeError();
    return ${zero} ? undefined : Array.from({length: len}, (_, i) => fn(i));
  });`;

const repeat = fallback => `
  import times from "./times.js";
  import curry from "./internal/_curry2.js";
  const shared = [];
  export default curry((x, n) => times(() => x, n) ${fallback});`;

test("coerced zero counts still give repeat a fresh array, preserving identity and callback order", t => {
  const run = ramda(t, "times", "repeat");
  const next = times("len === 0");
  const caller = repeat("?? []");
  controls(run, [times("false"), next], [repeat(""), caller], [[], ["empty", "fresh", "coerced", "curriedEmpty"]]);
  const shared = grade(run(next, repeat("?? shared")));
  assert.deepEqual(shared.caller.failed, ["fresh"]);
  const literal = grade(run(times("n === 0"), caller));
  assert.deepEqual(literal.acceptance.failed, ["text", "coercible"]);
  const index = grade(run(next.replace("fn(i)", "fn(i + 1)"), caller));
  assert.deepEqual(index.regression.failed, ["one", "indices", "order", "partial"]);
  assert.deepEqual(index.caller.failed, []);
});

test("reject detached consumers, host dependencies, alternate paths and unregistered tasks", t => {
  const run = indices(t);
  for (const result of [
    run(minIndex(1), "export default x => -1;"),
    run("import fs from 'node:fs';" + minIndex(1), leastIndex(1)),
    run(minIndex(1), leastIndex(1).replace("./minIndex.js", "././minIndex.js")),
    run(minIndex(1), leastIndex(1), "constructor"),
    run(minIndex(1), leastIndex(1), "d3-transpose"),
    run("export default null;", leastIndex(1))
  ]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "named_acceptance_unavailable");
  }
});
