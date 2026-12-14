// Executed only by the grader. Evaluate both original entry points in a single module graph.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const curry = ["_curry1", "_curry2", "_curry3", "_isPlaceholder"];
const internal = names => [...curry, ...names].map(name => "source/internal/" + name + ".js");

const tasks = {
  "d3-count": {
    provider: "src/count.js",
    caller: "src/threshold/sturges.js",
    dependencies: [],
    acceptance: {
      empty: "f([]) === undefined",
      unusable: "f([NaN, undefined, null, 'x']) === undefined",
      emptyIterable: "f(new Set()) === undefined",
      noAccessorValues: "f([1, 7, 9], v => v < 0 ? v : null) === undefined",
      invalidAccessor: "f([{v:NaN}, {}, {v:'invalid'}], o => o.v) === undefined"
    },
    regression: {
      validZero: "f([null, -0, NaN]) === 1",
      mixed: "f([7, null, 2, NaN, undefined, 0, '6', 'x']) === 4",
      numericCoercion: "f([true, false, '', '  ', '3.2']) === 5",
      iterable: "f(new Set([Infinity, -Infinity, NaN])) === 2",
      accessor: "f([5, 6, 8], (v, i, xs) => xs[i] === v && i !== 1 ? i : undefined) === 2"
    },
    callerChecks: {
      noObservations: "g([null, undefined, NaN]) === 1",
      emptyIterator: "g(new Set()) === 1",
      singleton: "g([null, 8, NaN]) === 1",
      powerOfTwo: "g([1, 1, 1, 1, 2, 2, 2, 2]) === 4",
      nonPower: "g([3, 5, 7, 8, 9]) === 4",
      oneShot: "g([4, '7', 0, null, NaN].values()) === 3"
    }
  },
  "d3-superset": {
    provider: "src/superset.js",
    caller: "src/subset.js",
    dependencies: [],
    acceptance: {
      emptyLeft: "f([], [1]) === null",
      missingTail: "f([1, 4], [4, 9]) === null",
      iterableMiss: "f(new Set([1, 3]), new Set([0])) === null",
      dateMiss: "f([new Date(5)], [new Date(7)]) === null",
      earlyMiss: "f([3, 4], bounded(8)) === null"
    },
    regression: {
      emptyRight: "f([], []) === true",
      repeated: "f([6, 8], [8, 6, 8]) === true",
      nan: "f([5, NaN], [NaN]) === true",
      date: "f([new Date(9)], [new Date(9)]) === true",
      shortCircuit: "f(bounded(3), [3]) === true"
    },
    callerChecks: {
      emptyRight: "g([1], []) === false",
      missingTail: "g([9, 3], [9, 4]) === false",
      dateMiss: "g([new Date(71)], [new Date(72)]) === false",
      shortCircuitMiss: "g(bounded(5), [7]) === false",
      emptyLeft: "g([], [5, 9]) === true",
      repeated: "g([6, 2, 2], new Set([2, 6, 8])) === true",
      date: "g([new Date(16)], [new Date(16)]) === true",
      shortCircuitHit: "g([7], bounded(7)) === true"
    }
  },
  "ramda-adjust": {
    provider: "source/adjust.js",
    caller: "source/update.js",
    dependencies: [...internal(["_concat"]), "source/always.js"],
    acceptance: {
      pastEnd: "f(2, unexpected, pair) === null",
      beforeStart: "f(-3, unexpected, pair) === null",
      empty: "f(0, unexpected, []) === null",
      positiveCurried: "f(19)(unexpected)(pair) === null",
      negativeCurried: "f(-21, unexpected)(pair) === null"
    },
    regression: {
      first: "same(f(0, n => n * 2, pair), [8, 9])",
      lowerBound: "same(f(-2, n => n - 1, pair), [3, 9])",
      curried: "same(f(-1)(n => n + 4)(pair), [4, 13])",
      copy: "copied(f(1, n => n, pair), pair)",
      callback: "(() => { let calls = 0; const xs = f(1, v => (++calls, v), pair); return calls === 1 && xs[1] === 9; })()"
    },
    callerChecks: {
      pastEnd: "g(2, false, pair) === pair",
      beforeStart: "g(-3, 'x', pair) === pair",
      empty: "(() => { const xs = []; return g(0, 8, xs) === xs; })()",
      invalidCurried: "g(7)(null)(pair) === pair",
      first: "same(g(0, null, pair), [null, 9])",
      lowerBound: "same(g(-2, 0, pair), [0, 9])",
      negativeCurried: "same(g(-1)(false)(pair), [4, false])",
      copy: "copied(g(1, 9, pair), pair)"
    }
  },
  "ramda-drop": {
    provider: "source/drop.js",
    caller: "source/takeLast.js",
    dependencies: [
      ...internal(["_dispatchable", "_checkForMethod", "_isArray", "_isTransformer", "_xdrop", "_xfBase"]),
      "source/slice.js"
    ],
    acceptance: {
      last: "same(f(-1, [5, 8, 13]), [13])",
      lastTwo: "same(f(-2, [1, 7, 3, 6]), [3, 6])",
      curried: "same(f(-3)([2, 5, 9, 4]), [5, 9, 4])",
      string: "f(-2, 'decimal') === 'al'",
      stringCurried: "f(-4)('sample') === 'mple'"
    },
    regression: {
      zeroCopy: "copied(f(0, pair), pair)",
      positive: "same(f(2, [1, 3, 5]), [5]) && f(3, 'dawn') === 'n'",
      upperBound: "same(f(2, pair), []) && f(10, 'a') === ''",
      negativeOverflow: "copied(f(-5, pair), pair) && f(-9, 'owl') === 'owl'",
      empty: "same(f(-2, []), []) && f(-1, '') === ''",
      curried: "same(f(1)(pair), [9])"
    },
    callerChecks: {
      oversized: "copied(g(3, pair), pair)",
      oversizedString: "g(7, 'garden') === 'garden'",
      negative: "copied(g(-1, pair), pair) && g(-2, 'blue') === 'blue'",
      infinite: "copied(g(Infinity, pair), pair) && copied(g(-Infinity, pair), pair)",
      zero: "same(g(0, pair), []) && g(0, 'tail') === ''",
      exactLength: "copied(g(2, pair), pair)",
      empty: "same(g(4, []), []) && g(2, '') === ''",
      curried: "same(g(1)(pair), [9]) && g(3)('garden') === 'den'"
    }
  }
};

async function loadPair(task, directory, context) {
  const root = fs.realpathSync(directory);
  const modules = new Map();
  const allowed = new Set([task.provider, task.caller, ...task.dependencies]);
  function load(name) {
    if (!allowed.has(name)) throw new Error("invalid_dependency");
    if (modules.has(name)) return modules.get(name);
    const file = path.join(root, name);
    if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid_source");
    const mod = new vm.SourceTextModule(fs.readFileSync(file, "utf8"), { context, identifier: name });
    modules.set(name, mod);
    return mod;
  }
  const consumer = load(task.caller);
  let linked = false;
  await consumer.link((specifier, from) => {
    const relative = path.posix;
    const directory = relative.dirname(from.identifier);
    const name = relative.join(directory, specifier);
    const required = relative.relative(directory, name);
    if (specifier !== (required.startsWith("../") ? required : "./" + required)) throw new Error("invalid_import");
    if (from === consumer && name === task.provider) linked = true;
    return load(name);
  });
  if (!linked) throw new Error("missing_relationship");
  await consumer.evaluate({ timeout: 1000 });
  context.f = modules.get(task.provider).namespace.default;
  context.g = consumer.namespace.default;
  if (typeof context.f !== "function" || typeof context.g !== "function") throw new Error("invalid_subject");
}

function measure(checks, context) {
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
  await loadPair(task, directory, context);
  vm.runInContext(`
    const pair = Object.freeze([4, 9]);
    function unexpected() { throw new Error("unexpected_access"); }
    function* bounded(value) { yield value; unexpected(); }
    function same(actual, expected) {
      return Array.isArray(actual) && actual.length === expected.length &&
        expected.every((value, i) => Object.is(value, actual[i]));
    }
    function copied(actual, original) { return actual !== original && same(actual, original); }
  `, context, { timeout: 500 });
  return {
    acceptance: measure(task.acceptance, context),
    regression: measure(task.regression, context),
    caller: measure(task.callerChecks, context)
  };
}

try {
  process.stdout.write(JSON.stringify(await evaluate(process.argv[2], process.argv[3])) + "\n");
} catch {
  process.stderr.write("cross_acceptance_unavailable\n");
  process.exitCode = 2;
}
