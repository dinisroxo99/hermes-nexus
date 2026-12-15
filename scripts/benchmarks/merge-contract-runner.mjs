// Trusted, digest-pinned study only. VM contexts isolate state between trees.
// They do not provide a security boundary for arbitrary code.
import assert from "node:assert/strict";
import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import vm from "node:vm";

export function moduleSource(f, dir, tree, name) {
  assert.match(tree, /^[0-9a-f]{40}$/);
  assert.match(name, /^(?:src|source)\/(?:internal\/)?[a-zA-Z0-9_-]+\.js$/);
  const entry = f.git(["ls-tree", tree, "--", name], dir);
  const match = /^100644 blob ([0-9a-f]{40})\t(.+)$/.exec(entry);
  assert.equal(match?.[2], name, "Expected a regular module in the selected tree");
  const bytes = f.readBlob(match[1], dir);
  assert.ok(isUtf8(bytes) && !bytes.includes(0));
  const hash = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
  assert.equal(hash, match[1]);
  return bytes.toString("utf8");
}

function graph(context, read, trace) {
  const modules = new Map();
  function load(name) {
    if (!modules.has(name)) {
      assert.ok(modules.size < 96);
      modules.set(name, new vm.SourceTextModule(read(name), { context, identifier: name }));
    }
    return modules.get(name);
  }
  function link(specifier, parent) {
    assert.match(specifier, /^\.{1,2}\//, "Expected a relative import");
    const name = posix.join(posix.dirname(parent.identifier), specifier);
    assert.equal(name.split("/")[0], parent.identifier.split("/")[0], "Import left the source directory");
    trace?.edge(parent.identifier, name);
    return load(name);
  }
  return async (name) => {
    const mod = load(name);
    if (mod.status === "unlinked") await mod.link(link);
    if (mod.status !== "evaluated") await mod.evaluate({ timeout: 1000 });
    assert.equal(typeof mod.namespace.default, "function");
    return mod.namespace.default;
  };
}

export async function checkTree(f, dir, tree, suite) {
  const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  const bind = graph(context, (name) => moduleSource(f, dir, tree, name), suite.trace);
  const [api, caller] = suite.entries;
  context.api = await bind(api);
  if (caller) context.caller = await bind(caller);
  vm.runInContext("const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)", context);
  const results = {};
  if (suite.trace) await suite.trace.reset();
  for (const [name, expression] of Object.entries(suite.expressions)) {
    const value = vm.runInContext(expression, context, { timeout: 1000 });
    assert.equal(typeof value, "boolean", "Non-Boolean contract " + name);
    results[name] = value;
    if (suite.trace) await suite.trace.capture(name);
  }
  return { tree, results };
}

export function checkMerge(git) {
  assert.deepEqual(git.forward, git.reverse, "Merge directions disagree");
  const { exit, conflicts, tree } = git.forward;
  assert.ok(Array.isArray(conflicts));
  assert.equal(exit, Number(conflicts.length > 0));
  if (exit) assert.equal(tree, null);
  else assert.match(tree, /^[0-9a-f]{40}$/);
  return exit === 0;
}

export async function runContracts(f, { git, final }, drafts, { revision, suite, paths }) {
  assert.deepEqual([drafts.left, drafts.right], [git.left, git.right]);
  const { dir, other, left, right } = drafts;
  const tree = (ref, cwd) => f.git(["rev-parse", ref + "^{tree}"], cwd);
  for (const [index, commit] of [left, right].entries()) {
    const receipt = final.observed[index];
    assert.deepEqual([receipt.parent, receipt.commit], [revision, commit]);
    const expected = suite.entries[index] ?? suite.entries[0];
    const required = paths?.[index] ?? [expected];
    assert.ok(required.includes(expected));
    assert.deepEqual(receipt.files.map((file) => file.path), required);
  }
  if (!checkMerge(git)) return null;
  assert.equal(f.git(["write-tree"], other), git.forward.tree);
  assert.equal(f.git(["write-tree"], dir), git.reverse.tree);
  return {
    base: await checkTree(f, f.repo, tree(revision, f.repo), suite),
    left: await checkTree(f, other, tree(left, other), suite),
    right: await checkTree(f, dir, tree(right, dir), suite),
    forward: await checkTree(f, other, git.forward.tree, suite),
    reverse: await checkTree(f, dir, git.reverse.tree, suite)
  };
}
