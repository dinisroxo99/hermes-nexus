// Only the grading process reads these checks. The prompt producer reads the project's tests.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

// Keep the sampled original expectations separate from the requested fork contracts.
const tasks = {
  "d3-variance": {
    file: "src/variance.js",
    acceptance: {
      pair: "f([8, 14]) === 9",
      fractions: "f([-1.5, 0.5]) === 1",
      threeValues: "f([1, 4, 7]) === 6",
      validCount: "f([undefined, null, NaN, -4, 4]) === 16",
      numericStrings: "f(['2', '8', '14']) === 24",
      accessor: "f([3, 5], (v, i, input) => input.length === 2 ? v + i : 0) === 2.25",
      iterable: "f(new Set([-2, 0, 2])) === 8 / 3",
      largeOffset: "f([2e11, 2e11 + 2]) === 1"
    },
    regression: {
      noSamples: "f([]) === undefined && f([NaN, null, undefined]) === undefined",
      oneSample: "f([NaN, 41, null]) === undefined",
      accessorSingleton: "f([6, 8], v => v === 8 ? v : null) === undefined",
      sameValues: "f([7, 7, 7]) === 0",
      hugeConstant: "f([1e300, 1e300]) === 0",
      coerceOnce: "(() => { let n = 0; return f([9, { valueOf: () => (++n, 9) }]) === 0 && n === 1; })()"
    },
    upstream: {
      samplePair: "f([20, 3]) === 144.5",
      sampleMissing: "f([10, null, 3, undefined, 5, NaN]) === 13"
    }
  },
  "d3-maxindex": {
    file: "src/maxIndex.js",
    acceptance: {
      empty: "f([]) === null",
      missing: "f([null, undefined, NaN]) === null",
      incomparable: "f([NaN, { valueOf: () => NaN }]) === null",
      emptyIterable: "f(new Set()) === null",
      accessorMissing: "f([2, 7], v => v > 0 ? null : v) === null"
    },
    regression: {
      first: "Object.is(f([11, 3]), 0)",
      tied: "f([undefined, -8, -3, -3, -7]) === 2",
      zero: "f([-3, 0, -4]) === 1",
      onlyValid: "f([NaN, null, -Infinity, undefined]) === 2",
      lexical: "f(['10', '7', '20']) === 1",
      mixed: "f(['8', 27, '12']) === 1",
      iterable: "f(new Set([null, -4, 2, 1])) === 2",
      accessor: "f([3, 3, 3], (v, i, input) => input.length === 3 ? v + i : 0) === 2"
    },
    upstream: {
      sentinel: "f([null]) === -1",
      sentinelWithAccessor: "f([NaN, NaN], v => v) === -1"
    }
  },
  "ramda-divide": {
    file: "source/divide.js",
    acceptance: {
      zero: "f(11, 0) === null",
      negativeZero: "f(-23, -0) === null",
      zeroOverZero: "f(0, -0) === null",
      nonfinite: "f(NaN, 0) === null && f(Infinity, -0) === null",
      curriedZero: "f(-19)(0) === null"
    },
    regression: {
      quotient: "f(21, -6) === -3.5",
      curried: "f(3)(0.25) === 12",
      signedZero: "Object.is(f(-0, 13), -0) && Object.is(f(0, -5), -0)",
      nonfinite: "Number.isNaN(f(2, NaN)) && f(-11, Infinity) === 0",
      string: "f('6', '3') === 2 && f(9, '0') === Infinity && f(9, '') === Infinity",
      boolean: "f(-12, false) === -Infinity && f(9, true) === 9",
      nullish: "f(12, null) === Infinity && Number.isNaN(f(12, undefined))",
      boxedZero: "f(1, new Number(0)) === Infinity"
    },
    upstream: {
      exactQuotient: "f(28, 7) === 4"
    }
  },
  "ramda-or": {
    file: "source/or.js",
    acceptance: {
      boolean: "f(false, 37) === false",
      numericZero: "Object.is(f(0, 17), 0)",
      negativeZero: "Object.is(f(-0, 19), -0)",
      emptyString: "f('', 'other') === ''",
      invalidNumber: "Number.isNaN(f(NaN, 42))",
      bigint: "f(0n, 15) === 0n",
      curriedFalse: "f(false)('fallback') === false"
    },
    regression: {
      null: "f(null, 0) === 0 && f(null, 'other') === 'other'",
      undefined: "f(undefined, false) === false && f(undefined, null) === null",
      curried: "f(undefined)('ok') === 'ok' && f(5)(null) === 5",
      firstIdentity: "f(marker, {}) === marker",
      secondIdentity: "f(null, marker) === marker && f(undefined)(marker) === marker",
      truthy: "f('text', false) === 'text' && f(-3, 6) === -3"
    },
    upstream: {
      booleanOr: "f(false, true) === true",
      trueLeft: "f(true, false) === true"
    }
  }
};

// The initial oracle is hash-bound to the earlier comparison. Keep this loader independent.
const helpers = new Set(["_curry1", "_curry2", "_isPlaceholder"].map(name => "source/internal/" + name + ".js"));

async function loadSubject(directory, task, context) {
  const root = fs.realpathSync(directory);
  const modules = new Map();
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    const file = path.join(root, name);
    if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid_source");
    const mod = new vm.SourceTextModule(fs.readFileSync(file, "utf8"), { context, identifier: name });
    modules.set(name, mod);
    return mod;
  }
  const entry = load(task.file);
  await entry.link((specifier, from) => {
    const name = path.posix.join(path.posix.dirname(from.identifier), specifier);
    if (!specifier.startsWith("./") || !task.file.startsWith("source/") || !helpers.has(name)) {
      throw new Error("invalid_dependency");
    }
    return load(name);
  });
  await entry.evaluate({ timeout: 1000 });
  if (typeof entry.namespace.default !== "function") throw new Error("missing_subject");
  return entry.namespace.default;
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
  context.f = await loadSubject(directory, task, context);
  vm.runInContext("const marker = Object.freeze([]);", context, { timeout: 500 });
  return {
    acceptance: measure(task.acceptance, context),
    regression: measure(task.regression, context),
    upstream: measure(task.upstream, context)
  };
}

try {
  process.stdout.write(JSON.stringify(await evaluate(process.argv[2], process.argv[3])) + "\n");
} catch {
  process.stderr.write("behavior_acceptance_unavailable\n");
  process.exitCode = 2;
}
