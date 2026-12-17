import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { devNull } from "node:os";
import { fileURLToPath } from "node:url";
import { createLocalIcmTaskSource, resumeLocalTask } from "../src/projects/icm-task-source.js";
import { resolveTaskResumption, taskPath } from "../src/icm/task-resumption.js";

const ROOT = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const POSITIVE = "b299cc822d4b2a000381fd3ec67e1e429c1bf541";
const NEGATIVE = "ea5fb2d624ac29af313d54fbff3ff0ad78f0f65e";
const ID = "NEX-ARCH-01";
const TASK = "coordenacao/tarefas/NEX-ARCH-01.md";
const PLAN = "docs/workflows/icm/02-plano/CONTEXT.md";
const DESIGN = "docs/project-intelligence/03_TARGET_ARCHITECTURE.md";
const TASK_OID = "31790f960695bfa34027e1e6f836655315ef2890";
const git = (args) => execFileSync("git", ["--no-optional-locks", ...args], {
  cwd: ROOT, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, LC_ALL: "C",
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_TERMINAL_PROMPT: "0", GIT_ALLOW_PROTOCOL: "", GIT_NO_LAZY_FETCH: "1" }
}).toString().trim();
const repository = () => realpathSync(git(["rev-parse", "--path-format=absolute", "--git-common-dir"]));

const PARENT = "TASK-1", CHILD = "TASK-2", SUMMARY = "docs/summary.md", ALTERNATE = "docs/alternate/CONTEXT.md";

function documentaryFixture(required = true, childContract = PLAN) {
  const task = (taskId, contract, input, fields) => {
    const meta = { schema: "nexus-icm-task/v1", taskId, stage: { id: "plano", contract }, state: "orientacao_aprovada",
      inputs: { pedido: `${input}#summary`, diagnostico: `${input}#summary` }, dependencies: [], ...fields };
    return { coverage: "unique", ...observe(taskPath(taskId), `\`\`\`json\n${JSON.stringify(meta)}\n\`\`\`\n## Summary\n`) };
  };
  function observe(path, text) {
    const bytes = Buffer.from(text), oid = createHash("sha256").update(bytes).digest("hex");
    return { bytes, status: "verified", source: { path, kind: "local", oid } };
  }
  const header = "---\nstage: plano\nrequiredInputs: [diagnostico, pedido]\n---\n";
  const fallback = "Se não existir execução local, usar o pedido e o diagnóstico referidos pela ficha canónica "
    + "e assinalar a ausência dos artefactos locais.";
  const declaredApproval = { decision: "aprovada", scope: "orientacao_arquitetural", source: `${DESIGN}#approval` };
  const documents = new Map([[PLAN, observe(PLAN, header + fallback)], [ALTERNATE, observe(ALTERNATE, header)],
    [SUMMARY, observe(SUMMARY, "## Summary\n")], [DESIGN, observe(DESIGN, "## Approval\n")]]);
  const tasks = new Map([[PARENT, task(PARENT, PLAN, taskPath(PARENT), {
    dependencies: [{ taskId: CHILD, required, condition: { stage: "plano" } }] })],
  [CHILD, task(CHILD, childContract, SUMMARY, { approval: declaredApproval })]]);
  const observations = { access: "verified", base: { repository: "repo", worktree: "wt", revision: "rev", policy: "v1",
    kind: "local" }, tasks, documents };
  return { tasks, documents, result: (taskId = PARENT) => resolveTaskResumption({ taskId }, observations) };
}

for (const [label, path, required] of [["approval", DESIGN, true], ["optional approval", DESIGN, false],
  ["task", taskPath(CHILD), true], ["contract", PLAN, true], ["canonical input", SUMMARY, true]]) {
  test(`documentary ${label} cannot support a decision without its origin`, () => {
    const f = documentaryFixture(required), before = f.result();
    assert.deepEqual([before.readiness, before.dependencies[0].status], ["ready_for_review", "verified"]);
    delete (f.documents.get(path) ?? f.tasks.get(CHILD)).source.kind;
    const result = f.result(), child = f.result(CHILD);
    assert.equal(result.readiness, required ? "indeterminate" : "ready_for_review");
    assert.equal(result.dependencies[0].status, path === SUMMARY ? "verified" : "unknown");
    assert.ok(!result.base.provenance.some((entry) => entry.path === path));
    if (path === SUMMARY) assert.ok(child.inputs.every(({ status }) => status === "unknown"));
    else assert.deepEqual([child.approval, child.evidence], [null, null]);
  });
}

test("an input with no admissible documentary role adds no provenance requirement to the Plan condition", () => {
  const f = documentaryFixture(true, ALTERNATE), before = f.result();
  delete f.documents.get(SUMMARY).source.kind;
  assert.deepEqual(f.result(), before);
  assert.equal(before.dependencies[0].status, "verified");
  assert.equal(before.reason, "input_unverified");
});

function grant(revision = POSITIVE) {
  return { root: ROOT, worktree: ROOT, repository: repository(), revision, keyMode: "literal-git",
    paths: ["coordenacao/tarefas/", PLAN, DESIGN], capabilities: ["lookup-task", "read-document"] };
}

function controlled(initial = grant(), transform = ({ run }) => run()) {
  let current = initial;
  const calls = [], invocations = [];
  const source = createLocalIcmTaskSource(() => current, { execute: async (command, argv, options) => {
    const args = argv.slice(argv.findIndex((part) => ["rev-parse", "ls-tree", "cat-file"].includes(part)));
    calls.push(args);
    invocations.push({ command, argv, options });
    async function run() {
      return execFileSync(command, argv, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    }
    return { stdout: await transform({ args, run, calls, set: (candidate) => { current = candidate; } }) };
  } });
  return { calls, invocations, source };
}

test("same HEAD, two explicit historical grants, no checkout or changes to the index", async () => {
  const before = [git(["rev-parse", "HEAD"]), git(["status", "--porcelain=v1"])];
  const positiveGrant = grant(), negativeGrant = grant(NEGATIVE);
  const use = controlled(positiveGrant);
  const positive = await resumeLocalTask(ID, use.source);
  const negative = await resumeLocalTask(ID, createLocalIcmTaskSource(() => negativeGrant));
  assert.equal(positive.resolution, "resolved");
  assert.equal(positive.readiness, "ready_for_review");
  assert.equal(positive.declared.stage, "plano");
  assert.equal(positive.base.revision, POSITIVE);
  assert.equal(positive.base.repository, repository());
  assert.equal(positive.base.worktree, ROOT);
  assert.equal(positive.icm.level, 2);
  assert.equal(positive.icm.capabilities.key.status, "verified");
  assert.deepEqual(positive.base.contents.map(({ path }) => path), [TASK, DESIGN, PLAN]);
  const blobs = Object.fromEntries(positive.base.contents.map(({ path, oid }) => [path, oid]));
  const provenance = positive.base.provenance.map(({ path, kind, oid, anchor, usedBy }) =>
    [path, kind, oid, anchor, usedBy.map(({ taskId, role, input }) => [taskId, role, input])]);
  assert.deepEqual(provenance, [
    [TASK, "git", TASK_OID, undefined, [[ID, "task", undefined]]],
    [TASK, "git", TASK_OID, "diagnóstico-m1", [[ID, "input", "diagnostico"]]],
    [TASK, "git", TASK_OID, "pedido-original", [[ID, "input", "pedido"]]],
    [DESIGN, "git", blobs[DESIGN], "approved-direction--nex-arch-01", [[ID, "approval", undefined]]],
    [PLAN, "git", blobs[PLAN], undefined, [[ID, "contract", undefined]]]
  ]);
  const reads = use.calls.filter(([cmd, type]) => cmd === "cat-file" && type === "blob").map((args) => args.at(-1));
  assert.deepEqual(reads, [TASK, PLAN, DESIGN, TASK, PLAN, DESIGN].map((path) => blobs[path]));
  assert.equal(positive.source.oid, TASK_OID);
  assert.deepEqual(positive.inputs.map(({ status }) => status), ["verified", "verified"]);
  assert.equal(positive.evidence.type, "documentary");
  assert.deepEqual(positive.evidence.gaps, ["technical_receipt_unobserved"]);
  assert.equal(positive.approval.scope, "orientacao_arquitetural");
  assert.deepEqual(positive.next, { taskId: "NEX-ARCH-02" });
  assert.equal(negative.reason, "source_unavailable");
  assert.equal(negative.base.revision, NEGATIVE);
  assert.deepEqual(negative.base.provenance, []);
  assert.equal(negative.icm, undefined);
  assert.deepEqual([git(["rev-parse", "HEAD"]), git(["status", "--porcelain=v1"])], before);
});

test("no grant means no Git, an invalid literal with a grant never queries the catalogue", async () => {
  const denied = controlled(null);
  assert.equal((await resumeLocalTask("../bad", denied.source)).reason, "access_denied");
  assert.deepEqual(denied.calls, []);
  const allowed = controlled();
  assert.equal((await resumeLocalTask("../bad", allowed.source)).reason, "invalid_id");
  assert.ok(!allowed.calls.some(([command]) => command === "ls-tree"));
});

test("direct literal lookup proves absence without enumerating and refuses unsupported equivalences", async () => {
  const allowed = controlled();
  assert.equal((await resumeLocalTask("NEX-ARCH-99", allowed.source)).reason, "task_not_found");
  const treeCalls = allowed.calls.filter(([command]) => command === "ls-tree");
  assert.ok(treeCalls.length > 0);
  assert.ok(treeCalls.every((args) => args.indexOf("--") === args.length - 2 && !args.at(-1).includes("/")));
  assert.ok(allowed.calls.every(([command]) => ["rev-parse", "ls-tree", "cat-file"].includes(command)));
  for (const { command, argv, options } of allowed.invocations) {
    assert.equal(command, "git");
    assert.equal(options.shell, false);
    assert.ok(argv.includes("protocol.allow=never"));
    assert.ok(argv.includes("--literal-pathspecs"));
    assert.equal(options.env.GIT_NO_LAZY_FETCH, "1");
    assert.equal(options.env.GIT_ALLOW_PROTOCOL, "");
    assert.equal(options.env.GIT_TERMINAL_PROMPT, "0");
    assert.equal(options.env.GIT_DIR, undefined);
    assert.equal(options.env.GIT_INDEX_FILE, undefined);
    assert.equal(options.env.GIT_CONFIG_COUNT, undefined);
  }
  const unknown = controlled({ ...grant(), keyMode: "case-insensitive" });
  assert.equal((await resumeLocalTask(ID, unknown.source)).reason, "catalog_coverage_insufficient");
  assert.ok(!unknown.calls.some(([command]) => command === "ls-tree"));
});

test("a denied path is never queried and an inadmissible tree entry is never dereferenced", async () => {
  const restricted = controlled({ ...grant(), paths: ["coordenacao/tarefas/"] });
  assert.equal((await resumeLocalTask(ID, restricted.source)).reason, "reference_denied");
  assert.ok(!restricted.calls.some((args) => args.at(-1) === "docs"));
  const withoutApproval = controlled({ ...grant(), paths: ["coordenacao/tarefas/", PLAN] });
  const result = await resumeLocalTask(ID, withoutApproval.source);
  assert.equal(result.reason, "reference_denied");
  assert.ok(!withoutApproval.calls.some((args) => args.at(-1) === DESIGN.split("/").at(-1)));
  assert.ok(!JSON.stringify(result).includes(DESIGN));
  for (const [mode, type] of [["120000", "blob"], ["160000", "commit"]]) {
    const alias = controlled(grant(), ({ args, run }) => args[0] === "ls-tree" && args.at(-1) === `${ID}.md`
      ? Buffer.from(`${mode} ${type} ${TASK_OID}\t${ID}.md\0`) : run());
    assert.equal((await resumeLocalTask(ID, alias.source)).reason, "reference_denied");
    assert.ok(!alias.calls.some((args) => args[0] === "cat-file" && args.at(-1) === TASK_OID));
  }
});

test("revalidation catches HEAD, worktree, and different content with HEAD unchanged", async () => {
  for (const variant of ["head", "worktree", "content"]) {
    let identities = 0, reads = 0;
    const use = controlled(grant(), async ({ args, run }) => {
      const output = await run();
      if (args[0] === "rev-parse" && args.includes("--show-toplevel") && ++identities > 1 && variant !== "content") {
        const lines = output.toString().trimEnd().split("\n");
        if (variant === "head") lines[lines.length - 1] = NEGATIVE;
        else lines[0] = `${ROOT}/other-worktree`;
        return Buffer.from(`${lines.join("\n")}\n`);
      }
      if (variant === "content" && args[0] === "cat-file" && args[1] === "blob" && args.at(-1) === TASK_OID && ++reads > 1) {
        output[0] ^= 1;
      }
      return output;
    });
    assert.deepEqual(await resumeLocalTask(ID, use.source), { resolution: "refused", reason: "base_changed", readiness: "indeterminate" }, variant);
  }
});

test("revocation, changed permissions, or missing proof stop reads and override concurrent HEAD changes", async () => {
  for (const next of [null, { ...grant(), paths: ["docs/"] }, { ...grant(), capabilities: [] }]) {
    const initial = grant();
    let changedAt;
    const use = controlled(initial, async ({ args, run, calls, set }) => {
      const output = await run();
      if (args[0] === "cat-file" && args[1] === "blob") {
        set(next);
        changedAt = calls.length;
      }
      return output;
    });
    const result = await resumeLocalTask(ID, use.source);
    assert.ok(changedAt > 0);
    assert.equal(use.calls.length, changedAt);
    assert.deepEqual(result, { resolution: "refused", reason: "access_changed", readiness: "indeterminate" });
  }
  let identities = 0;
  const both = controlled(grant(), async ({ args, run, set }) => {
    const output = await run();
    if (args[0] === "rev-parse" && args.includes("--show-toplevel") && ++identities > 1) {
      set(null);
      return Buffer.from(output.toString().replace(/[0-9a-f]{40}\n$/, `${NEGATIVE}\n`));
    }
    return output;
  });
  assert.equal((await resumeLocalTask(ID, both.source)).reason, "access_changed");
});

test("revalidation is budgeted before reading a blob, including its second read", async () => {
  const bytes = Number(git(["cat-file", "-s", TASK_OID]));
  const use = controlled();
  const result = await resumeLocalTask(ID, use.source, { limits: { totalBytes: bytes * 2 - 1 } });
  assert.equal(result.reason, "limit_exceeded");
  assert.ok(!use.calls.some((args) => args[0] === "cat-file" && args[1] === "blob"));
});

test("a discarded corrupted blob still consumes the bytes read from Git", async () => {
  const size = Number(git(["cat-file", "-s", TASK_OID]));
  const use = controlled(grant(), async ({ args, run }) => {
    const output = await run();
    if (args[0] === "cat-file" && args[1] === "blob" && args.at(-1) !== TASK_OID) output[0] ^= 1;
    return output;
  });
  const session = await use.source.begin({ limits: { totalBytes: 2 * size } });
  const corrupt = await session.observe({ kind: "document", path: PLAN, maxBytes: size });
  assert.equal(corrupt.status, "unavailable");
  const later = await session.observe({ kind: "task", id: ID, path: TASK, maxBytes: size });
  assert.equal(later.status, "limit");
  assert.equal(use.calls.filter(([cmd, type]) => cmd === "cat-file" && type === "blob").length, 1);
});

test("a changed OID in a reused lookup cannot spend a third blob read during revalidation", async () => {
  const size = Number(git(["cat-file", "-s", TASK_OID]));
  const alternative = git(["rev-parse", `${POSITIVE}:${PLAN}`]);
  assert.ok(Number(git(["cat-file", "-s", alternative])) < size);
  let lookups = 0;
  const use = controlled(grant(), ({ args, run }) => {
    if (args[0] === "ls-tree" && args.at(-1) === `${ID}.md` && ++lookups === 4) {
      return Buffer.from(`100644 blob ${alternative}\t${ID}.md\0`);
    }
    return run();
  });
  const session = await use.source.begin({ limits: { totalBytes: 2 * size } });
  assert.equal((await session.observe({ kind: "document", path: TASK, maxBytes: size })).status, "verified");
  assert.equal((await session.observe({ kind: "task", id: ID, path: TASK, maxBytes: 0 })).coverage, "unique");
  assert.equal(await session.finish(), true);
  assert.equal(lookups, 4);
  const blobs = use.calls.filter(([cmd, type]) => cmd === "cat-file" && type === "blob");
  assert.deepEqual(blobs.map((args) => args.at(-1)), [TASK_OID, TASK_OID]);
});
