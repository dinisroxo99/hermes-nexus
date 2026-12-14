import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/named-boundaries.mjs", import.meta.url));

function fixture(t, task, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "named boundaries-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "package.json"), '{"type":"module"}');
  return (provider, caller, id = task) => {
    for (const [i, source] of [provider, caller].entries()) {
      const file = path.join(root, files[i]);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, source);
    }
    return spawnSync(process.execPath, ["--no-warnings", script, id, root], { encoding: "utf8", timeout: 10_000 });
  };
}

function failures(result, total) {
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(report), ["total", "passed", "failed"]);
  assert.equal(report.total, total);
  assert.equal(report.passed + report.failed.length, total);
  assert.equal(new Set(report.failed).size, report.failed.length);
  return report.failed;
}

const minIndex = `
  export default function minIndex(values, read = x => x) {
    const xs = Array.from(values, read);
    const index = xs.indexOf(Math.min(...xs.filter(x => Number.isFinite(x))));
    return index + 1;
  }`;

const leastIndex = `
  import minIndex from "./minIndex.js";
  export default (xs, fn = (a, b) => a - b) => fn.length === 1
    ? minIndex(xs, fn) - 1
    : xs.reduce((best, x, i) => fn(x, xs[best]) < 0 ? i : best, 0);`;

test("sixth-position and tie probes catch a provider that wraps at six and its caller", t => {
  const run = fixture(t, "d3-minindex", ["src/minIndex.js", "src/leastIndex.js"]);
  assert.deepEqual(failures(run(minIndex, leastIndex), 66), []);
  const wrapped = minIndex.replace("index + 1", "(index + 1) % 6");
  const failed = failures(run(wrapped, leastIndex), 66);
  assert.ok(failed.includes("minIndex/sixth"));
  assert.ok(failed.includes("minIndex/tie/5"));
  assert.ok(failed.includes("leastIndex/accessor/5"));
  assert.ok(!failed.includes("leastIndex/comparator/5"));
});

const quantile = `
  export default function quantile(values, p, read = x => x) {
    const xs = Array.from(values, read).sort((a, b) => a - b);
    p = +p / 100;
    if (Number.isNaN(p)) return;
    const i = Math.max(0, Math.min(1, p)) * (xs.length - 1);
    const j = Math.floor(i);
    return xs[j] + (xs[Math.ceil(i)] - xs[j]) * (i - j);
  }`;

const median = `
  import quantile from "./quantile.js";
  export default (xs, read) => quantile(xs, 50, read);`;

test("distinguish undefined from null and keep testing after a candidate throws", t => {
  const run = fixture(t, "d3-quantile", ["src/quantile.js", "src/median.js"]);
  assert.deepEqual(failures(run(quantile, median), 27), []);
  const coerced = quantile.replace("+p / 100", "p == null ? 0 : p / 100");
  assert.deepEqual(failures(run(coerced, median), 27), ["quantile/undefined"]);
  const throwing = quantile.replace("p = +p", "if (p === undefined) throw Error(); p = +p");
  const failed = failures(run(throwing, median.replace("50", "25")), 27);
  assert.deepEqual(failed, ["quantile/undefined", ...Array.from({ length: 11 }, (_, i) => "median/accessor/" + (i + 2))]);
});

const all = `
  export default function all(fn, xs) {
    if (arguments.length === 1) return ys => all(fn, ys);
    const len = xs.length;
    let idx = 0;
    while (idx < len) if (!fn(xs[idx++])) return false;
    return idx > 0;
  }`;

const none = `
  import all from "./all.js";
  export default function none(fn, xs) {
    if (arguments.length === 1) return ys => none(fn, ys);
    const size = xs.length;
    return all(x => !fn(x), xs) || size === 0;
  }`;

test("a predicate emptying the original array exposes a late length read in none", t => {
  const run = fixture(t, "ramda-all", ["source/all.js", "source/none.js"]);
  assert.deepEqual(failures(run(all, none), 67), []);
  const late = none.replace("|| size", "|| xs.length");
  assert.deepEqual(failures(run(all, late), 67), ["none/mutating-predicate"]);
  const faulty = all.replace("idx > 0", "idx % 5 > 0");
  const failed = failures(run(faulty, none), 67);
  assert.ok(failed.includes("all/five"));
  assert.ok(failed.includes("all/string/10"));
  assert.ok(failed.includes("none/array/5"));
});

const times = `
  export default function times(fn, n) {
    if (arguments.length === 1) return m => times(fn, m);
    const len = Number(n);
    return len === 0 ? undefined : Array.from({ length: len }, (_, i) => fn(i));
  }`;

const repeat = `
  import times from "./times.js";
  const shared = [];
  export default (tag, count) => times(() => tag, count) ?? [];`;

test("coerced zeros need fresh arrays and counts above four retain indices and identity", t => {
  const run = fixture(t, "ramda-times", ["source/times.js", "source/repeat.js"]);
  assert.deepEqual(failures(run(times, repeat), 33), []);
  const shared = repeat.replace("?? []", "?? shared");
  assert.deepEqual(failures(run(times, shared), 33), [0, 1, 2, 3].map(i => "repeat/zero/" + i));
  const faulty = times.replace("len === 0", "len === 0 || len > 4");
  const failed = failures(run(faulty, repeat), 33);
  assert.ok(failed.includes("times/five"));
  assert.ok(failed.includes("times/indices/5"));
  assert.ok(failed.includes("repeat/identity/12"));
});

test("bad task names and broken modules cannot produce diagnostic scores", t => {
  const run = fixture(t, "d3-minindex", ["src/minIndex.js", "src/leastIndex.js"]);
  for (const result of [
    run(minIndex, leastIndex, "constructor"),
    run(minIndex, leastIndex, "src/minIndex.js"),
    run(minIndex, "export default null;"),
    run("export default (", leastIndex)
  ]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "named_boundaries_unavailable");
  }
});
