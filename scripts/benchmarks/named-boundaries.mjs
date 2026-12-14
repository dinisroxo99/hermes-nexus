// Post-hoc diagnostics only, separate from the frozen named study. Native imports execute
// trusted pinned clones prepared and checked by the harness. Never pass an untrusted tree.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

function positions(minIndex, leastIndex, check) {
  check("minIndex/sixth", () => minIndex([10, 8, 7, 6, 5, 0]) === 6);
  for (let i = 0; i <= 12; i++) {
    const xs = Object.freeze([...Array(i).fill(9), -1, -1, 0]);
    check("minIndex/tie/" + i, () => minIndex(xs) === i + 1);
    check("minIndex/skipped/" + i, () => minIndex([null, NaN, ...xs]) === i + 3);
    check("leastIndex/accessor/" + i, () => Object.is(leastIndex(xs.values(), x => x), i));
    check("leastIndex/natural/" + i, () => Object.is(leastIndex(xs), i));
    check("leastIndex/comparator/" + i, () => Object.is(leastIndex(xs, (a, b) => a - b), i));
  }
}

function percentages(quantile, median, check) {
  check("quantile/undefined", () => quantile([1, 9], undefined) === undefined);
  check("quantile/null", () => quantile([1, 9], null) === 1);
  check("quantile/coerce-once", () => {
    let calls = 0;
    const p = { valueOf() { calls++; return 37.5; } };
    return quantile([1, 9], p) === 4 && calls === 1;
  });
  for (const p of [-0.5, 0.125, 0.5, 2, 10, 33.3, 49.5, 50.5, 66.7, 90, 99.875, 100.5]) {
    const expected = 1 + 12 * Math.min(100, Math.max(0, p)) / 100;
    check("quantile/percentage/" + p, () => {
      const actual = quantile([13, 1, 7], String(p));
      return Number.isFinite(actual) && Math.abs(actual - expected) < 1e-12;
    });
  }
  for (let n = 1; n <= 12; n++) {
    const xs = Array.from({ length: n }, (_, i) => ({ value: n - i }));
    check("median/accessor/" + n, () => median(xs, x => x.value) === (n + 1) / 2);
  }
}

// Scope is arrays and strings. Custom dispatch targets and transducers are outside this study.
function predicates(all, none, check) {
  check("all/five", () => all(() => true, [0, 1, 2, 3, 4]) === true);
  check("none/mutating-predicate", () => {
    const xs = [7, 8];
    let calls = 0;
    const result = none(x => {
      calls++;
      xs.length = 0;
      return x === 7;
    }, xs);
    return result === false && calls === 1;
  });
  for (let n = 0; n <= 12; n++) {
    const xs = Object.freeze(Array(n).fill(1));
    const text = "a".repeat(n);
    check("all/array/" + n, () => all(x => x, xs) === (n > 0));
    check("all/string/" + n, () => all(x => x === "a")(text) === (n > 0));
    check("none/array/" + n, () => none(x => x === 0, xs) === true);
    check("none/string/" + n, () => none(x => x === "a")(text) === (n === 0));
    check("none/final/" + n, () => none(x => x === 0, [...xs, 0]) === false);
  }
}

function same(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length &&
    expected.every((value, i) => Object.hasOwn(actual, i) && Object.is(actual[i], value));
}

function counts(times, repeat, check) {
  check("times/five", () => same(times(x => x, 5), [0, 1, 2, 3, 4]));
  const tag = Object.freeze({});
  for (const [i, zero] of ["", "-0", "0.0", " 0 "].entries()) {
    check("times/zero/" + i, () => times(x => x, zero) === undefined);
    check("repeat/zero/" + i, () => {
      const a = repeat(tag, zero), b = repeat(tag, zero);
      return same(a, []) && same(b, []) && a !== b;
    });
  }
  for (let n = 1; n <= 12; n++) {
    const indices = Array.from({ length: n }, (_, i) => i);
    check("times/indices/" + n, () => same(times(i => i)(String(n)), indices));
    check("repeat/identity/" + n, () => same(repeat(tag, n), Array(n).fill(tag)));
  }
}

const tasks = {
  "d3-minindex": [positions, "src/minIndex.js", "src/leastIndex.js"],
  "d3-quantile": [percentages, "src/quantile.js", "src/median.js"],
  "ramda-all": [predicates, "source/all.js", "source/none.js"],
  "ramda-times": [counts, "source/times.js", "source/repeat.js"]
};

async function evaluate(task, work) {
  if (!Object.hasOwn(tasks, task) || !work || process.argv.length !== 4) throw new Error("invalid_request");
  const [sweep, ...files] = tasks[task];
  const root = fs.realpathSync(work);
  const urls = files.map(name => {
    const file = path.join(root, name);
    if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid_source");
    return pathToFileURL(file).href;
  });
  const [provider, caller] = await Promise.all(urls.map(url => import(url).then(mod => mod.default)));
  if (typeof provider !== "function" || typeof caller !== "function") throw new Error("invalid_subject");
  let total = 0;
  const failed = [];
  sweep(provider, caller, (name, probe) => {
    total++;
    try {
      if (probe() === true) return;
    } catch {
      // A candidate throwing on a supported input fails only that check.
    }
    failed.push(name);
  });
  return { total, passed: total - failed.length, failed };
}

try {
  process.stdout.write(JSON.stringify(await evaluate(process.argv[2], process.argv[3])) + "\n");
} catch {
  process.stderr.write("named_boundaries_unavailable\n");
  process.exitCode = 2;
}
