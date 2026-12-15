import assert from "node:assert/strict";
import test from "node:test";
import { createDrafts } from "../scripts/benchmarks/conflict-git.mjs";
import { inspectDrafts, observeDraft } from "../scripts/benchmarks/draft-inspection.mjs";
import { inspectFinalRanges } from "../scripts/benchmarks/inspect-final-ranges.mjs";
import { gitFixture } from "./helpers/git-fixture.js";

const path = "src/file.js";
const original = "const café = 1;\nconst y = 2;\nconst z = 3;\n";

function fixture(t, extra = []) {
  const f = gitFixture(t);
  const files = [[path, original.replace("1", "4"), original.replace("3", "5")], ...extra];
  for (const [file] of files) f.write(file, original);
  const revision = f.commit();
  f.git(["branch", "codex/base"]);
  const side = (title, i) => ({
    title, paths: files.map(([file]) => file).sort(),
    changes: files.map((entry) => ({ path: entry[0], original, content: entry[i] }))
  });
  const drafts = createDrafts(f, { id: "pair", left: side("left", 1), right: side("right", 2) });
  const observed = [observeDraft(f, drafts.dir, drafts.left), observeDraft(f, drafts.dir, drafts.right)];
  const request = { revision, repository: "fixture", paths: ["declared.js"] };
  const inspection = inspectDrafts([request, request], observed);
  const final = { observed, inspection, forward: { review: true }, reverse: { review: true } };
  const input = { expected: [revision, revision], final, serialize: false };
  return { f, drafts, input };
}

function retained(result, state) {
  assert.equal(result.state, state);
  assert.deepEqual(result.forward, { control: true, envelope: true, hunks: true });
  assert.deepEqual(result.reverse, result.forward);
}

test("actual UTF-8 bytes and the EOF newline bind both checkout revisions to the observed changes", (t) => {
  const { f, drafts, input } = fixture(t);
  const output = inspectFinalRanges(f, drafts, input);
  assert.equal(output.state, "verified");
  assert.deepEqual(output.files, [{ path, relation: "separated", left: [[0, 1]], right: [[2, 3]] }]);
  assert.equal(output.forward.hunks, false);
  const corrupted = { ...f, readBlob(oid, dir) {
    const bytes = f.readBlob(oid, dir);
    bytes[0] ^= 1;
    return bytes;
  } };
  retained(inspectFinalRanges(corrupted, drafts, input), "unsupported");
  for (const field of ["before", "after", "path"]) {
    const forged = structuredClone(input);
    forged.final.observed[1].files[0][field] = "a".repeat(40);
    retained(inspectFinalRanges(f, drafts, forged), "binding_changed");
  }
  input.final.observed[0].commit = drafts.right;
  retained(inspectFinalRanges(f, drafts, input), "binding_changed");
});

test("one competing file prevents reducing the review of a whole multi-file pair", (t) => {
  const other = ["src/other.js", original.replace("2", "7"), original.replace("2", "8")];
  const { f, drafts, input } = fixture(t, [other]);
  const result = inspectFinalRanges(f, drafts, input);
  retained(result, "verified");
  assert.deepEqual(result.files.map((file) => file.relation), ["separated", "contact"]);
});

test("a checkout moving during the last blob read discards all intervals", (t) => {
  const { f, drafts, input } = fixture(t);
  let reads = 0;
  const moving = { ...f, readBlob(oid, dir) {
    const blob = f.readBlob(oid, dir);
    if (++reads === 3) f.git(["switch", "--detach", "HEAD^"], drafts.other);
    return blob;
  } };
  const result = inspectFinalRanges(moving, drafts, input);
  retained(result, "binding_changed");
  assert.deepEqual(result.files, []);
  assert.equal(reads, 3);
});

test("missing or failed reads, oversized files and non-text data cannot reduce priority", (t) => {
  const { f, drafts, input } = fixture(t);
  const fail = () => { throw new Error("sensitive checkout information"); };
  for (const reader of [{ git: fail }, { readBlob: fail },
    { git: (args, dir) => args[0] === "cat-file" ? fail() : f.git(args, dir) }]) {
    const result = inspectFinalRanges({ ...f, ...reader }, drafts, input);
    retained(result, "read_failed");
    assert.equal(JSON.stringify(result).includes("sensitive"), false);
  }
  for (const byte of [0, 255]) {
    const bad = { ...f, readBlob(oid, dir) { return f.readBlob(oid, dir).fill(byte); } };
    retained(inspectFinalRanges(bad, drafts, input), "unsupported");
  }
  const huge = { ...f, git: (args, dir) => args[0] === "cat-file" ? "9999999" : f.git(args, dir), readBlob: fail };
  retained(inspectFinalRanges(huge, drafts, input), "unsupported");
  retained(inspectFinalRanges({}, drafts, { ...input, serialize: true }), "serialization");
  input.expected[0] = "d".repeat(40);
  retained(inspectFinalRanges({}, drafts, input), "unavailable");
});
