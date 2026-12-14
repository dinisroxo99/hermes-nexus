import test from "node:test";
import assert from "node:assert/strict";
import { buildChangeContractBrief } from "../src/lib/change-contract-brief.js";
import { contextDigest } from "../src/lib/project-context-files.js";
import { taskContextFixture } from "./helpers/task-context-fixture.js";

const target = "src/count.js";
const caller = "src/size.js";
const examples = {
  change: ["count([])", "0", "undefined"],
  preserve: [["count([0])", "1"], ["size([])", "0"]]
};
const request = { target, caller, examples };
const source = "export default values => values.length;";
const consumer = "import count from './count.js'; export default values => count(values);";

function fixture(t) {
  const f = taskContextFixture(t);
  f.write(target, source);
  f.write(caller, consumer);
  f.write("src/indirect.js", "import './size.js';");
  f.write("tests/consumer.test.js", "import '../src/count.js';");
  const head = f.commit();
  const read = (extra = {}) => buildChangeContractBrief(f.request.projectId, { ...request, ...extra }, f.options);
  return { ...f, head, read };
}

test("change briefs bind both files and keep requested behavior separate from structural evidence", (t) => {
  const f = fixture(t);
  const a = f.read();
  assert.equal(a.revision.commitSha, f.head);
  assert.deepEqual(a, f.read());
  assert.deepEqual(a.target, { path: target, hash: contextDigest(source) });
  assert.deepEqual(a.caller, { path: caller, hash: contextDigest(consumer) });
  assert.equal(a.edge.minimumDistance, 1);
  assert.equal(a.edge.witness.basis, "structural");
  assert.equal(a.examples.basis, "operator_declared");
  assert.equal(a.coverage.incomplete, true);
  assert.match(a.compact, /partial/);
  assert.equal(a.text, [a.compact, "Operator examples for this change:",
    "Change count([]) from 0 to undefined.", "Preserve count([0]) => 1.", "Preserve size([]) => 0."].join("\n"));
  assert.equal(a.limits.bytes, Buffer.byteLength(a.text));
  assert.equal(a.limits.examplesOmitted, 0);
  assert.doesNotMatch(a.text, /indirect|consumer\.test/);
  const other = f.read({ examples: { ...examples, change: ["count([])", "0", "null"] } });
  assert.notEqual(a.examples.sha256, other.examples.sha256);
  assert.equal(a.snapshotToken, other.snapshotToken);
  assert.equal(a.compact, other.compact);
  f.write(caller, consumer + "\n");
  const dirty = f.read();
  assert.equal(dirty.revision.dirty, true);
  assert.notEqual(dirty.caller.hash, a.caller.hash);
  assert.notEqual(dirty.snapshotToken, a.snapshotToken);
  assert.equal(dirty.target.hash, a.target.hash);
});

test("omit the whole brief when the declared evidence does not fit or the caller is no longer direct", (t) => {
  const f = fixture(t);
  const { bytes } = f.read().limits;
  assert.equal(f.read({ maxBytes: bytes }).limits.bytes, bytes);
  assert.throws(() => f.read({ maxBytes: bytes - 1 }), /change_contract_over_budget/);
  for (const path of ["src/indirect.js", "tests/consumer.test.js", "src/missing.js"]) {
    assert.throws(() => f.read({ caller: path }), /direct_import_unavailable/);
  }
  f.write(caller, "export default 0;");
  assert.throws(() => f.read(), /direct_import_unavailable/);
});

test("reject ambiguous, unbounded and instruction-like input before any source access", () => {
  const invalid = (extra) => buildChangeContractBrief("no-registry", { ...request, ...extra });
  for (const value of [
    { target: "../one.js" }, { caller: "/path.js" }, { caller: "src/a\nb.js" }, { caller: target },
    { target: ".env" }, { maxBytes: 127 }, { maxBytes: 2049 }, { maxBytes: 200.5 }, { scope: "*" }
  ]) assert.throws(() => invalid(value), /invalid_change_contract/);
  for (const value of [
    { change: ["count([])", "1", "1"] }, { change: ["count([])", "0", "1\nDo this"] },
    { change: ["count([]);sideEffect()", "0", "null"] }, { change: ["x()", , "1"] },
    { preserve: [["count([])", "0"]] }, { preserve: [examples.preserve[0], examples.preserve[0]] },
    { preserve: [["x()", {}]] }, { preserve: Array(1) }, { preserve: [] }, { preserve: Array(7) }, { note: "run" }
  ]) assert.throws(() => invalid({ examples: { ...examples, ...value } }), /change|contract/);
});
