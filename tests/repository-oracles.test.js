import test from "node:test";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gitFixture } from "./helpers/git-fixture.js";

test("independent oracle follows static requests through cycles without executing modules", () => {
  const script = new URL("../scripts/benchmarks/verify-repository-cases.mjs", import.meta.url);
  const check = `
    import assert from "node:assert/strict";
    import { consumers, expectedPaths } from ${JSON.stringify(script.href)};
    const files = new Map([
      ["index.js", "throw Error('must never execute');"],
      ["index.d.ts", "export declare const limit: number;"],
      ["test.js", "import './index.js'; import './other.js';"],
      ["other.js", "import './test.js';"],
      ["index.test-d.ts", "import {limit} from './index.js'; const n: number = limit;"],
      ["dynamic.js", "import('./index.js');"],
      ["mention.js", "// import './index.js';"]
    ]);
    const graph = consumers(files);
    assert.deepEqual(expectedPaths(graph, "index.js", () => true), ["other.js", "test.js"]);
    assert.deepEqual(expectedPaths(graph, "index.js", (name) => name === "other.js"), ["other.js"]);
    assert.deepEqual(expectedPaths(graph, "test.js", () => true), ["other.js"]);
    assert.deepEqual(expectedPaths(graph, "index.d.ts", () => true), ["index.test-d.ts"]);
    assert.throws(() => expectedPaths(graph, "missing.js", () => true), /unknown_target/);
    files.set("broken.js", "import './missing.js';");
    assert.throws(() => consumers(files), /unresolved_local_request/);
  `;
  execFileSync(process.execPath, ["--experimental-vm-modules", "--input-type=module", "-e", check], {
    stdio: "pipe", timeout: 15_000
  });
});

test("the oracle CLI checks both manifests against pinned blobs and rejects a changed expected set", (t) => {
  const f = gitFixture(t, { committed: false });
  f.write("index.js", "export const limit = 1;");
  f.write("test.js", "import './index.js';");
  f.write("src/consumer.js", "import '../index.js';");
  f.write("tests/check.test.js", "import '../src/consumer.js';");
  const revision = f.commit();
  f.write("index.js", "unparseable worktree edit");
  const script = path.join(f.root, "verify-repository-cases.mjs");
  fs.copyFileSync(new URL("../scripts/benchmarks/verify-repository-cases.mjs", import.meta.url), script);
  const target = "index.js";
  const production = { id: "one", kind: "production", target, expected: ["src/consumer.js"] };
  const runner = { id: "two", kind: "tests", target, expected: ["test.js"] };
  const check = { id: "three", kind: "tests", target, expected: ["tests/check.test.js"] };
  const projects = [
    { id: "hermes-nexus", revision, cases: [production] }, { id: "p-limit", revision, cases: [runner] }
  ];
  f.write("repository-cases.json", JSON.stringify({ projects }), f.root);
  const extension = { project: "hermes-nexus", revision, cases: [check] };
  const run = () => execFileSync(process.execPath, ["--experimental-vm-modules", script, f.repo, f.repo], {
    stdio: "pipe", timeout: 15_000, encoding: "utf8"
  });
  f.write("repository-extension.json", JSON.stringify(extension), f.root);
  assert.deepEqual(JSON.parse(run()).map((p) => p.matched), [2, 1]);
  check.expected = [];
  f.write("repository-extension.json", JSON.stringify(extension), f.root);
  assert.throws(run, /oracle_mismatch: three/);
  extension.revision = "0".repeat(40);
  f.write("repository-extension.json", JSON.stringify(extension), f.root);
  assert.throws(run, /unbound_oracle_project/);
});
