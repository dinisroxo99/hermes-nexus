import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/benchmarks/cross-sweep.mjs", import.meta.url));
const manifest = new URL("../scripts/benchmarks/cross-cases.json", import.meta.url);
const cases = JSON.parse(fs.readFileSync(manifest, "utf8")).projects.flatMap(p => p.cases);

function fixture(t, id) {
  const task = cases.find(entry => entry.id === id);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-sweep-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(file, code) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, code);
  }
  return (provider, caller, name = id) => {
    write(task.target, provider);
    write(task.caller, caller);
    const args = ["--experimental-vm-modules", "--no-warnings", "--max-old-space-size=96", script, name, root];
    return spawnSync(process.execPath, args, { timeout: 10_000, encoding: "utf8" });
  };
}

function verify(result, total, failure) {
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.total, total);
  assert.equal(report.passed + report.failed.length, report.total);
  assert.equal(new Set(report.failed).size, report.failed.length);
  if (failure) assert.ok(report.failed.includes(failure), JSON.stringify(report.failed));
  else assert.deepEqual(report.failed, []);
}

test("the sensitivity sweep counts larger inputs and checks buckets just above powers of two", t => {
  const run = fixture(t, "d3-count");
  const count = expression => `
    export default (values, fn = v => v) => {
      const count = Array.from(values).map(fn).filter(v => v != null && !Number.isNaN(+v)).length;
      return ${expression};
    };`;
  const buckets = `
    import count from "../count.js";
    export default values => Math.max(1, Math.ceil(Math.log(count(values) || 1) / Math.LN2) + 1);`;
  verify(run(count("count || undefined"), buckets), 198);
  const mutant = run(count("count % 9 || undefined"), buckets);
  verify(mutant, 198, "count/array/9");
  verify(mutant, 198, "thresholdSturges/iterator/9");
});

test("superset processes truthy completion flags and subset returns strict booleans", t => {
  const run = fixture(t, "d3-superset");
  const superset = missing => `
    export default (xs, ys) => {
      const it = xs[Symbol.iterator](), seen = new Set();
      for (const y of ys) {
        while (!seen.has(y)) {
          const { value, done } = it.next();
          if (done) return ${missing};
          seen.add(value);
        }
      }
      return true;
    };`;
  const subset = call => `import covers from "./superset.js"; export default (xs, ys) => ${call};`;
  verify(run(superset("null"), subset("!!covers(ys, xs)")), 520);
  verify(run(superset("done === true ? null : false"), subset("!!covers(ys, xs)")), 520, "superset/done/0");
  verify(run(superset("null"), subset("covers(ys, xs)")), 520, "subset/sets/0/1");
});

const curry = "const curry = fn => function op(...args) { return args.length < fn.length ? op.bind(null, ...args) : " +
  "fn(...args); };";

test("adjust covers singleton out-of-range indices and update checks original identity", t => {
  const run = fixture(t, "ramda-adjust");
  const adjust = invalid => `
    ${curry}
    export default curry((idx, fn, list) => {
      const pos = idx < 0 ? idx + list.length : idx;
      if (pos < 0 || pos >= list.length) return ${invalid};
      return list.map((v, i) => i === pos ? fn(v) : v);
    });`;
  const update = fallback => `
    import adjust from "./adjust.js";
    ${curry}
    export default curry((idx, x, list) => adjust(idx, () => x, list) ?? ${fallback});`;
  verify(run(adjust("null"), update("list")), 494);
  verify(run(adjust("idx === 1 ? list : null"), update("list")), 494, "adjust/1/1");
  verify(run(adjust("null"), update("[...list]")), 494, "update/1/1");
});

test("takeLast sweeps overflows beyond a single extra item and drop handles negative offsets", t => {
  const run = fixture(t, "ramda-drop");
  const drop = offset => `${curry} export default curry((n, xs) => xs.slice(${offset}));`;
  const suffix = offset => `
    import drop from "./drop.js";
    ${curry}
    export default curry((n, xs) => {const size = xs.length; return drop(${offset}, xs);});`;
  const next = suffix("n < 0 ? 0 : Math.max(0, size - n)");
  verify(run(drop("n"), next), 988);
  verify(run(drop("Math.max(0, n)"), next), 988, "drop/string/3/-2");
  const offByOne = run(drop("n"), suffix("n < 0 ? 0 : size < n ? size - n + 1 : size - n"));
  verify(offByOne, 988, "takeLast/array/3/5");
  verify(offByOne, 988, "takeLast/string/3/5");
});

test("the sensitivity sweep requires a direct bounded import and a supported task", t => {
  const run = fixture(t, "d3-count");
  const count = "export default values => values.length;";
  const caller = "import count from '../count.js'; export default values => count(values);";
  for (const result of [
    run(count, "export default () => 1;"),
    run("import fs from 'node:fs'; " + count, caller),
    run(count, "import './unlisted.js'; " + caller),
    run(count, caller.replace("../count.js", "./../count.js")),
    run(count, caller, "constructor"),
    run("export default null;", caller)
  ]) {
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "cross_sweep_unavailable");
  }
});
