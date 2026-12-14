// Hidden assertions on reviewed, pinned projects. The visible examples use only withSubjects.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const tasks = new Map([
  ["d3-leastindex", {
    files: ["src/leastIndex.js", "src/scan.js", "src/ascending.js", "src/minIndex.js"],
    checks: indexChecks
  }],
  ["ramda-mean", {
    files: ["source/mean.js", "source/median.js", "source/sum.js", "source/add.js", "source/reduce.js", "source/bind.js",
      ...["arity", "createReduce", "curry1", "curry2", "curry3", "isArray", "isArrayLike", "isPlaceholder", "isString",
        "xArrayReduce", "xReduce", "xwrap"].map(name => "source/internal/_" + name + ".js")],
    checks: meanChecks
  }]
]);

async function graph(taskId, directory) {
  const task = tasks.get(taskId);
  if (!task || !directory) throw new Error("invalid_request");
  const root = fs.realpathSync(directory);
  const context = vm.createContext(Object.create(null), {codeGeneration: {strings: false, wasm: false}});
  const modules = new Map();
  function load(name) {
    if (!task.files.includes(name)) throw new Error("invalid_dependency");
    if (!modules.has(name)) {
      const file = path.join(root, name);
      if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid_source");
      modules.set(name, new vm.SourceTextModule(fs.readFileSync(file, "utf8"), {context, identifier: name}));
    }
    return modules.get(name);
  }
  const [provider, caller] = task.files;
  const consumer = load(caller);
  const proxy = new vm.SourceTextModule(
    "import original from './" + path.posix.basename(provider) + "'; " +
    "export default function(...args) { calls++; return original(...args); }",
    {context, identifier: path.posix.join(path.posix.dirname(provider), "counter.js")}
  );
  let linked = false;
  await consumer.link((specifier, from) => {
    const base = path.posix.dirname(from.identifier);
    const name = path.posix.join(base, specifier);
    const relative = path.posix.relative(base, name);
    if (specifier !== (relative.startsWith("../") ? relative : "./" + relative)) throw new Error("invalid_import");
    if (from === consumer && name === provider) {
      linked = true;
      return proxy;
    }
    return load(name);
  });
  if (!linked) throw new Error("missing_relationship");
  context.calls = 0;
  await consumer.evaluate({timeout: 1000});
  context.f = load(provider).namespace.default;
  context.g = consumer.namespace.default;
  if (typeof context.f !== "function" || typeof context.g !== "function") throw new Error("invalid_subject");
  return context;
}

export async function withSubjects(taskId, directory, run) {
  const context = await graph(taskId, directory);
  return run(context.f, context.g);
}

function measure(checks) {
  const tag = Object.freeze({});
  const fail = () => { throw tag; };
  function propagates(run) {
    try { run(); } catch (error) { return error === tag; }
    return false;
  }
  function count(run, expected = 1) {
    globalThis.calls = 0;
    try { run(); } catch {
      // Check the result and exception separately from the invocation count.
    }
    return globalThis.calls === expected;
  }
  const groups = checks(globalThis.f, globalThis.g, fail, propagates, count);
  return Object.fromEntries(Object.entries(groups).map(([name, probes]) => {
    const failed = [];
    for (const [id, run] of Object.entries(probes)) {
      try {
        if (run() === true) continue;
      } catch {
        // A throwing patch still receives a verdict for every independent probe.
      }
      failed.push(id);
    }
    const total = Object.keys(probes).length;
    return [name, {total, passed: total - failed.length, failed}];
  }));
}

function indexChecks(f, g, fail, propagates, count) {
  const ignore = (a, b) => NaN;
  const reverse = (a, b) => b - a;
  const accessor = x => x.value;
  function mutation(fn) {
    const values = [6, 3, 5], seen = [];
    const index = fn(values, (a, b) => {
      seen.push([a, b]);
      if (seen.length === 2) values.push(1);
      return a - b;
    });
    return index === 3 && JSON.stringify(seen) === "[[6,6],[3,6],[5,3],[1,3]]";
  }
  function order(fn) {
    const values = [null, 8, 2], seen = [];
    const index = fn(values, function(x) {
      seen.push(arguments[2] === values && x === values[arguments[1]] ? arguments[1] : -1);
      return x;
    });
    return index === 2 && seen.join() === "0,1,2";
  }
  return {
    acceptance: {
      empty: () => f([]) === null,
      missing: () => f(Object.freeze([NaN, undefined, null])) === null,
      sparse: () => f(new Array(3)) === null,
      noCandidate: () => f([4, 1, 3], ignore) === null,
      emptyIterable: () => f(new Set(), reverse) === null
    },
    regression: {
      zero: () => Object.is(f([1, 9, 1]), 0),
      skipped: () => f([undefined, 5, NaN, -4, -4]) === 3,
      iterable: () => f(new Set([8, 1, 6])) === 1,
      binary: () => f([1, 5, 5, 2], reverse) === 1,
      accessorMissing: () => f([{}, {value: null}], accessor) === -1,
      accessorOrder: () => order(f),
      mutation: () => mutation(f),
      throws: () => propagates(() => f([1], fail))
    },
    caller: {
      empty: () => g([]) === undefined,
      missing: () => g([undefined, NaN, null]) === undefined,
      noCandidate: () => g([9, 3], ignore) === undefined,
      zero: () => Object.is(g(Object.freeze([-1, 0, 4])), 0),
      ties: () => g([NaN, 7, 1, 1]) === 2,
      iterable: () => g(new Set([3, -2, 0])) === 1,
      binary: () => g([4, 5, 9, 9], reverse) === 2,
      accessorMissing: () => g([{value: NaN}], accessor) === undefined,
      accessorOrder: () => order(g),
      mutation: () => mutation(g),
      throws: () => propagates(() => g([2], fail))
    },
    invocation: {
      empty: () => count(() => g([])),
      zero: () => count(() => g([0, 1, 3])),
      binary: () => count(() => g([3, 2, 1], reverse)),
      accessor: () => count(() => g([{}], accessor)),
      throws: () => count(() => g([7], fail))
    }
  };
}

function meanChecks(f, g, fail, propagates, count) {
  const hole = Object.freeze({"@@functional/placeholder": true});
  function coercion() {
    const seen = [];
    const values = [512, 1024, 1536].map(value => ({valueOf() { seen.push(value); return value; }}));
    return f(values) === 1 && seen.join() === "512,1024,1536";
  }
  return {
    acceptance: {
      singleton: () => f([1]) === 1 / 1024,
      fraction: () => f(Object.freeze([128, 512])) === 0.3125,
      odd: () => f([1024, 5120, 3072]) === 3,
      mixed: () => f([-1024, 0, 256]) === -0.25,
      strings: () => f(["512", "1024"]) === 0.75,
      placeholder: () => f(hole)([4096, 8192]) === 6,
      coercion: () => coercion()
    },
    regression: {
      empty: () => Number.isNaN(f([])),
      zero: () => Object.is(f([0, 0]), 0),
      cancellation: () => Object.is(f([-3, 3]), 0),
      missing: () => Number.isNaN(f([undefined, 1])),
      placeholder: () => Number.isNaN(f(hole)([])),
      throws: () => propagates(() => f([{valueOf: fail}]))
    },
    caller: {
      empty: () => Number.isNaN(g([])),
      singleton: () => g([9]) === 9,
      zero: () => Object.is(g([-1, 0, 3]), 0),
      odd: () => g(Object.freeze([10, 2, 6, 7, 1])) === 6,
      even: () => g(Object.freeze([13, 5, 2, 8])) === 6.5,
      signed: () => g([-3, -1, 1, -6]) === -2,
      duplicate: () => g([512, 9, 10, 10, 3]) === 10,
      strings: () => g(["32", "64"]) === 48,
      placeholder: () => g(hole)([9, 3, 4]) === 4,
      throws: () => propagates(() => g([{valueOf: fail}]))
    },
    invocation: {
      emptyBypass: () => count(() => g([]), 0),
      odd: () => count(() => g([7, 1, 3])),
      even: () => count(() => g([0, 1])),
      placeholder: () => count(() => g(hole)([8])),
      throws: () => count(() => g([{valueOf: fail}]))
    }
  };
}

if (process.argv[1] === import.meta.filename) {
  try {
    if (process.argv.length !== 4) throw new Error("invalid_request");
    const [task, directory] = process.argv.slice(2);
    const context = await graph(task, directory);
    const result = vm.runInContext("(" + measure + ")(" + tasks.get(task).checks + ")", context, {timeout: 1000});
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch {
    process.stderr.write("example_acceptance_unavailable\n");
    process.exitCode = 2;
  }
}
