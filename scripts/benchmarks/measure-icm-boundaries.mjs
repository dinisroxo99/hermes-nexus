import assert from "node:assert/strict";
import { execFile, execFileSync, fork } from "node:child_process";
import { createHash } from "node:crypto";
import { on, once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { devNull } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { distribution } from "./timing-statistics.mjs";

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = realpathSync(join(dirname(SCRIPT), "../.."));
const POSITIVE = "b299cc822d4b2a000381fd3ec67e1e429c1bf541";
const NEGATIVE = "ea5fb2d624ac29af313d54fbff3ff0ad78f0f65e";
const TASK_OID = "31790f960695bfa34027e1e6f836655315ef2890";
const GRANTED_PATHS = ["coordenacao/tarefas/", "docs/workflows/icm/02-plano/CONTEXT.md",
  "docs/project-intelligence/03_TARGET_ARCHITECTURE.md"];
const GIT_CASES = ["git-positive", "git-negative", "git-access-changed"];
const CONTEXT_CASES = ["context-with-icm", "context-without-icm", "context-source-changed"];
const PAIRS = 30;
const PROJECT = { projectId: "PrJ_IcmBaseline", name: "fixture", rootId: "fixture", relativePath: "repo" };
const STAGE = "icm/review/CONTEXT.md";
const SOURCE = "src/one.ts";
const ORIGINAL = "export class One {}\n";
const STAGE_TEXT = "---\nstage: review\nrequiredInputs: [design]\ndependsOn: []\n"
  + "nextStages: [review]\npreviousStages: [review]\n---\n# Review\n";
const GIT_ENV = { PATH: process.env.PATH, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull,
  GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" };
const OFFLINE_GIT = ["--no-replace-objects", "-c", "protocol.allow=never"];
const exec = promisify(execFile);
const micros = (start) => Number((process.hrtime.bigint() - start) / 1000n);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const digest = (value) => hash(JSON.stringify(value));

function git(cwd, args, env = GIT_ENV) {
  return execFileSync("git", [...OFFLINE_GIT, "-c", "core.fsmonitor=false",
    ...args], { cwd, env, encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function prepareGit() {
  const [root, commonDir, head] = git(ROOT, ["rev-parse", "--path-format=absolute", "--show-toplevel",
    "--git-common-dir", "HEAD"]).split(/\r?\n/);
  assert.equal(resolve(root), ROOT);
  const repository = realpathSync(commonDir);
  assert.equal(realpathSync(join(repository, "objects")), join(repository, "objects"));
  assert.ok(!existsSync(join(repository, "objects/info/alternates")), "External Git alternates are not in scope");
  for (const sha of [POSITIVE, NEGATIVE]) assert.equal(git(ROOT, ["cat-file", "-t", sha]), "commit");
  return { repository, head };
}

function prepareContext(directory, id) {
  const at = process.hrtime.bigint();
  const base = join(directory, id);
  const repo = join(base, "repo");
  const files = { "package.json": "{}\n", "tsconfig.json": "{}\n", [SOURCE]: ORIGINAL,
    "tests/one.test.ts": "import { One } from '../src/one'; export function OneTest() { return One; }\n" };
  if (id !== "context-without-icm") files[STAGE] = STAGE_TEXT;
  for (const [name, text] of Object.entries(files)) {
    const file = join(repo, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text, { flag: "wx" });
  }
  const env = { ...GIT_ENV, GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" };
  git(repo, ["init", "--initial-branch=main", "--object-format=sha1", "--template="], env);
  git(repo, ["-c", "core.autocrlf=false", "add", "--", "."], env);
  git(repo, ["commit", "--no-gpg-sign", "-m", "Fixture"], env);
  const manualProjectsFile = join(base, "projects.json");
  writeFileSync(manualProjectsFile, JSON.stringify([PROJECT]), { flag: "wx" });
  const registry = { roots: [{ id: PROJECT.rootId, path: base }], manualProjectsFile,
    discoveredProjectsFile: join(base, "absent.json") };
  return { registry, repo, commit: git(repo, ["rev-parse", "HEAD"]), fixturePreparationUs: micros(at) };
}

function gitOracle(result, state, fixture, id) {
  if (id === "git-access-changed") {
    assert.ok(state.revokedAt > 0 && state.gitCalls === state.revokedAt, "Git must stop after revocation");
    return assert.deepEqual(result, { resolution: "refused", reason: "access_changed", readiness: "indeterminate" });
  }
  const { worktree, repository, revision } = result.base;
  assert.deepEqual([worktree, repository, revision], [ROOT, fixture.repository, id === "git-negative" ? NEGATIVE : POSITIVE]);
  if (id === "git-negative") {
    return assert.deepEqual([result.reason, result.icm], ["source_unavailable", undefined]);
  }
  assert.deepEqual([result.resolution, result.readiness, result.declared.stage, result.source.oid],
    ["resolved", "ready_for_review", "plano", TASK_OID]);
  assert.deepEqual(result.inputs.map(({ status }) => status), ["verified", "verified"]);
  assert.deepEqual(result.evidence.gaps, ["technical_receipt_unobserved"]);
}

async function gitOperation(id, fixture) {
  const { createLocalIcmTaskSource, resumeLocalTask } = await import("../../src/projects/icm-task-source.js");
  const revision = id === "git-negative" ? NEGATIVE : POSITIVE;
  const grant = { root: ROOT, worktree: ROOT, repository: fixture.repository, revision, keyMode: "literal-git",
    paths: GRANTED_PATHS, capabilities: ["lookup-task", "read-document"] };
  let state, failure;
  const source = createLocalIcmTaskSource(() => {
    state.grantChecks += 1;
    return state.revokedAt === null ? grant : null;
  }, { async execute(command, args, options) {
    state.gitCalls += 1;
    if (args.includes("--show-toplevel")) state.identityProbes += 1;
    const blob = args.includes("cat-file") && args.at(-2) === "blob";
    if (blob) state.blobReads += 1;
    const output = await exec(command, args, options).catch((error) => {
      failure = error;
      throw error;
    });
    state.gitStdoutBytes += output.stdout.length;
    if (blob) state.blobBytes += output.stdout.length;
    if (id === "git-access-changed" && blob && args.at(-1) === TASK_OID) state.revokedAt = state.gitCalls;
    return output;
  } });
  return async () => {
    state = { gitCalls: 0, gitStdoutBytes: 0, blobReads: 0, blobBytes: 0, identityProbes: 0, grantChecks: 0,
      revokedAt: null, analysisAttempts: null, cacheReuse: null, cacheHits: null, readsTotal: null, bytesTotal: null };
    failure = null;
    const at = process.hrtime.bigint();
    const result = await resumeLocalTask("NEX-ARCH-01", source);
    const latencyUs = micros(at);
    if (failure) throw failure;
    gitOracle(result, state, fixture, id);
    return { latencyUs, resultSha256: digest(result), counters: state, outcome: result.reason ?? result.resolution };
  };
}

function contextComparable(result, files, fixture, createProviderSnapshot) {
  const { revision, analysis, contextPackId, sections } = result;
  const gitDir = join(fixture.repo, ".git");
  assert.deepEqual([revision.worktreeId, revision.repositoryIdentity], [digest([gitDir, fixture.repo]), digest([gitDir])]);
  assert.deepEqual([revision.status, revision.commitSha, revision.dirty, revision.isLinkedWorktree],
    ["available", fixture.commit, false, false]);
  assert.equal(analysis.snapshotToken, createProviderSnapshot(PROJECT, files, revision).token);
  assert.equal(contextPackId, `context_${digest({ ...result, contextPackId: null })}`);
  assert.equal(analysis.provider.id, "native.typescript");
  assert.ok(sections.symbols.items.some(({ name, path }) => name === "One" && path === SOURCE));
  // Only the two verified physical identities and their dependent digests are relocatable.
  const relocated = { ...revision, repositoryIdentity: digest(["repo/.git"]), worktreeId: digest(["repo/.git", "repo"]) };
  const snapshotToken = createProviderSnapshot(PROJECT, files, relocated).token;
  const pack = { ...result, contextPackId: null, revision: relocated, analysis: { ...analysis, snapshotToken } };
  return { ...pack, contextPackId: `context_${digest(pack)}` };
}

async function contextOperation(id, fixture) {
  const { buildProjectTaskContext } = await import("../../src/lib/task-context.js");
  const { collectContextSources } = await import("../../src/lib/project-context-files.js");
  const { createProviderSnapshot } = await import("../../src/analyzers/common/analyzer-provider-contract.js");
  const { readProjectRevision } = await import("../../src/lib/project-revision.js");
  const readRevision = (project) => readProjectRevision(project, { execFileSync: (command, args, options) =>
    execFileSync(command, [...OFFLINE_GIT, ...args], { ...options, env: GIT_ENV }) });
  const binding = { id: "review", contextPath: STAGE };
  const request = { projectId: PROJECT.projectId, task: { title: "Fix One", paths: [SOURCE] },
    workflowStage: { ...binding, suppliedInputs: ["design"], dependencyStages: [], proposedTransition: binding } };
  const changed = id === "context-source-changed";
  const target = join(fixture.repo, SOURCE);
  return () => {
    const snapshots = [];
    let result, latencyUs, resetUs = null;
    const at = process.hrtime.bigint();
    try {
      result = buildProjectTaskContext(request, { registry: fixture.registry, readRevision, collectSources(project, options) {
        const start = process.hrtime.bigint();
        const snapshot = collectContextSources(project, options);
        snapshots.push({ snapshot, collectUs: micros(start) });
        if (changed && snapshots.length === 1) writeFileSync(target, ORIGINAL + "export class Changed {}\n");
        return snapshot;
      } });
    } catch (error) {
      if (!changed || error.code !== "context_sources_changed") throw error;
      result = { name: error.name, code: error.code, message: error.message };
    } finally {
      latencyUs = micros(at);
      if (changed) {
        const reset = process.hrtime.bigint();
        writeFileSync(target, ORIGINAL);
        resetUs = micros(reset);
      }
    }
    return contextSample({ result, latencyUs, resetUs }, snapshots, fixture, { id, createProviderSnapshot });
  };
}

function contextSample(sample, captures, fixture, { id, createProviderSnapshot }) {
  const { result } = sample;
  assert.equal(captures.length, 2);
  const [before, after] = captures.map(({ snapshot }) => snapshot);
  assert.ok(!before.truncated && !after.truncated);
  let comparable = result;
  if (id === "context-source-changed") {
    assert.equal(result.code, "context_sources_changed");
    assert.notEqual(before.digest, after.digest);
  } else {
    assert.equal(before.digest, after.digest);
    const docs = result.sections.documents;
    if (id === "context-without-icm") {
      assert.deepEqual([docs.items, docs.workflowStage.sourceStatus], [[], "unavailable"]);
    } else {
      assert.equal(docs.workflowStage.sourceStatus, "indexed");
      assert.deepEqual(docs.items[0].inputCheck, { status: "covered", required: ["design"], missing: [] });
      assert.equal(docs.items[0].dependencyCheck.status, "acyclic");
      assert.equal(docs.items[0].transitionCheck.status, "declared");
      assert.equal(docs.items[0].provenance.source.sha256, hash(STAGE_TEXT));
    }
    comparable = contextComparable(result, before.files, fixture, createProviderSnapshot);
  }
  const snapshots = captures.map(({ snapshot, collectUs }) => ({ collectUs, digest: snapshot.digest,
    reads: snapshot.files.length, bytes: snapshot.files.reduce((sum, file) => sum + file.byteSize, 0) }));
  return { latencyUs: sample.latencyUs, resetUs: sample.resetUs,
    resultSha256: digest(result), comparableSha256: digest(comparable), provider: result.analysis?.provider ?? null,
    outcome: result.code ?? "context_pack", worktreeId: result.revision?.worktreeId ?? null,
    counters: { snapshots, analysisAttempts: result.analysis?.attempts.length ?? null,
      cacheReuse: result.observation?.cacheReuse ?? null, cacheHits: null, readsTotal: null, bytesTotal: null } };
}

async function worker() {
  const { id, fixture } = JSON.parse(process.env.NEXUS_ICM_SAMPLE);
  const commands = on(process, "message", { close: ["disconnect"] });
  const run = await (GIT_CASES.includes(id) ? gitOperation : contextOperation)(id, fixture);
  process.send({ ready: true });
  for await (const [command] of commands) {
    assert.equal(command, "measure");
    process.send({ ...await run(), workerPid: process.pid });
  }
}

async function startWorker(directory, id, fixture) {
  const at = process.hrtime.bigint();
  const env = { ...GIT_ENV, HOME: directory, NEXUS_ICM_SAMPLE: JSON.stringify({ id, fixture }) };
  const child = fork(SCRIPT, [], { cwd: directory, env, execArgv: [],
    stdio: ["ignore", "ignore", "inherit", "ipc"] });
  const closed = new Promise((done) => child.once("close", done));
  const earlyExit = closed.then((code) => { throw new Error(`${id}: worker closed (${code})`); });
  const receive = (payload) => {
    const reply = once(child, "message", { signal: AbortSignal.timeout(60000) }).then(([message]) => message);
    if (payload !== undefined) child.send(payload, (error) => { if (error) child.kill(); });
    return Promise.race([reply, earlyExit]);
  };
  const close = () => {
    child.kill();
    return closed;
  };
  try {
    assert.deepEqual(await receive(), { ready: true });
    return { workerPreparationUs: micros(at), measure: () => receive("measure"), close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function measureCase(directory, id, fixture) {
  const samples = [];
  let warm, warmup;
  try {
    for (let pair = 1; pair <= PAIRS; pair += 1) {
      const order = pair % 2 ? ["cold", "repeat"] : ["repeat", "cold"];
      for (const [position, condition] of order.entries()) {
        if (condition === "repeat" && !warm) {
          warm = await startWorker(directory, id, fixture);
          warmup = await warm.measure();
        }
        const current = condition === "cold" ? await startWorker(directory, id, fixture) : warm;
        try {
          const sample = await current.measure();
          samples.push({ pair, position: position + 1, condition,
            workerPreparationUs: condition === "cold" ? current.workerPreparationUs : null, ...sample });
        } finally {
          if (condition === "cold") await current.close();
        }
      }
    }
    assert.ok(samples.every(({ resultSha256 }) => resultSha256 === warmup.resultSha256), `${id}: output drift`);
    const summaryUs = Object.fromEntries(["cold", "repeat"].map((condition) => [condition,
      distribution(samples.filter((item) => item.condition === condition).map(({ latencyUs }) => latencyUs))]));
    return { id, fixture, warmup: { workerPreparationUs: warm.workerPreparationUs, ...warmup }, samples, summaryUs };
  } finally {
    await warm?.close();
  }
}

async function main() {
  const [label = null, ...extra] = process.argv.slice(2);
  assert.ok(!extra.length && (label === null || /^[\w.-]{1,128}$/.test(label)), "Expected an optional revision label");
  assert.ok(process.platform === "linux" && process.env.TMPDIR, "Use Linux with a private scratch TMPDIR");
  const at = process.hrtime.bigint();
  const directory = mkdtempSync(join(realpathSync(process.env.TMPDIR), "nexus-icm-"));
  try {
    const gitFixture = prepareGit();
    const fixtures = new Map(CONTEXT_CASES.map((id) => [id, prepareContext(directory, id)]));
    const revision = { label, head: gitFixture.head, runnerSha256: hash(readFileSync(SCRIPT)) };
    const environment = { node: process.version, git: git(ROOT, ["--version"]), platform: process.platform,
      arch: process.arch, lockSha256: hash(readFileSync(join(ROOT, "package-lock.json"))) };
    const batchPreparationUs = micros(at);
    const cases = [];
    for (const id of [...GIT_CASES, ...CONTEXT_CASES]) {
      cases.push(await measureCase(directory, id, fixtures.get(id) ?? gitFixture));
    }
    const protocol = { pairs: PAIRS, warmupOperations: 1, cacheOfOSControlled: false, timingUnit: "us",
      latencyUs: "Service call through revalidation, including controlled stimulus; excludes verification and reset",
      workerPreparationUs: "Fork through case imports and operation setup; repeat worker starts once per case",
      batchPreparationUs: "Private scratch, Git preflight and deterministic fixture creation, before sampling",
      identityProbes: "Git identity command count, including revalidation; not a count of all revalidation checks",
      grantChecks: "Initial and repeated grant reads", gitCalls: "Invocations of the real historical Git adapter",
      gitStdoutBytes: "Successful Git stdout octets; blobBytes is the successful cat-file blob subset",
      snapshots: "Initial and repeat source collection: counts/bytes only of files returned by the real collector",
      analysisAttempts: "Number of provider attempt entries in returned Context; no parser or invocation tracing",
      cacheReuse: "Context envelope declaration, not a counted cache event; null means not observed",
      comparableSha256: "Context digest relocating only verified path-based identities and their dependent digests",
      resultSha256: "SHA-256 of JSON.stringify(result); Context refusals retain name/code/message, not stack" };
    return { schemaVersion: 1, revision, environment, protocol, batchPreparationUs, cases };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.send) await worker();
else process.stdout.write(`${JSON.stringify(await main())}\n`);
