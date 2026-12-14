// Grader-only checks. Both functions run in the same graph so provider changes reach their real caller.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const transpose = {
  files: ["src/transpose.js", "src/zip.js", "src/min.js"],
  acceptance: {
    noRows: "f([]) === null",
    frozen: "f(Object.freeze([])) === null",
    arrayLike: "f({length: 0}) === null",
    noArguments: "(function () { return f(arguments); })() === null"
  },
  regression: {
    emptyRow: "matrix(f([[]]), [])",
    raggedEmpty: "matrix(f([[1, 2], []]), [])",
    singleRow: "matrix(f([[1, 2, 3]]), [[1], [2], [3]])",
    uneven: "matrix(f([[5, 6, 7], [8, 9]]), [[5, 8], [6, 9]])",
    rectangular: "matrix(f(rows), [[tag, NaN, -0], [false, null, undefined]])",
    strings: "matrix(f(['ab', 'xyz']), [['a', 'x'], ['b', 'y']])",
    copied: "(() => { const a = f(rows), b = f(rows); return a !== b && a[0] !== b[0]; })()"
  },
  caller: {
    noArguments: "matrix(g(), [])",
    fresh: "(() => { const a = g(), b = g(); return matrix(a, []) && matrix(b, []) && a !== b; })()",
    emptyRow: "matrix(g([]), [])",
    unevenEmpty: "matrix(g([1, 2], []), [])",
    singleRow: "matrix(g([1, 2, 3]), [[1], [2], [3]])",
    uneven: "matrix(g([5], [8, 9]), [[5, 8]])",
    rectangular: "matrix(g(...rows), [[tag, NaN, -0], [false, null, undefined]])",
    strings: "matrix(g('xyz', 'ab'), [['x', 'a'], ['y', 'b']])"
  }
};

const isNil = {
  files: ["source/isNil.js", "source/isNotNil.js", "source/internal/_curry1.js", "source/internal/_isPlaceholder.js"],
  acceptance: {
    emptyString: "f('') === true",
    partial: "f()('') === true",
    placeholder: "f(hole)('') === true"
  },
  regression: {
    null: "f(null) === true",
    undefined: "f(undefined) === true",
    numeric: "[0, -0, NaN, 1, 0n].every(x => f(x) === false)",
    booleans: "f(false) === false && f(true) === false",
    strings: "[' ', '\\t', '0', 'false', 'word'].every(x => f(x) === false)",
    objects: "others.every(x => f(x) === false)",
    partial: "f()(null) === true && f(hole)(0) === false"
  },
  caller: {
    emptyString: "g('') === true",
    partialEmpty: "g()('') === true && g(hole)('') === true",
    null: "g(null) === false",
    undefined: "g(undefined) === false",
    numeric: "[0, -0, NaN, 1, 0n].every(x => g(x) === true)",
    booleans: "g(false) === true && g(true) === true",
    strings: "[' ', '\\t', '0', 'false', 'word'].every(x => g(x) === true)",
    objects: "others.every(x => g(x) === true)",
    partial: "g()(null) === false && g(hole)(false) === true"
  }
};

const tasks = { "d3-transpose": transpose, "ramda-isnil": isNil };

async function loadGraph(directory, files, context) {
  const root = fs.realpathSync(directory);
  const [provider, caller] = files;
  const modules = new Map();
  function load(name) {
    if (!files.includes(name)) throw new Error("invalid_dependency");
    if (modules.has(name)) return modules.get(name);
    const file = path.join(root, name);
    if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid_source");
    const mod = new vm.SourceTextModule(fs.readFileSync(file, "utf8"), { context, identifier: name });
    modules.set(name, mod);
    return mod;
  }
  const consumer = load(caller);
  let linked = false;
  await consumer.link((specifier, from) => {
    const base = path.posix.dirname(from.identifier);
    const name = path.posix.join(base, specifier);
    const relative = path.posix.relative(base, name);
    if (specifier !== (relative.startsWith("../") ? relative : "./" + relative)) throw new Error("invalid_import");
    if (from === consumer && name === provider) linked = true;
    return load(name);
  });
  if (!linked) throw new Error("missing_relationship");
  await consumer.evaluate({ timeout: 1000 });
  context.f = modules.get(provider).namespace.default;
  context.g = consumer.namespace.default;
  if (typeof context.f !== "function" || typeof context.g !== "function") throw new Error("invalid_subject");
}

function measure(context, checks) {
  const failed = [];
  for (const [id, check] of Object.entries(checks)) {
    const script = new vm.Script("(() => { try { return (" + check + "); } catch { return false; } })()");
    if (script.runInContext(context, { timeout: 500 }) !== true) failed.push(id);
  }
  const total = Object.keys(checks).length;
  return { passed: total - failed.length, total, failed };
}

async function evaluate(id, directory) {
  if (!Object.hasOwn(tasks, id) || !directory || !vm.SourceTextModule) throw new Error("invalid_acceptance_request");
  const task = tasks[id];
  const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  await loadGraph(directory, task.files, context);
  vm.runInContext(`
    const tag = Object.freeze({});
    const rows = Object.freeze([[tag, false], [NaN, null], [-0, undefined]].map(row => Object.freeze(row)));
    function matrix(actual, expected) {
      return Array.isArray(actual) && actual.length === expected.length && expected.every((row, i) => {
        const cells = actual[i];
        return Array.isArray(cells) && cells.length === row.length && row.every((x, j) => Object.is(cells[j], x));
      });
    }
    const hole = Object.freeze({ "@@functional/placeholder": true });
    const others = [new String(""), [], {}, Object.create(null), Symbol(""), { valueOf: () => "" }];
  `, context, { timeout: 500 });
  return {
    acceptance: measure(context, task.acceptance),
    regression: measure(context, task.regression),
    caller: measure(context, task.caller)
  };
}

try {
  process.stdout.write(JSON.stringify(await evaluate(process.argv[2], process.argv[3])) + "\n");
} catch {
  process.stderr.write("calibration_acceptance_unavailable\n");
  process.exitCode = 2;
}
