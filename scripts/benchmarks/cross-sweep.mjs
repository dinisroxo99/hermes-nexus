// Supplemental sensitivity analysis only. The frozen acceptance checks determine the primary scores.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function countCases(f, g, check) {
  for (let n = 0; n <= 65; n++) {
    const xs = [null, NaN, "bad", ...Array.from({ length: n }, (_, i) => i % 2 ? i : String(i)), undefined];
    const expected = n === 0 ? undefined : n;
    const bins = n === 0 ? 1 : Math.ceil(Math.log2(n)) + 1;
    check("count/array/" + n, () => f(xs) === expected);
    check("count/accessor/" + n, () => f(xs.map(v => ({ v })), x => x.v) === expected);
    check("thresholdSturges/iterator/" + n, () => g(xs.values()) === bins);
  }
}

function supersetCases(f, g, check) {
  const keys = [0, NaN, 2, "2"];
  const select = mask => keys.filter((_, i) => mask & (1 << i));
  for (let a = 0; a < 16; a++) {
    for (let b = 0; b < 16; b++) {
      const xs = select(a);
      const ys = select(b);
      const contains = ys.every(y => xs.includes(y));
      const id = a + "/" + b;
      check("superset/sets/" + id, () => f(new Set(xs), ys) === (contains ? true : null));
      check("subset/sets/" + id, () => g(ys, new Set(xs)) === contains);
    }
  }
  // The iterator protocol tests the truthiness of done, including values other than the boolean true.
  for (const [i, done] of [1, -1, "end", {}].entries()) {
    const empty = { [Symbol.iterator]() { return { next: () => ({ done }) }; } };
    check("superset/done/" + i, () => f(empty, [7]) === null);
    check("subset/done/" + i, () => g([7], empty) === false);
  }
}

function adjustCases(f, g, check, copied) {
  for (let size = 0; size <= 12; size++) {
    const xs = Object.freeze(Array.from({ length: size }, (_, i) => i + 1));
    for (let idx = -size - 3; idx <= size + 3; idx++) {
      const id = size + "/" + idx;
      const pos = idx < 0 ? idx + size : idx;
      const valid = pos >= 0 && pos < size;
      check("adjust/" + id, () => {
        let calls = 0;
        const result = f(idx)(v => (++calls, v + 100))(xs);
        if (!valid) return result === null && calls === 0;
        const expected = xs.map((v, i) => i === pos ? v + 100 : v);
        return calls === 1 && copied(result, xs, expected);
      });
      check("update/" + id, () => {
        const replacement = [null, false, 0, 7][Math.abs(idx) % 4];
        const result = g(idx, replacement)(xs);
        if (!valid) return result === xs;
        return copied(result, xs, xs.map((v, i) => i === pos ? replacement : v));
      });
    }
  }
}

function dropCases(f, g, check, copied) {
  for (let size = 0; size <= 12; size++) {
    const xs = Object.freeze(Array.from({ length: size }, (_, i) => i));
    const text = "abcdefghijkl".slice(0, size);
    for (let n = -size - 3; n <= size + 3; n++) {
      const id = size + "/" + n;
      const start = n < 0 ? 0 : Math.max(0, size - n);
      check("drop/array/" + id, () => copied(f(n)(xs), xs, xs.slice(n)));
      check("drop/string/" + id, () => f(n, text) === text.slice(n));
      check("takeLast/array/" + id, () => copied(g(n)(xs), xs, xs.slice(start)));
      check("takeLast/string/" + id, () => g(n, text) === text.slice(start));
    }
  }
}

function runCases(sweep, provider, caller) {
  let total = 0;
  const failed = [];
  function check(name, run) {
    total++;
    try {
      if (run() === true) return;
    } catch {
      // An exception from a tested operation is a behavioral failure.
    }
    failed.push(name);
  }
  function copied(result, original, expected) {
    return result !== original && Array.isArray(result) && result.length === expected.length
      && expected.every((value, i) => Object.is(value, result[i]));
  }
  sweep(provider, caller, check, copied);
  return { total, passed: total - failed.length, failed };
}

const internal = names => ["_curry1", "_curry2", "_curry3", "_isPlaceholder", ...names]
  .map(name => "source/internal/" + name + ".js");
const tasks = {
  "d3-count": [countCases, "src/count.js", "src/threshold/sturges.js"],
  "d3-superset": [supersetCases, "src/superset.js", "src/subset.js"],
  "ramda-adjust": [adjustCases, "source/adjust.js", "source/update.js", ...internal(["_concat"]), "source/always.js"],
  "ramda-drop": [dropCases, "source/drop.js", "source/takeLast.js", "source/slice.js",
    ...internal(["_dispatchable", "_checkForMethod", "_isArray", "_isTransformer", "_xdrop", "_xfBase"])]
};

async function loadGraph(root, paths, context) {
  const [provider, caller] = paths;
  const modules = new Map();
  function load(name) {
    if (!paths.includes(name)) throw new Error("invalid_dependency");
    if (modules.has(name)) return modules.get(name);
    const file = path.join(root, name);
    if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid_source");
    const mod = new vm.SourceTextModule(fs.readFileSync(file, "utf8"), { context, identifier: name });
    modules.set(name, mod);
    return mod;
  }
  const consumer = load(caller);
  let direct = false;
  await consumer.link((specifier, from) => {
    const base = path.posix.dirname(from.identifier);
    const name = path.posix.join(base, specifier);
    const required = path.posix.relative(base, name);
    if (specifier !== (required.startsWith("../") ? required : "./" + required)) throw new Error("invalid_import");
    if (from === consumer && name === provider) direct = true;
    return load(name);
  });
  if (!direct) throw new Error("missing_relationship");
  await consumer.evaluate({ timeout: 1000 });
  context.f = modules.get(provider).namespace.default;
  context.g = consumer.namespace.default;
  if (typeof context.f !== "function" || typeof context.g !== "function") throw new Error("invalid_subject");
}

async function evaluate(task, work) {
  if (!Object.hasOwn(tasks, task) || !work || !vm.SourceTextModule) throw new Error("invalid_sweep_request");
  const [sweep, ...paths] = tasks[task];
  const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  await loadGraph(fs.realpathSync(work), paths, context);
  // Compile only the local test functions. Keep the fixtures and both source modules inside the same timed realm.
  const script = new vm.Script("(" + runCases.toString() + ")(" + sweep.toString() + ", f, g)");
  return script.runInContext(context, { timeout: 2000 });
}

try {
  process.stdout.write(JSON.stringify(await evaluate(process.argv[2], process.argv[3])) + "\n");
} catch {
  process.stderr.write("cross_sweep_unavailable\n");
  process.exitCode = 2;
}
