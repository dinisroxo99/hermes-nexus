import test from "node:test";
import assert from "node:assert/strict";
import { buildStaticImportBrief } from "../src/lib/static-import-brief.js";
import { taskContextFixture } from "./helpers/task-context-fixture.js";

test("import briefs separate production consumers, test runners and declaration checks", (t) => {
  const f = taskContextFixture(t);
  f.write("index.js", "export default 0;");
  f.write("index.d.ts", "declare const n: number; export default n;");
  f.write("index.test-d.ts", "import n from './index.js';");
  f.write("test.js", "import n from './index.js';");
  f.write("src/worker.js", "import '../index.js';");
  f.write("tests/worker.test.js", "import '../src/worker.js';");
  const head = f.commit();
  const brief = (kind, target = "index.js") => buildStaticImportBrief(f.request.projectId, { target, kind }, f.options);
  const tests = brief("tests");
  assert.equal(tests.revision.commitSha, head);
  assert.equal(tests.coverage.incomplete, true);
  assert.equal(tests.coverage.excludedByRole, 1);
  assert.deepEqual(tests.items.map((item) => item.path), ["test.js", "tests/worker.test.js"]);
  assert.equal(tests.items[1].origin.minimumDistance, 2);
  assert.equal(tests.items[1].origin.witness.basis, "structural");
  assert.equal(tests.items[1].roleBasis, "heuristic");
  assert.deepEqual(brief("production").items.map((item) => item.path), ["src/worker.js"]);
  assert.deepEqual(brief("tests", "index.d.ts").items.map((item) => item.path), ["index.test-d.ts"]);
  assert.match(tests.text, /partial/);
  assert.doesNotMatch(tests.text, /src\/worker/);
  assert.deepEqual(tests, brief("tests"));
});

test("import briefs retain disclosure and provenance after byte trimming and revision changes", (t) => {
  const f = taskContextFixture(t);
  for (let i = 0; i < 12; i++) f.write(`src/consumer-${i}.ts`, "import './one.js';");
  f.commit();
  const input = { target: "src/one.ts", kind: "production", maxBytes: 256 };
  const read = () => buildStaticImportBrief(f.request.projectId, input, f.options);
  const first = read();
  assert.equal(first.coverage.truncated, true);
  assert.ok(Buffer.byteLength(first.text) <= 256);
  assert.match(first.text, /Truncated/);
  assert.ok(first.items.length > 0 && first.items.length < 12);
  for (const item of first.items) assert.ok(first.text.includes(JSON.stringify(item.path)));
  f.write("src/one.ts", "export class Changed {}");
  const second = read();
  assert.equal(second.revision.dirty, true);
  assert.notEqual(first.target.hash, second.target.hash);
  assert.notEqual(first.snapshotToken, second.snapshotToken);
});

test("the Impact byte cap cannot turn omitted test candidates into production modules", (t) => {
  const f = taskContextFixture(t);
  f.write("a.js", "export const a = 1;");
  for (let i = 0; i < 32; i++) {
    f.write("tests/" + "p".repeat(220) + "/" + i + ".test.js", "import '../../a.js';");
  }
  f.commit();
  const result = buildStaticImportBrief(f.request.projectId, { target: "a.js", kind: "production" }, f.options);
  assert.match(JSON.stringify(result.coverage.completeness), /output_byte_limit/);
  assert.equal(result.coverage.excludedByRole, 32);
  assert.deepEqual(result.items, []);
});

test("untrusted file names cannot add line separators or directional controls to an import brief", (t) => {
  const f = taskContextFixture(t);
  const path = "src/change\u2028\u2029\u202e.js";
  f.write(path, "import './plain.js';");
  f.write("src/plain.js", "export const a = 1;");
  f.commit();
  const result = buildStaticImportBrief(f.request.projectId, { target: "src/plain.js", kind: "production" }, f.options);
  assert.doesNotMatch(result.text, /[\u2028\u2029\u202e]/);
  assert.equal(JSON.parse(result.text.split("\n")[1]), path);
  assert.equal(result.items[0].path, path);
});

test("absent or unsupported targets cannot masquerade as an empty import brief", (t) => {
  const f = taskContextFixture(t);
  f.write("other.py", "def unrelated(): pass");
  f.commit();
  const read = (input) => buildStaticImportBrief(f.request.projectId, input, f.options);
  for (const extra of [{ worktree: { id: "other" } }, { paths: ["other.ts"] }]) {
    assert.throws(() => read({ target: "src/one.ts", kind: "tests", ...extra }), /invalid_static_import_brief/);
  }
  for (const target of ["src/missing.ts", "other.py"]) {
    assert.throws(() => read({ target, kind: "tests" }), /static_import_evidence_unavailable/);
  }
  for (const input of [{ kind: "unknown" }, { kind: "tests", maxBytes: 20 }, { kind: "tests", maxBytes: 8193 }]) {
    assert.throws(() => read({ ...input, target: "src/one.ts" }), /invalid_static_import_brief/);
  }
});
