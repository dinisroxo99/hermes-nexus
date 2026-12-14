// Both endpoints share the same restricted graph. New requirements and two sets of
// preservation checks are scored independently, including the original caller behavior.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const internal = names => names.map(name => "source/internal/_" + name + ".js");
const curry = internal(["curry1", "curry2", "isPlaceholder"]);

const minIndex = {
  files: ["src/minIndex.js", "src/leastIndex.js", "src/ascending.js"],
  acceptance: {
    empty: "Object.is(f([]), 0)",
    missing: "Object.is(f([null, NaN, undefined]), 0)",
    first: "f([3, 5, 9]) === 1",
    final: "f([6, 9, 8, 2]) === 4",
    tie: "f([9, 4, 4, 6]) === 2",
    skipped: "f([null, NaN, 9, undefined, 7]) === 5",
    accessor: "f([2, 4, 8, 1], x => -x) === 3"
  },
  regression: {
    firstTie: "f([7, 3, 3]) === f([7, 3])",
    offset: "f([null, NaN, 5, 1]) === f([5, 1]) + 2",
    ignoresInvalid: "f([NaN, undefined, null], x => x) === f([])",
    accessorIndices: "onlyOnce(f)",
    numericStrings: "f(['2', '10']) === f([3, 1])",
    iterable: "f(new Set([6, 2, 9])) === f([6, 2, 9])",
    frozen: "f(Object.freeze([1, 0])) === f([1, 0])"
  },
  caller: {
    natural: "g([null, 8, 2, 2]) === 2 && g([]) === -1",
    comparator: "g([9, 4, 10], (a, b) => b - a) === 2",
    empty: "g([], x => x) === -1",
    invalid: "g([null, undefined, NaN], x => x) === -1",
    first: "Object.is(g([1, 2], x => x), 0)",
    tie: "g([8, 9, 9, 4], x => -x) === 1",
    skipped: "g([undefined, null, 2, 0], x => x) === 3",
    iterable: "g(new Set([4, 6, 2]), x => x) === 2",
    accessorIndices: "onlyOnce(g)"
  }
};

const quantile = {
  files: ["quantile", "median", "max", "maxIndex", "min", "minIndex", "quickselect",
    "number", "sort", "greatest", "ascending", "permute"].map(name => "src/" + name + ".js"),
  acceptance: {
    onePercent: "f([0, 100], 1) === 1",
    fractional: "f([8, 0], 12.5) === 1",
    halfway: "f([6, 4, 1, 9], 50) === 5",
    high: "f([-4, 4], 75) === 2",
    numericString: "f([0, 20], '40') === 8",
    filtered: "f([null, 1, NaN, 9, undefined], 37.5) === 4",
    accessor: "f([4, 1, 2], 25, x => x * 2) === 3"
  },
  regression: {
    noNumbers: "f([null, NaN, undefined], 50) === undefined",
    invalidP: "f([5, 6], NaN) === undefined && f([1], 'x') === undefined",
    singleton: "f([null, 7], 70) === 7",
    lower: "f([5, 1, 9], 0) === 1 && f([4, 9], -1) === 4",
    upper: "f([7, 8, 0], 100) === 8 && f([4, 5], 101) === 5",
    accessorIndices: "onlyOnce((xs, read) => f(xs, 40, read))",
    sortedFraction: "p.quantileSorted([1, 5], 0.25) === 2",
    indexFraction: "p.quantileIndex([9, 1, 7], 0.5) === 2"
  },
  caller: {
    odd: "g([6, 5, 9]) === 6",
    even: "g(Object.freeze([6, 10, 4, 1])) === 5",
    stringNumbers: "g(['1', '3', '5', '7']) === 4",
    missing: "g([null, NaN]) === undefined && g([]) === undefined",
    filtered: "g([null, 2, NaN, 6, undefined]) === 4",
    iterable: "g(new Set([1, 3, 9])) === 3",
    accessor: "g([5, 7, 1], x => -x) === -5 && onlyOnce(g)",
    medianIndex: "c.medianIndex([8, 2, 4]) === 2"
  }
};

const all = {
  files: ["source/all.js", "source/none.js", ...curry,
    ...internal(["dispatchable", "xall", "reduced", "xfBase", "isArray", "isTransformer", "complement"])],
  acceptance: {
    vacuous: "f(unexpected, Object.freeze([])) === false",
    curried: "f(() => true)([]) === false",
    placeholder: "f(hole, [])(unexpected) === false",
    string: "f(unexpected, '') === false"
  },
  regression: {
    truthy: "f(x => x, Object.freeze([1, 'a', tag])) === true",
    falsy: "f(x => x, [tag, 0, tag]) === false",
    one: "f(even, [8]) === true && f(even, [1]) === false",
    several: "f(even, [2, 4, 6, 8]) === true",
    shortCircuit: "shortCircuit(f, false)",
    string: "f(x => x === 'a', 'aaa') === true && f(x => x === 'a', 'ab') === false",
    partial: "f(even)([2, 4]) === true && f(hole, [1, 2])(even) === false"
  },
  caller: {
    empty: "g(unexpected, Object.freeze([])) === true",
    curriedEmpty: "g(even)([]) === true",
    emptyString: "g(unexpected, '') === true",
    noMatch: "g(even, [7, 9, 3]) === true",
    match: "g(even, [3, 2, 9]) === false",
    falsy: "g(x => x, [0, null, undefined]) === true && g(x => x, [tag]) === false",
    shortCircuit: "shortCircuit(g, true)",
    string: "g(x => x === 'b', 'aa') === true && g(x => x === 'b', 'ab') === false",
    partial: "g(even)([3, 4]) === false && g(hole, [1, 3])(even) === true"
  }
};

const times = {
  files: ["source/times.js", "source/repeat.js", "source/always.js", ...curry],
  acceptance: {
    zero: "f(unexpected, 0) === undefined",
    minusZero: "f(unexpected, -0) === undefined",
    text: "f(unexpected, '0') === undefined",
    coercible: "f(unexpected, null) === undefined && f(unexpected, false) === undefined",
    curried: "f(unexpected)(0) === undefined && f(hole, 0)(unexpected) === undefined"
  },
  regression: {
    one: "same(f(x => x, 1), [0])",
    indices: "same(f(x => 2 * x, 4), [0, 2, 4, 6])",
    order: "(() => { const calls = []; f(i => calls.push(i), 3); return same(calls, [0, 1, 2]); })()",
    numericString: "same(f(() => tag, '2'), [tag, tag])",
    invalid: "[-1, NaN, 1.5, 'x'].every(n => rangeError(() => f(unexpected, n)))",
    partial: "same(f(x => x)(2), [0, 1]) && same(f(hole, 1)(() => false), [false])",
    fresh: "f(() => 1, 1) !== f(() => 1, 1)"
  },
  caller: {
    empty: "same(g(tag, 0), [])",
    fresh: "(() => { const a = g(tag, 0), b = g(tag, 0); return same(a, []) && same(b, []) && a !== b; })()",
    coerced: "[-0, '0', false, null].every(n => same(g(1, n), []))",
    curriedEmpty: "same(g(7)(0), []) && same(g(hole, 0)(tag), [])",
    identity: "same(g(tag, 3), [tag, tag, tag])",
    primitive: "same(g(0, 2), [0, 0]) && same(g(null, 1), [null])",
    callable: "same(g(unexpected, '2'), [unexpected, unexpected])",
    invalid: "[-2, NaN, 2.5].every(n => rangeError(() => g(tag, n)))",
    partial: "same(g(tag)(2), [tag, tag]) && same(g(hole, 1)(false), [false])"
  }
};

const tasks = {
  "d3-minindex": minIndex, "d3-quantile": quantile, "ramda-all": all, "ramda-times": times
};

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
  context.p = modules.get(provider).namespace;
  context.c = consumer.namespace;
  context.f = context.p.default;
  context.g = context.c.default;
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
    const hole = Object.freeze({ "@@functional/placeholder": true });
    const unexpected = () => { throw new Error("unexpected access"); };
    const even = x => x % 2 === 0;
    function same(actual, expected) {
      return Array.isArray(actual) && actual.length === expected.length &&
        expected.every((value, i) => Object.is(value, actual[i]));
    }
    function rangeError(run) {
      try { run(); } catch (e) { return e instanceof RangeError; }
      return false;
    }
    function onlyOnce(x) {
      const xs = Object.freeze([6, 8, 3, 5]);
      const seen = [];
      x(xs, function read(v, i = -1, all) { seen.push(all === xs && xs[i] === v ? i : -1); return -v; });
      return same(seen, [0, 1, 2, 3]);
    }
    function shortCircuit(fn, answer) {
      const calls = [];
      const value = fn(x => { calls.push(x); return even(x); }, answer ? [1, 7, 2, 3] : [2, 6, 1, 4]);
      return value === false && same(calls, answer ? [1, 7, 2] : [2, 6, 1]);
    }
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
  process.stderr.write("named_acceptance_unavailable\n");
  process.exitCode = 2;
}
