// Real Git merges in disposable fixtures only. No user checkout, Git configuration or upstream code is changed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { gitFixture } from "../../tests/helpers/git-fixture.js";

export async function inRepository(projects, project, run) {
  const cleanups = [];
  try {
    assert.ok(["d3-array", "ramda"].includes(project.project));
    assert.match(project.revision, /^[a-f0-9]{40}$/);
    const f = gitFixture({ after: (fn) => cleanups.push(fn) }, { committed: false });
    f.git(["-c", "protocol.allow=never", "-c", "protocol.file.allow=always", "fetch", "--no-tags",
      "--depth=1", join(projects, project.project), project.revision]);
    f.git(["checkout", "--detach", project.revision]);
    f.git(["branch", "codex/base", project.revision]);
    assert.equal(f.git(["rev-parse", "HEAD"]), project.revision);
    assert.equal(f.git(["status", "--porcelain"]), "");
    return await run(f);
  } finally {
    for (const cleanup of cleanups) cleanup();
  }
}

function patch(f, [path, before, after]) {
  assert.match(path, /^(src|source|test)\/[a-zA-Z0-9-]+\.js$/);
  assert.match(f.git(["ls-tree", "HEAD", "--", path]), /^100644 blob /);
  const original = readFileSync(join(f.repo, path), "utf8");
  assert.equal(original.split(before).length, 2, "Expected one anchor in " + path + " for " + before);
  const content = original.replace(before, () => after);
  assert.notEqual(content, original);
  execFileSync(process.execPath, ["--input-type=module", "--check"], { input: content, timeout: 10000 });
  return { path, original, content };
}

function side(ids, edits) {
  const changes = ids.map((id) => edits.get(id));
  const paths = changes.map((edit) => edit.path).sort();
  assert.ok(paths.length && new Set(paths).size === paths.length);
  return { title: ids.join(" and "), paths, changes };
}

// Check structural labels independently of Nexus. The pinned cases use simple relative ES imports.
function imports(consumer, provider) {
  const target = "./" + basename(provider.path);
  return consumer.original.split("\n").some((line) => /^import /.test(line)
    && (line.includes('from "' + target + '"') || line.includes("from '" + target + "'")));
}

export function prepareCases(f, project) {
  const edits = new Map(Object.entries(project.edits).map(([id, entry]) => [id, patch(f, entry)]));
  const names = new Set();
  return project.pairs.map(([id, kind, a, b]) => {
    assert.match(id, /^[a-z0-9-]+$/);
    assert.ok(!names.has(id));
    names.add(id);
    const left = side(a, edits);
    const right = side(b, edits);
    const shared = left.paths.filter((path) => right.paths.includes(path));
    if (kind === "parallel-imports") {
      assert.equal(shared.length, 0);
      assert.equal(left.paths.length, 2);
      assert.equal(right.paths.length, 2);
      for (const [i, provider] of left.changes.entries()) {
        assert.ok(imports(right.changes[i], provider), id);
        assert.ok(!imports(right.changes[1 - i], provider), id);
      }
    } else if (kind === "direct-import" || kind === "different") {
      assert.equal(shared.length, 0);
      assert.equal(left.paths.length + right.paths.length, 2);
      assert.equal(imports(right.changes[0], left.changes[0]), kind === "direct-import", id);
      assert.equal(imports(left.changes[0], right.changes[0]), false, id);
    } else {
      assert.ok(["competing", "separate-hunks", "identical"].includes(kind));
      assert.equal(shared.length, 1);
      const change = (task) => task.changes.find((item) => item.path === shared[0]);
      assert.equal(change(left).content === change(right).content, kind === "identical");
    }
    return { id, kind, left, right, shared };
  });
}

function commitSide(f, dir, task, { branch, parent }) {
  if (parent) assert.match(parent, /^[a-f0-9]{40}$/);
  f.git(["switch", "-c", branch, parent ?? "origin/codex/base"], dir);
  for (const { path, original, content } of task.changes) {
    assert.equal(readFileSync(join(dir, path), "utf8"), original);
    f.write(path, content, dir);
  }
  const sha = f.commit(task.title, dir);
  assert.equal(f.git(["rev-parse", sha + "^"], dir), parent ?? f.git(["rev-parse", "HEAD"]));
  assert.deepEqual(f.git(["diff", "--name-only", sha + "^", sha], dir).split("\n"), task.paths);
  return sha;
}

function merge(f, dir, ours, theirs) {
  assert.equal(f.git(["status", "--porcelain"], dir), "");
  assert.equal(f.git(["rev-parse", "HEAD"], dir), ours);
  assert.equal(f.git(["merge-base", ours, theirs], dir), f.git(["rev-parse", "HEAD"]));
  let exit = 0;
  try {
    f.git(["merge", "--no-commit", "--no-ff", "--strategy=ort", theirs], dir);
  } catch (error) {
    if (error.status !== 1) throw error;
    exit = error.status;
  }
  // An unrelated Git failure must never count as a conflict. Require an actual merge and unmerged index entries.
  assert.equal(f.git(["rev-parse", "MERGE_HEAD"], dir), theirs);
  const unmerged = f.git(["ls-files", "-u", "-z"], dir).split("\0").filter(Boolean);
  const conflicts = [...new Set(unmerged.map((line) => line.split("\t")[1]))].sort();
  assert.equal(exit, Number(conflicts.length > 0));
  const tree = exit ? null : f.git(["write-tree"], dir);
  return { exit, conflicts, tree };
}

export function createDrafts(f, pair, rightParent) {
  const dir = join(f.root, pair.id + "-right");
  const other = join(f.root, pair.id + "-left");
  f.git(["clone", "--no-local", "--no-checkout", "--quiet", "--branch", "codex/base", f.repo, dir]);
  const left = commitSide(f, dir, pair.left, { branch: "codex/left" });
  const right = commitSide(f, dir, pair.right, { branch: "codex/right", parent: rightParent });
  f.git(["clone", "--no-local", "--quiet", "--branch", "codex/left", dir, other]);
  return { dir, other, left, right };
}

export function mergeDrafts(f, { dir, other, left, right }) {
  const forward = merge(f, other, left, right);
  const reverse = merge(f, dir, right, left);
  return { left, right, forward, reverse };
}

export function mergeBothWays(f, pair, rightParent) {
  return mergeDrafts(f, createDrafts(f, pair, rightParent));
}
