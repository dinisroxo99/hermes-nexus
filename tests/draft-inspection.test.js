import assert from "node:assert/strict";
import test from "node:test";
import { draftDecision, inspectDrafts, observeDraft } from "../scripts/benchmarks/draft-inspection.mjs";
import { compareProposals } from "../scripts/benchmarks/edit-range-comparison.mjs";
import { gitFixture } from "./helpers/git-fixture.js";

const path = "src/common.js";
const extra = "src/other.js";
const original = "const café = 1;\nconst middle = 2;\nconst last = 3;\n";
const head = original.replace("1", "4");
const tail = original.replace("3", "5");
const hint = { kind: "shared_declared_paths", declaredOnly: true, revalidationRequired: true,
  paths: [{ path }], totalPaths: 1, truncated: false };
const advisory = { http: 200, status: "not_evaluated", severity: null, overlaps: [],
  recommendedAction: "reobserve", sharedPathAdvisory: hint };

function fixture(t) {
  const f = gitFixture(t);
  f.write(path, original);
  f.write(extra, original);
  const revision = f.commit();
  function write(entries) {
    f.git(["switch", "--detach", revision]);
    for (const [file, content] of entries) f.write(file, content);
    return observeDraft(f, f.repo, f.commit());
  }
  function plan(file, content) {
    const files = [{ path: file, original, content }];
    return { repository: "fixture", revision, paths: [file], originals: new Map([[file, original]]),
      proposal: { revision, complete: true, files } };
  }
  return { f, plan, write };
}

test("immutable Git blobs detect late changes to separated and identical proposals at the same path", (t) => {
  const { write, plan } = fixture(t);
  const a = write([[path, head]]);
  const moved = write([[path, original.replace("1", "9")]]);
  for (const other of [head, tail]) {
    const inputs = [plan(path, head), plan(path, other)];
    const proposal = compareProposals(...inputs);
    const first = inspectDrafts(inputs, [a, write([[path, other]])]);
    assert.equal(first.state, "matched");
    assert.deepEqual(draftDecision(advisory, proposal, first), { paths: true, initial: false, review: false });
    const final = inspectDrafts(inputs, [a, moved]);
    assert.equal(final.state, "recheck");
    assert.deepEqual(final.right, { state: "content_changed", changed: [path] });
    assert.equal(draftDecision(advisory, proposal, final).review, true);
    assert.equal(first.state, "matched");
  }
});

test("an omitted path needs two observed changes, including when both declarations omit it", (t) => {
  const { write, plan } = fixture(t);
  const a = write([[extra, head], [path, head]]);
  const b = write([[path, tail]]);
  const hidden = plan(extra, head);
  const inputs = [hidden, plan(path, tail)];
  const inspection = inspectDrafts(inputs, [a, b]);
  assert.deepEqual(inspection.left, { state: "paths_changed", added: [path], omitted: [] });
  assert.deepEqual(inspection.newShared, [path]);
  assert.deepEqual(draftDecision({}, compareProposals(...inputs), inspection),
    { paths: false, initial: false, review: true });
  assert.deepEqual(inspectDrafts([hidden, hidden], [a, b]).newShared, [path]);
  const unrelated = inspectDrafts(inputs, [b, write([[extra, tail]])]);
  assert.deepEqual(unrelated.newShared, []);
  assert.equal(draftDecision({}, compareProposals(...inputs), unrelated).review, false);
});

test("stale, unavailable or incompatible drafts restore advice and never create a new alert", (t) => {
  const { f, write, plan } = fixture(t);
  const a = write([[path, head]]);
  f.write(extra, tail);
  const stale = observeDraft(f, f.repo, f.commit());
  const inputs = [plan(path, head), plan(path, tail)];
  const proposal = compareProposals(...inputs);
  for (const drafts of [[a, null], [stale, a], [null, null]]) {
    const state = inspectDrafts(inputs, drafts);
    assert.equal(state.state, "unavailable");
    assert.deepEqual(state.newShared, []);
    assert.equal(draftDecision(advisory, proposal, state).review, true);
    assert.equal(draftDecision({}, proposal, state).review, false);
  }
  inputs[0].repository = "different";
  assert.equal(inspectDrafts(inputs, [a, a]).state, "unavailable");
});

test("the observer refuses unexpected parentage, unsafe paths and unsupported changes", (t) => {
  const { f, write } = fixture(t);
  assert.equal(write([["src/new.js", head]]), null);
  const sha = "a".repeat(40);
  const parent = "b".repeat(40);
  const entry = ":100644 100644 " + sha + " " + parent + " M\0";
  const fake = (raw) => ({ git: (args) => args[0] === "rev-list" ? sha + " " + parent : raw });
  for (const raw of ["", entry + path, entry + ".env\0", entry + "../x\0",
    (entry + path + "\0").repeat(2), entry.replace("100644", "120000") + path + "\0"]) {
    assert.equal(observeDraft(fake(raw), ".", sha), null);
  }
  assert.equal(observeDraft({ git: () => sha + " " + parent + " " + parent }, ".", sha), null);
  assert.equal(observeDraft({ git: () => assert.fail() }, ".", "--invalid"), null);
  assert.throws(() => observeDraft({ git() { throw new Error("offline"); } }, ".", sha), /offline/);
});
