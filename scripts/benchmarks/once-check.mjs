// Keep the published format-calibration oracle intact. Count the direct call in a separate graph.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const subjects = {
  "d3-transpose": {
    files: ["src/transpose.js", "src/zip.js", "src/min.js"],
    probes: { empty: "g()", single: "g([1])", uneven: "g([1, 2], [3])", zeroColumns: "g([])" }
  },
  "ramda-isnil": {
    files: ["source/isNil.js", "source/isNotNil.js", "source/internal/_curry1.js", "source/internal/_isPlaceholder.js"],
    probes: { empty: "g('')", nullish: "g(null)", number: "g(0)", partial: "g()('abc')" }
  }
};

async function count(work, subject) {
  const [provider, caller] = subject.files;
  const root = fs.realpathSync(work);
  const context = vm.createContext(Object.create(null), {codeGeneration: {strings: false, wasm: false}});
  const modules = new Map();
  function load(name) {
    if (!subject.files.includes(name)) throw new Error("invalid_dependency");
    if (modules.has(name)) return modules.get(name);
    const file = path.join(root, name);
    if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid_source");
    const mod = new vm.SourceTextModule(fs.readFileSync(file, "utf8"), {context, identifier: name});
    modules.set(name, mod);
    return mod;
  }
  const proxy = new vm.SourceTextModule(
    "import original from './" + path.posix.basename(provider) + "'; " +
    "export default function(...args) { calls++; return original(...args); }",
    {context, identifier: path.posix.join(path.posix.dirname(provider), "counter.js")}
  );
  const consumer = load(caller);
  let linked = false;
  await consumer.link((specifier, from) => {
    const name = path.posix.join(path.posix.dirname(from.identifier), specifier);
    if (from === consumer && name === provider) {
      linked = true;
      return proxy;
    }
    return load(name);
  });
  if (!linked) throw new Error("missing_relationship");
  await consumer.evaluate({timeout: 1000});
  context.g = consumer.namespace.default;
  const failed = [];
  for (const [id, probe] of Object.entries(subject.probes)) {
    context.calls = 0;
    vm.runInContext("try { " + probe + "; } catch {}", context, {timeout: 500});
    if (context.calls !== 1) failed.push(id);
  }
  const total = Object.keys(subject.probes).length;
  return {total, passed: total - failed.length, failed};
}

try {
  const [task, work] = process.argv.slice(2);
  if (!Object.hasOwn(subjects, task) || !work || process.argv.length !== 4) throw new Error("invalid_request");
  const script = fileURLToPath(new URL("./calibration-acceptance.mjs", import.meta.url));
  const options = ["--no-warnings", "--experimental-vm-modules", "--max-old-space-size=96"];
  const data = execFileSync(process.execPath, [...options, script, task, work], {timeout: 8000, stdio: "pipe"});
  const result = {...JSON.parse(data), invocation: await count(work, subjects[task])};
  process.stdout.write(JSON.stringify(result) + "\n");
} catch {
  process.stderr.write("once_check_unavailable\n");
  process.exitCode = 2;
}
