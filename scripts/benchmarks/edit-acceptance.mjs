// Invoked after the editor has checked a pinned checkout and validated the expression substitution.
// The VM limits module visibility. It does not replace those checks or the caller's process limits.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

// Upstream checks sample the original contract separately from the requested fork behavior.
const tasks = {
  // d3-array test/range-test.js
  "d3-range": {
    file: "src/range.js",
    acceptance: {
      descending: "same(f(5, 1), [5, 4, 3, 2])",
      exclusive: "same(f(2, 1), [2])",
      crossingZero: "same(f(1, -3), [1, 0, -1, -2])",
      negatives: "same(f(-2, -5), [-2, -3, -4])",
      fractions: "same(f(2.5, 0), [2.5, 1.5, 0.5])",
      coerced: "same(f('10', '8'), [10, 9])"
    },
    regression: {
      oneArgument: "same(f(2.5), [0, 1, 2])",
      negativeStop: "same(f(-4), [])",
      equalBounds: "same(f(3, 3), [])",
      ascending: "same(f(-2, 1), [-2, -1, 0])",
      positiveStep: "same(f(2, 8, 2), [2, 4, 6])",
      negativeStep: "same(f(7, 0, -3), [7, 4, 1])",
      coercedStep: "same(f(7, 0, '-3'), [7, 4, 1])",
      fractionalStep: "same(f(1, 0, -0.25), [1, 0.75, 0.5, 0.25])",
      stepAway: "same(f(3, 0, 1), []) && same(f(0, 3, -1), [])",
      zeroStep: "same(f(0, 3, 0), [])",
      explicitUndefined: "same(f(3, 0, undefined), [])",
      invalidBounds: "same(f(NaN, 2), []) && same(f(1, NaN), [])"
    },
    upstream: {
      reversedUnit: "same(f(6, 5), [])",
      reversedInterval: "same(f(20, 10), [])"
    }
  },
  // d3-array test/ascending-test.js
  "d3-ascending": {
    file: "src/ascending.js",
    acceptance: {
      nullLast: "f(null, 0) > 0 && f(0, null) < 0",
      undefinedLast: "f(undefined, 0) > 0 && f(0, undefined) < 0",
      strings: "f('', null) < 0 && f(undefined, 'x') > 0",
      nonComparable: "f(NaN, null) < 0 && f(undefined, NaN) > 0",
      nullishPair: "f(null, undefined) === 0 && f(undefined, null) === 0",
      reflexive: "f(null, null) === 0 && f(undefined, undefined) === 0"
    },
    regression: {
      numeric: "f(-1, 0) < 0 && f(1, 0) > 0 && f(2, 2) === 0",
      lexical: "f('10', '2') < 0 && f('b', 'a') > 0",
      coercedEquality: "f('0', 0) === 0 && f(0, '0') === 0",
      falseValue: "f(false, 1) < 0",
      invalidNumber: "Number.isNaN(f(0, NaN)) && Number.isNaN(f(NaN, 0)) && Number.isNaN(f(NaN, NaN))"
    },
    upstream: {
      undefinedLeft: "Number.isNaN(f(undefined, 0))",
      undefinedRight: "Number.isNaN(f(0, undefined))",
      undefinedPair: "Number.isNaN(f(undefined, undefined))"
    }
  },
  // Ramda test/mathMod.js
  "ramda-mathmod": {
    file: "source/mathMod.js",
    acceptance: {
      roundedDown: "f(2, high) === 2",
      roundedUp: "f(4, high) === 4",
      nearDivisor: "f(high - 1, high) === high - 1",
      otherDivisor: "f(15, high - 1) === 15",
      curried: "f(10)(high) === 10"
    },
    regression: {
      signedZero: "Object.is(f(-0, 7), 0) && Object.is(f(-21, 7), 0)",
      multiples: "f(6, 3) === 0 && f(123, 1) === 0",
      positive: "f(17, 5) === 2 && f(4, 5) === 4",
      negative: "f(-17)(5) === 3 && f(-1, high) === high - 1",
      largeDividend: "f(high, high - 2) === 2 && f(-high, high - 2) === high - 4",
      nonPositiveDivisor: "Number.isNaN(f(3, -1)) && Number.isNaN(f(3, 0))",
      nonInteger: "Number.isNaN(f(1.5, 5)) && Number.isNaN(f(1, 5.5))",
      strings: "Number.isNaN(f('1', 2)) && Number.isNaN(f(1, '2'))"
    },
    upstream: {
      trueModulo: "f(-17, 5) === 3",
      invalidDivisor: "Number.isNaN(f(17, 0)) && Number.isNaN(f(17, -5))"
    }
  },
  // Ramda test/defaultTo.js
  "ramda-default": {
    file: "source/defaultTo.js",
    acceptance: {
      emptyString: "f('fallback', '') === 'fallback'",
      curried: "f(42)('') === 42",
      falseFallback: "f(false, '') === false",
      reference: "f(marker, '') === marker"
    },
    regression: {
      nullish: "f(3, null) === 3 && f(3, undefined) === 3",
      invalidNumber: "f(42)(NaN) === 42",
      zero: "Object.is(f(3, 0), 0) && Object.is(f(3, -0), -0)",
      falseValue: "f(42, false) === false",
      whitespace: "f(3, ' ') === ' ' && f(3, '\\t') === '\\t'",
      ordinaryString: "f(42)('value') === 'value'",
      arrayIdentity: "f(3, marker) === marker"
    },
    upstream: {
      keepEmpty: "f(42)('') === ''"
    }
  }
};

const helpers = new Set(["_curry1", "_curry2", "_isPlaceholder", "_isInteger"]
  .map(name => "source/internal/" + name + ".js"));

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
  vm.runInContext(`
    const high = Number.MAX_SAFE_INTEGER;
    const marker = Object.freeze([]);
    function same(actual, expected) {
      return Array.isArray(actual) && actual.length === expected.length &&
        expected.every((value, i) => Object.is(value, actual[i]));
    }
  `, context, { timeout: 500 });
  return {
    acceptance: measure(task.acceptance, context),
    regression: measure(task.regression, context),
    upstream: measure(task.upstream, context)
  };
}

try {
  process.stdout.write(JSON.stringify(await evaluate(process.argv[2], process.argv[3])) + "\n");
} catch {
  process.stderr.write("edit_acceptance_unavailable\n");
  process.exitCode = 2;
}
