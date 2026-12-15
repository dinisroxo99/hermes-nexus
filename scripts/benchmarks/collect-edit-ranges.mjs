import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadCohorts } from "./check-shared-path-advisory.mjs";
import { inRepository, mergeBothWays, prepareCases } from "./conflict-git.mjs";
import { observePairs } from "./conflict-observation.mjs";
import { compareProposals } from "./edit-range-comparison.mjs";

export function rangeCases() {
  const groups = loadCohorts();
  const bytes = readFileSync(new URL("./edit-range-cases.json", import.meta.url));
  const casesSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(casesSha256, "2b40b27ad30074144bcf1dc8c62609fa42f3ae2beafa590cd765fba388ad50be");
  const { projects } = JSON.parse(bytes);
  for (const [i, project] of projects.entries()) {
    for (const prior of Object.values(groups)) {
      const original = prior.projects[i];
      assert.deepEqual([project.project, project.revision], [original.project, original.revision]);
      const seen = new Set(Object.values(original.edits).map(([path]) => path));
      assert.ok(Object.values(project.edits).every(([path]) => !seen.has(path)));
    }
  }
  return { ...groups, fresh: { casesSha256, projects } };
}

// Use a different, actual parent with an unrelated change on the right. The task
// checkout and the patch commit both use it. The original common merge base stays pinned.
export function distinctParent(f) {
  const directory = f.worktree("other-parent");
  f.git(["switch", "-c", "codex/alternate"], directory);
  f.write("range-base.txt", "Independent parent change\n", directory);
  const parent = f.commit("Independent parent", directory);
  assert.notEqual(parent, f.git(["rev-parse", "HEAD"]));
  assert.equal(f.git(["rev-parse", parent + "^"]), f.git(["rev-parse", "HEAD"]));
  assert.equal(f.git(["diff", "--name-only", parent + "^", parent]), "range-base.txt");
  return parent;
}

function input(task, base, condition) {
  const { repository, revision, directory } = base;
  const visible = condition === "undeclared" ? task.changes.slice(1) : task.changes;
  const paths = visible.map(({ path }) => path).sort();
  assert.ok(paths.length);
  const originals = new Map(paths.map((path) => [path, readFileSync(join(directory, path), "utf8")]));
  const files = condition === "missing_file" ? visible.slice(0, 1) : visible;
  const proposal = { revision: condition === "stale" ? "0".repeat(40) : revision, complete: true, files };
  return { repository, revision, paths, originals, proposal: condition === "absent" ? null : proposal };
}

export function rangeInputs(pair, { left, right }, condition) {
  return [input(pair.left, left, condition), input(pair.right, right)];
}

export async function measureRangePair(pair, [a, b], observe, condition) {
  const paths = [a.paths, b.paths];
  const shared = a.paths.filter((path) => b.paths.includes(path));
  const proposal = compareProposals(a, b);
  assert.deepEqual(compareProposals(b, a), proposal);
  const prediction = await observe({
    id: pair.id, left: { title: condition === "undeclared" ? "Independent edit" : pair.left.title, paths: a.paths },
    right: { title: pair.right.title, paths: b.paths }
  });
  const control = condition === "complete" ? {} : { condition };
  const declared = condition === "undeclared" ? { actualPaths: [pair.left.paths, pair.right.paths] } : {};
  return { id: pair.id, kind: pair.kind, paths, shared, prediction, proposal, ...control, ...declared };
}

async function batch(directory, project, alternate) {
  const condition = (id) => project.conditions?.[id] ?? "complete";
  const pairs = project.pairs.filter(([id]) => (condition(id) === "distinct_parent") === alternate);
  if (!pairs.length) return [];
  return inRepository(directory, project, async (f) => {
    const cases = prepareCases(f, { ...project, pairs });
    const parent = alternate ? distinctParent(f) : undefined;
    const observe = observePairs(f, undefined, true, parent);
    const base = { repository: project.project, revision: project.revision };
    const left = { ...base, directory: join(f.root, "left") };
    const right = { ...base, directory: join(f.root, "right"), revision: parent ?? project.revision };
    const rows = [];
    for (const pair of cases) {
      const state = condition(pair.id);
      rows.push(await measureRangePair(pair, rangeInputs(pair, { left, right }, state), observe, state));
    }
    // No task edits exist on disk until both predictions are fixed for the whole fixture.
    return rows.map((row, i) => ({
      ...row, ...(parent ? { rightParent: parent } : {}), git: mergeBothWays(f, cases[i], parent)
    }));
  });
}

export async function collectRanges(directory, project) {
  const normal = await batch(directory, project, false);
  const alternate = await batch(directory, project, true);
  const rows = [...normal, ...alternate];
  assert.deepEqual(rows.map(({ id }) => id), project.pairs.map(([id]) => id));
  return { project: project.project, revision: project.revision, rows };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, group, name] = process.argv.slice(2);
  const project = rangeCases()[group].projects.find((item) => item.project === name);
  console.log(JSON.stringify(await collectRanges(resolve(directory), project)));
}
