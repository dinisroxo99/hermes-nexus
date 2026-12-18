import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  A_REL,
  B_REL,
  applyIdPatternDelta,
  extractDocumentedMachineIdRegex,
  extractIdPattern,
  produceStrongDirectCouplingWitness
} from "../src/lib/direct-coupling-producer.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const witnessPath = path.join(root, "tests/fixtures/track-b-strong-direct-coupling-witness.json");

function git(args) {
  return execFileSync("git", ["--no-replace-objects", ...args], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
}

function revisionBlob(revision, rel) {
  const ref = `${revision}:${rel}`;
  try {
    const oid = git(["rev-parse", "--verify", ref]).toString().trim();
    return { oid, bytes: git(["cat-file", "blob", oid]) };
  } catch (cause) {
    throw new Error(`Revision blob unavailable: ${ref}`, { cause });
  }
}

function readWitness() {
  return JSON.parse(fs.readFileSync(witnessPath, "utf8"));
}

function verifyHistoricalBinding({ revision, contentHashes }) {
  assert.match(revision, /^[a-f0-9]{40}$/, "Historical witness must name a full commit SHA");
  let resolved;
  try {
    resolved = git(["rev-parse", "--verify", `${revision}^{commit}`]).toString().trim();
  } catch (cause) {
    throw new Error(`Historical witness revision unavailable: ${revision}`, { cause });
  }
  assert.equal(resolved, revision, "Historical witness revision must be the commit itself");
  for (const [part, rel] of [["A", A_REL], ["B", B_REL], ["authority", B_REL]]) {
    const { artifactPath, headBlob, sha256, hashIsRevisionBytes } = contentHashes[part];
    assert.equal(artifactPath, rel, `${part} artifact path`);
    assert.equal(hashIsRevisionBytes, true, `${part} must bind revision bytes`);
    const { oid, bytes } = revisionBlob(revision, rel);
    assert.equal(oid, headBlob, `${part} Git blob at ${revision}:${rel}`);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256, `${part} SHA-256 at ${revision}:${rel}`);
  }
}

function headRuleInputs() {
  const head = git(["rev-parse", "--verify", "HEAD"]).toString().trim();
  return {
    parser: revisionBlob(head, A_REL).bytes.toString("utf8"),
    doc: revisionBlob(head, B_REL).bytes.toString("utf8")
  };
}

function assertMachineIdRule(parser, doc) {
  const documented = extractDocumentedMachineIdRegex(doc).regex;
  assert.equal(extractIdPattern(parser).regex, documented, "Machine-ID regex differs between parser and document");
  return documented;
}

test("HEAD blobs agree on the machine-id rule and the A-only class edit breaks it", () => {
  const { parser, doc } = headRuleInputs();
  const documented = assertMachineIdRule(parser, doc);
  const delta = applyIdPatternDelta(parser);
  assert.equal(extractIdPattern(delta.source).regex, delta.after);
  assert.notEqual(delta.after, documented);
  assert.equal(new RegExp(delta.before).test("a_b"), false);
  assert.equal(new RegExp(delta.after).test("a_b"), true);
  assert.equal(new RegExp(documented).test("a_b"), false);
});

test("machine-id equality detects a change to the documented regex", () => {
  const { parser, doc } = headRuleInputs();
  const { before, after } = applyIdPatternDelta(parser);
  const changedDoc = doc.replace(`\n\`\`\`txt\n${before}\n\`\`\``, `\n\`\`\`txt\n${after}\n\`\`\``);
  assert.equal(extractDocumentedMachineIdRegex(changedDoc).regex, after);
  assert.throws(() => assertMachineIdRule(parser, changedDoc), {
    code: "ERR_ASSERTION",
    message: /^Machine-ID regex differs between parser and document/
  });
});

test("producer rejects an observation that disagrees with git HEAD", () => {
  assert.throws(() => produceStrongDirectCouplingWitness(root, {
    projectId: "not-from-disk",
    repositoryIdentity: "a".repeat(64),
    worktreeId: "b".repeat(64),
    pack: {
      projectId: "not-from-disk",
      repositoryIdentity: "a".repeat(64),
      worktreeId: "b".repeat(64),
      branch: "nope",
      commitSha: "c".repeat(40),
      dirty: true,
      httpStatus: 200,
      hasRepositoryIdField: false
    },
    git: { head: "c".repeat(40), branch: "nope" }
  }), /does not match/);
});

test("producer refuses A worktree bytes that differ from the HEAD blob", (t) => {
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), "track-b-worktree-"));
  t.after(() => fs.rmSync(checkout, { recursive: true, force: true }));
  const gitDir = git(["rev-parse", "--absolute-git-dir"]).toString().trim();
  fs.writeFileSync(path.join(checkout, ".git"), `gitdir: ${gitDir}\n`);
  const head = git(["rev-parse", "HEAD"]).toString().trim();
  const branch = git(["branch", "--show-current"]).toString().trim();
  for (const rel of [A_REL, B_REL]) {
    const file = path.join(checkout, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, revisionBlob(head, rel).bytes);
  }

  const ids = { projectId: "track-b-test", repositoryIdentity: "a".repeat(64), worktreeId: "b".repeat(64) };
  const observation = {
    ...ids,
    pack: {
      ...ids, branch: branch || "detached", commitSha: head, dirty: true, httpStatus: 200, hasRepositoryIdField: false
    },
    git: { head, branch }
  };
  const control = produceStrongDirectCouplingWitness(checkout, observation);
  assert.equal(control.binding.contentHashes.A.worktreeBytesMatchHeadBlob, true);
  fs.appendFileSync(path.join(checkout, A_REL), "\n");
  assert.throws(() => produceStrongDirectCouplingWitness(checkout, observation),
    /A worktree bytes are not the HEAD blob; refusing to bind A/);
});

test("historical witness binds A, B and authority to its revision and shows the one-sided violation", () => {
  const witness = readWitness();
  verifyHistoricalBinding(witness.binding);
  assert.equal(witness.binding.packCommitSha, witness.binding.revision);
  assert.equal(witness.proposedSourceDelta.boundToRevision, witness.binding.revision);
  assert.equal(Object.hasOwn(witness.binding, "repositoryId"), false);
  assert.match(witness.binding.repositoryIdentity, /^[a-f0-9]{64}$/);
  assert.equal(Object.hasOwn(witness.binding.howObserved, "repositoryId"), false);
  assert.equal(witness.proposedSourceDelta.boundToContentSha256, witness.binding.contentHashes.A.sha256);
  assert.equal(witness.initialSatisfaction.satisfied, true);
  assert.equal(witness.initialSatisfaction.equal, true);
  assert.equal(witness.oneSidedViolation.shown, true);
  assert.equal(witness.oneSidedViolation.equalAfter, false);
  assert.equal(witness.oneSidedViolation.bChanged, false);
  assert.equal(witness.coverage.unresolvedOrOmitted.requiredPartsUnresolved.length, 0);
  assert.equal(witness.coverage.unresolvedOrOmitted.requiredPartsOmitted.length, 0);
  assert.equal(witness.pair.direction, "A_to_B");
  assert.equal(witness.binding.branchesMatch, true);
  assert.equal(witness.binding.contentHashes.A.worktreeBytesMatchHeadBlob, true);
  assert.equal(witness.binding.contentHashes.B.machineIdLocusMatchesHeadBlob, true);
});

test("historical binding fails without the named revision or its blobs", () => {
  const { binding } = readWitness();
  const missing = "0".repeat(40);
  assert.throws(() => verifyHistoricalBinding({ ...binding, revision: missing }), {
    message: `Historical witness revision unavailable: ${missing}`
  });
  const firstCommit = git(["rev-list", "--max-parents=0", binding.revision]).toString().trim();
  assert.throws(() => verifyHistoricalBinding({ ...binding, revision: firstCommit }), {
    message: `Revision blob unavailable: ${firstCommit}:${A_REL}`
  });
});

test("historical binding rejects a divergent blob id or SHA-256", () => {
  const { binding } = readWitness();
  binding.contentHashes.B.headBlob = "0".repeat(40);
  assert.throws(() => verifyHistoricalBinding(binding), { code: "ERR_ASSERTION", message: /^B Git blob at / });

  const { binding: wrongDigest } = readWitness();
  wrongDigest.contentHashes.authority.sha256 = "0".repeat(64);
  assert.throws(() => verifyHistoricalBinding(wrongDigest), { code: "ERR_ASSERTION", message: /^authority SHA-256 at / });
});
