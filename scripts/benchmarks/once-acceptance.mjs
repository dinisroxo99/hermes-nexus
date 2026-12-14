// Trusted, pinned projects only. Route the direct import through a counter wrapping the real export.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const deviation = {
  files: ["src/deviation.js", "src/threshold/scott.js", "src/count.js", "src/variance.js"],
  acceptance: {
    sample: "f([1, 2, 3]) === 2",
    fraction: "f([0, 0.25, 0.5]) === 0.5",
    filtered: "f([null, '4', 6, NaN, 8]) === 4",
    negative: "f([-9, -5, -1]) === 8",
    accessor: "f([{x: 1}, {x: 4}, {x: 7}], x => x.x) === 6",
    iterable: "f(new Set([2, 6, 10])) === 8"
  },
  regression: {
    empty: "f([]) === undefined",
    insufficient: "f([null, 0, NaN]) === undefined",
    zero: "Object.is(f(Object.freeze([-3, -3, -3])), 0)",
    nan: "Number.isNaN(f([Infinity, 2]))",
    accessOrder: "accessOrder()",
    throws: "propagates(() => f([3], fail))",
    onePass: "onePass()"
  },
  caller: {
    usual: "g([4, 3, 2, 1, NaN], 1, 4) === 2",
    wide: "g(Object.freeze([1, 2, 3]), 0, 25) === 11",
    uneven: "g([7, 4, 1, 12, 0], 0, 25) === 3",
    coerced: "g([null, 5, '9', NaN, 3], 0, 25) === 4",
    iterable: "g(new Set([2, 4, 8, 16]), 0, 25) === 2",
    missing: "g([], 0, 9) === 1 && g([null, NaN], 0, 9) === 1",
    singleton: "g([1], 0, 9) === 1",
    constant: "g([5, 5, 5], 0, 9) === 1"
  },
  invocation: {
    empty: "once(() => g([], 0, 1))",
    sample: "once(() => g([2, 4, 6], 1, 8))",
    constant: "once(() => g([0, 0], 0, 4))",
    missing: "once(() => g([NaN, null], 1, 2))"
  }
};

const filter = {
  files: ["source/filter.js", "source/reject.js", "source/keys.js",
    ...["curry1", "curry2", "isPlaceholder", "arrayReduce", "dispatchable", "filter", "isObject", "xfilter",
      "xfBase", "isArray", "isTransformer", "complement", "has", "isArguments"].map(x => "source/internal/_" + x + ".js")],
  acceptance: {
    empty: "f(even, []) === null",
    frozen: "f(fail, Object.freeze([])) === null",
    curried: "f(even)([]) === null",
    placeholder: "f(hole, [])(even) === null"
  },
  regression: {
    noMatch: "same(f(even, [1, 3]), [])",
    values: "same(f(even, Object.freeze([1, 2, 4, 5])), [2, 4])",
    curried: "same(f(even)([1, 2]), [2])",
    emptyString: "same(f(fail, ''), [])",
    string: "same(f(x => x !== 'b', 'abc'), ['a', 'c'])",
    object: "objectResult(f, 'b')",
    identity: "same(f(x => x === tag, [null, tag]), [tag])",
    mutation: "mutation(f, [1, 3])",
    throws: "propagates(() => f(fail, [1]))",
    dispatch: "dispatched(f, false)",
    transducer: "transduced(f, [2, 4])"
  },
  caller: {
    empty: "same(g(fail, []), [])",
    fresh: "(() => { const a = g(even, []), b = g(even, []); return a !== b && same(a, []) && same(b, []); })()",
    curried: "same(g(even)([]), []) && same(g(hole, [1, 2])(even), [1])",
    noMatch: "same(g(even, [2, 4]), [])",
    values: "same(g(even, Object.freeze([1, 2, 3])), [1, 3])",
    string: "same(g(even, ''), []) && same(g(x => x === 'b', 'abc'), ['a', 'c'])",
    object: "objectResult(g, 'a')",
    identity: "same(g(x => x === null, [null, tag]), [tag])",
    mutation: "mutation(g, [2])",
    throws: "propagates(() => g(fail, [1]))",
    dispatch: "dispatched(g, true)",
    falsyDispatch: "g(even, {filter: () => false}) === false && g(even, {filter: () => 0}) === 0",
    transducer: "transduced(g, [1, 3])"
  },
  invocation: {
    empty: "once(() => g(even, []))",
    values: "once(() => g(even, [1, 2, 3]))",
    curried: "once(() => g(even)([1]))",
    object: "once(() => g(even, {a: 1}))",
    transducer: "once(() => g(even, xf))",
    throws: "once(() => propagates(() => g(fail, [1])))"
  }
};

function graph(directory, files, context) {
  const root = fs.realpathSync(directory);
  const modules = new Map();
  return name => {
    if (!files.includes(name)) throw new Error("invalid_dependency");
    if (modules.has(name)) return modules.get(name);
    const file = path.join(root, name);
    if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid_source");
    const mod = new vm.SourceTextModule(fs.readFileSync(file, "utf8"), { context, identifier: name });
    modules.set(name, mod);
    return mod;
  };
}

async function link(directory, files, context) {
  const load = graph(directory, files, context);
  const provider = load(files[0]), caller = load(files[1]);
  const wrapped = new vm.SyntheticModule(["default"], function() {
    this.setExport("default", vm.runInContext("(...args) => { countCall(); return f(...args); }", context));
  }, { context });
  let linked = false;
  function resolve(specifier, from) {
    const base = path.posix.dirname(from.identifier);
    const name = path.posix.join(base, specifier);
    const relative = path.posix.relative(base, name);
    if (specifier !== (relative.startsWith("../") ? relative : "./" + relative)) throw new Error("invalid_import");
    if (from === caller && name === files[0]) {
      linked = true;
      return wrapped;
    }
    return load(name);
  }
  await provider.link(resolve);
  await provider.evaluate({ timeout: 1000 });
  context.f = provider.namespace.default;
  await caller.link(resolve);
  if (!linked) throw new Error("missing_relationship");
  await caller.evaluate({ timeout: 1000 });
  context.g = caller.namespace.default;
  if (typeof context.f !== "function" || typeof context.g !== "function") throw new Error("invalid_subject");
}

function helpers() {
  let calls = 0;
  const tag = Object.freeze({});
  const hole = Object.freeze({ "@@functional/placeholder": true });
  const even = x => x % 2 === 0;
  const fail = () => { throw tag; };
  const xf = {
    "@@transducer/init": () => [],
    "@@transducer/step": (acc, x) => [...acc, x],
    "@@transducer/result": x => x
  };
  function once(run) {
    calls = 0;
    try {
      run();
    } catch {
      // The separate caller group checks outputs and exception propagation.
    }
    return calls === 1;
  }
  function propagates(run) {
    try { run(); } catch (error) { return error === tag; }
    return false;
  }
  function same(a, b) {
    return Array.isArray(a) && a.length === b.length && b.every((v, i) => Object.hasOwn(a, i) && Object.is(a[i], v));
  }
  function accessOrder() {
    const xs = [4, null, 2, 3], seen = [];
    f(xs, (x, i, original) => { seen.push(original === xs && x === xs[i] ? i : -1); return x; });
    return same(seen, [0, 1, 2, 3]);
  }
  function onePass() {
    let n = 0;
    f({ *[Symbol.iterator]() { n++; yield 2; yield 8; } });
    return n === 1;
  }
  Object.assign(globalThis, {once, propagates, same, accessOrder, onePass, tag, hole, even, fail, xf,
    countCall: () => { calls++; }});
}

function collectionHelpers() {
  function objectResult(fn, key) {
    const obj = {a: 1, b: 2}, actual = fn(even, obj);
    return same(Object.keys(actual), [key]) && actual[key] === obj[key];
  }
  function mutation(fn, expected) {
    const xs = [1, 2, 3], seen = [];
    const output = fn(x => {
      seen.push(x);
      if (x === 1) xs.push(4);
      return !even(x);
    }, xs);
    return same(seen, [1, 2, 3]) && same(output, expected);
  }
  function dispatched(fn, truth) {
    const custom = {filter(pred) { return pred(1) === truth ? tag : false; }};
    return fn(even, custom) === tag;
  }
  function transduced(fn, expected) {
    const t = fn(even, xf);
    const state = [1, 2, 3, 4].reduce((a, x) => t["@@transducer/step"](a, x), t["@@transducer/init"]());
    return same(t["@@transducer/result"](state), expected);
  }
  Object.assign(globalThis, {objectResult, mutation, dispatched, transduced});
}

function measure(context, group) {
  const failed = [];
  for (const [name, expression] of Object.entries(group)) {
    const script = new vm.Script("(() => { try { return (" + expression + "); } catch { return false; } })()");
    if (script.runInContext(context, { timeout: 500 }) !== true) failed.push(name);
  }
  const total = Object.keys(group).length;
  return {total, passed: total - failed.length, failed};
}

async function evaluate(task, directory) {
  if (!task || !directory || process.argv.length !== 4) throw new Error("invalid_request");
  const ctx = vm.createContext(Object.create(null), {codeGeneration: {strings: false, wasm: false}});
  vm.runInContext("(" + helpers.toString() + ")()", ctx, {timeout: 500});
  vm.runInContext("(" + collectionHelpers.toString() + ")()", ctx, {timeout: 500});
  await link(directory, task.files, ctx);
  const groups = ["acceptance", "regression", "caller", "invocation"];
  return Object.fromEntries(groups.map(name => [name, measure(ctx, task[name])]));
}

try {
  const tasks = new Map([["d3-deviation", deviation], ["ramda-filter", filter]]);
  const result = await evaluate(tasks.get(process.argv[2]), process.argv[3]);
  process.stdout.write(JSON.stringify(result) + "\n");
} catch {
  process.stderr.write("once_acceptance_unavailable\n");
  process.exitCode = 2;
}
