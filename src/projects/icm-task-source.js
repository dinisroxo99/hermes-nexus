import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { devNull } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { taskReference, validTaskId } from "../icm/task-declarations.js";
import { ICM_TASK_LIMITS, observeTaskResumption, taskPath } from "../icm/task-resumption.js";

const exec = promisify(execFile);
const oid = (text) => typeof text === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(text);
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const octets = (value) => Buffer.isBuffer(value) ? value : Buffer.from(value);
const CATALOGUE_DEPTH = 2;
const META_BYTES = 16 * 1024;
const CAPABILITIES = ["lookup-task", "read-document"];
class AccessChanged extends Error {}

async function runReadOnlyGit(execute, root, args, maxBuffer, gitDir) {
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, LC_ALL: "C", GIT_CEILING_DIRECTORIES: dirname(root),
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "",
    GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "", GIT_OPTIONAL_LOCKS: "0"
  };
  const { stdout } = await execute("git", ["--no-optional-locks", "--no-replace-objects", "--literal-pathspecs",
    "-c", "protocol.allow=never", "-c", "core.fsmonitor=false", ...(gitDir ? [`--git-dir=${gitDir}`] : []), ...args],
  { cwd: root, env, maxBuffer, timeout: 5000, shell: false, windowsHide: true, encoding: "buffer" });
  return stdout;
}

function pathRule(value) {
  if (typeof value !== "string") return false;
  const parsed = taskReference(value.endsWith("/") ? `${value}document.md` : value);
  return Boolean(parsed && parsed.anchor === undefined);
}

function snapshot(value) {
  if (!value || ![value.root, value.repository, value.worktree].every((part) => typeof part === "string" && isAbsolute(part))
      || value.root !== value.worktree || !oid(value.revision) || typeof value.keyMode !== "string"
      || !Array.isArray(value.capabilities) || !CAPABILITIES.every((item) => value.capabilities.includes(item))
      || !value.capabilities.every((item) => typeof item === "string")
      || !Array.isArray(value.paths) || !value.paths.every(pathRule)) return null;
  return { root: value.root, repository: value.repository, worktree: value.worktree, revision: value.revision,
    keyMode: value.keyMode, paths: [...new Set(value.paths)].sort(), capabilities: [...new Set(value.capabilities)].sort(),
    generation: typeof value.generation === "string" ? value.generation : null };
}

async function grantSnapshot(readGrant) {
  try { return snapshot(await readGrant()); } catch { return null; }
}

async function exists(path) {
  try { return await lstat(path); } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

function authorisedIO(readGrant, grant, runGit) {
  let gitDir;
  const confirm = async () => {
    if (!same(await grantSnapshot(readGrant), grant)) throw new AccessChanged();
  };
  const checked = async (operation) => {
    await confirm();
    try { return await operation(); } finally { await confirm(); }
  };
  const git = (args, max = META_BYTES) => checked(async () =>
    octets(await runGit(grant.root, args, max, args.includes("--show-toplevel") ? undefined : gitDir)));
  return { confirm, checked, git, pin: (dir) => { gitDir = dir; },
    text: async (...args) => (await git(args)).toString("utf8").trimEnd() };
}

async function identity(io, grant) {
  const marker = await io.checked(() => exists(join(grant.root, ".git")));
  if (!marker || marker.isSymbolicLink() || !(marker.isFile() || marker.isDirectory())) return null;
  if (await io.checked(() => realpath(grant.root)) !== grant.root) return null;
  const [root, repo, gitDir, head, ...rest] = (await io.text(
    "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--git-dir", "HEAD"
  )).split(/\r?\n/);
  if (!root || !repo || !gitDir || !oid(head) || rest.length || resolve(root) !== grant.worktree || resolve(repo) !== grant.repository) return null;
  if (await io.checked(() => realpath(repo)) !== grant.repository) return null;
  const canonicalGitDir = await io.checked(() => realpath(gitDir));
  if (canonicalGitDir !== grant.repository && !canonicalGitDir.startsWith(join(grant.repository, "worktrees") + (process.platform === "win32" ? "\\" : "/"))) return null;
  // Refuse object stores that delegate object reads to a different repository.
  if (await io.checked(() => exists(join(repo, "objects", "info", "alternates")))) return null;
  if (await io.checked(() => realpath(join(repo, "objects"))) !== join(grant.repository, "objects")) return null;
  return { head, gitDir: canonicalGitDir };
}

async function pinnedTree(io, revision) {
  try {
    if (await io.text("cat-file", "-t", revision) !== "commit") return null;
    const tree = await io.text("rev-parse", "--verify", `${revision}^{tree}`);
    return oid(tree) && tree.length === revision.length ? tree : null;
  } catch (error) {
    if (error instanceof AccessChanged) throw error;
    return null;
  }
}

function allowed(grant, { kind, id, path }) {
  return taskReference(path)?.anchor === undefined && Boolean(taskReference(path))
    && (kind === "document" || (kind === "task" && validTaskId(id) && path === taskPath(id)))
    && grant.paths.some((rule) => rule.endsWith("/") ? path.startsWith(rule) : path === rule);
}

async function treeEntry(io, parent, component) {
  const listing = (await io.git(["ls-tree", "-z", parent, "--", component])).toString("utf8");
  if (!listing) return { status: "missing" };
  if (!listing.endsWith("\0")) return { status: "unknown" };
  const entries = [];
  for (const line of listing.slice(0, -1).split("\0")) {
    const match = /^(\d{6}) (blob|tree|commit) ([0-9a-f]+)\t([^\0]+)$/u.exec(line);
    if (!match || match[4] !== component || !oid(match[3]) || match[3].length !== parent.length) return { status: "unknown" };
    entries.push({ mode: match[1], type: match[2], oid: match[3] });
  }
  if (entries.length !== 1) return { status: "ambiguous" };
  return { status: "verified", ...entries[0] };
}

async function locate(io, tree, request) {
  const parts = request.path.split("/"), trace = [];
  for (const [index, component] of parts.entries()) {
    const entry = await treeEntry(io, tree, component);
    trace.push(entry);
    const leaf = index === parts.length - 1;
    if (entry.status !== "verified") {
      if (request.kind !== "task") return { status: entry.status, trace };
      if (entry.status === "missing" && index < CATALOGUE_DEPTH) return { status: "unavailable", trace };
      const coverage = entry.status === "missing" ? "absent" : entry.status === "ambiguous" && leaf ? "ambiguous" : "unknown";
      return { status: "verified", coverage, trace };
    }
    if (leaf ? !(entry.type === "blob" && ["100644", "100755"].includes(entry.mode)) : entry.mode !== "040000" || entry.type !== "tree") {
      return { status: "denied", trace };
    }
    tree = entry.oid;
  }
  return { status: "verified", ...(request.kind === "task" ? { coverage: "unique" } : {}), oid: tree, trace };
}

const gitHash = (bytes, hashLength) => createHash(hashLength === 40 ? "sha1" : "sha256")
  .update(`blob ${bytes.length}\0`, "ascii").update(bytes).digest("hex");

async function observePinned(io, tree, grant, request, maxBytes, { cached, metadataOnly = false, expected } = {}) {
  if (!allowed(grant, request)) return { observation: { status: "denied" } };
  if (grant.keyMode !== "literal-git") return { observation: { status: "verified", coverage: "unknown" } };
  if (!tree) return { observation: { status: "unavailable" } };
  let stamp, attemptedBytes = 0;
  try {
    const entry = await locate(io, tree, request);
    stamp = entry.trace;
    if (!entry.oid) return { observation: { status: entry.status, coverage: entry.coverage }, stamp };
    // Revalidation may only spend a reservation on the original blob, never a new candidate.
    if (expected && entry.oid !== expected.source.oid) return { observation: { status: "unavailable" }, stamp };
    const size = await io.text("cat-file", "-s", entry.oid);
    stamp = [...entry.trace, size];
    if (!/^\d+$/.test(size) || !Number.isSafeInteger(Number(size))) return { observation: { status: "unavailable" }, stamp };
    if (expected && Number(size) !== expected.bytes.length) return { observation: { status: "unavailable" }, stamp };
    const reuse = cached?.source?.oid === entry.oid && cached.bytes.length === Number(size);
    if (metadataOnly || (!reuse && Number(size) > maxBytes)) return { observation: { status: "limit" }, stamp };
    // Charge a launched read even if its output is discarded (hash mismatch, timeout or overflow).
    attemptedBytes = reuse ? 0 : Number(size);
    const bytes = reuse ? cached.bytes : attemptedBytes ? await io.git(["cat-file", "blob", entry.oid], attemptedBytes) : Buffer.alloc(0);
    if (bytes.length !== Number(size) || gitHash(bytes, entry.oid.length) !== entry.oid) {
      return { observation: { status: "unavailable" }, stamp, attemptedBytes };
    }
    return { observation: { status: "verified", coverage: entry.coverage, bytes,
      source: { path: request.path, oid: entry.oid } }, stamp, attemptedBytes };
  } catch (error) {
    if (error instanceof AccessChanged) throw error;
    return { observation: { status: "unavailable" }, stamp, attemptedBytes };
  }
}

function readSession(io, grant, head, tree, policy) {
  const recorded = new Map(), blobs = new Map();
  const total = policy?.limits?.totalBytes;
  const totalBytes = Number.isSafeInteger(total) && total >= 0 ? Math.min(total, ICM_TASK_LIMITS.totalBytes) : ICM_TASK_LIMITS.totalBytes;
  let spent = 0;
  const namespace = ({ kind, path }) => `${kind}:${path}`;
  return {
    base: { repository: grant.repository, worktree: grant.worktree, revision: grant.revision,
      policy: "nexus-icm-task/v1", kind: "git" },
    async observe(request) {
      await io.confirm();
      const key = namespace(request);
      if (recorded.has(key)) return recorded.get(key).result.observation;
      // Reserve the same byte count for revalidation before the first read.
      const limit = Math.min(request.maxBytes, Math.floor((totalBytes - spent) / 2));
      const result = await observePinned(io, tree, grant, request, limit, { cached: blobs.get(request.path) });
      spent += (result.attemptedBytes ?? 0) * (result.observation.bytes ? 2 : 1);
      if (result.observation.bytes) blobs.set(request.path, result.observation);
      recorded.set(key, { request, result });
      return result.observation;
    },
    async finish() {
      let changed = false;
      const checkedBlobs = new Map();
      try {
        if (!same(head, await identity(io, grant)) || tree !== await pinnedTree(io, grant.revision)) changed = true;
        for (const { request, result } of recorded.values()) {
          if (changed) break;
          const bytes = result.observation.bytes;
          const check = await observePinned(io, tree, grant, request, bytes?.length ?? 0,
            { cached: checkedBlobs.get(request.path), metadataOnly: !bytes, expected: bytes ? result.observation : undefined });
          changed = !same(result.stamp, check.stamp) || Boolean(bytes && !bytes.equals(check.observation.bytes ?? Buffer.alloc(0)));
          if (bytes && check.observation.status !== "verified") changed = true;
          if (check.observation.bytes) checkedBlobs.set(request.path, check.observation);
        }
        if (!changed && !same(head, await identity(io, grant))) changed = true;
      } catch (error) {
        if (error instanceof AccessChanged) throw error;
        changed = true;
      }
      await io.confirm();
      return changed;
    }
  };
}

// Composition supplies the active grant, never a document or a task's caller-supplied path.
export function createLocalIcmTaskSource(readGrant, { execute = exec } = {}) {
  return {
    async begin(policy) {
      const grant = await grantSnapshot(readGrant);
      if (!grant) return null;
      const io = authorisedIO(readGrant, grant, (root, args, max, gitDir) => runReadOnlyGit(execute, root, args, max, gitDir));
      try {
        const head = await identity(io, grant);
        if (!head) return null;
        io.pin(head.gitDir);
        return readSession(io, grant, head, await pinnedTree(io, grant.revision), policy);
      } catch (error) {
        if (error instanceof AccessChanged) throw error;
        return null;
      }
    }
  };
}

export async function resumeLocalTask(taskId, authorisedSource, policy) {
  try {
    const session = await authorisedSource?.begin(policy);
    if (!session) return { resolution: "refused", reason: "access_denied", readiness: "blocked" };
    const walk = observeTaskResumption({ taskId }, { access: "verified", base: session.base }, policy);
    let step = walk.next();
    while (!step.done) step = walk.next(await session.observe(step.value));
    return await session.finish() ? { resolution: "refused", reason: "base_changed", readiness: "indeterminate" } : step.value;
  } catch (error) {
    if (!(error instanceof AccessChanged)) throw error;
    return { resolution: "refused", reason: "access_changed", readiness: "indeterminate" };
  }
}
