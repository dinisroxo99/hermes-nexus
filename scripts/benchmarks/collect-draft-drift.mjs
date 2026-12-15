import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { distinctParent, measureRangePair, rangeCases, rangeInputs } from "./collect-edit-ranges.mjs";
import { createDrafts, inRepository, mergeDrafts, prepareCases } from "./conflict-git.mjs";
import { observePairs } from "./conflict-observation.mjs";
import { draftDecision, inspectDrafts, observeDraft } from "./draft-inspection.mjs";

export function draftCases() {
  const prior = rangeCases();
  const bytes = readFileSync(new URL("./draft-drift-cases.json", import.meta.url));
  const casesSha256 = createHash("sha256").update(bytes).digest("hex");
  assert.equal(casesSha256, "dcb1d89fde682857176031954231d190cc18aa3af1a1fa8dc792763e5d51e4c6");
  const { projects } = JSON.parse(bytes);
  for (const [i, project] of projects.entries()) {
    for (const group of Object.values(prior)) {
      const original = group.projects[i];
      assert.deepEqual([project.project, project.revision], [original.project, original.revision]);
      const seen = new Set(Object.values(original.edits).map(([path]) => path));
      assert.ok(Object.values(project.edits).every(([path]) => !seen.has(path)));
    }
  }
  return { replay: prior.fresh, challenge: { casesSha256, projects } };
}

async function predictAll(f, project, parent) {
  const cases = prepareCases(f, project);
  const observe = observePairs(f, undefined, true, parent);
  const base = { repository: project.project, revision: project.revision };
  const left = { ...base, directory: join(f.root, "left") };
  const right = { ...base, directory: join(f.root, "right"), revision: parent ?? project.revision };
  const plans = [];
  for (const pair of cases) {
    const condition = project.conditions?.[pair.id] ?? "complete";
    const inputs = rangeInputs(pair, { left, right }, condition);
    const request = project.neutralIntents ? ({ left, right }) => observe({
      id: "trial-" + plans.length,
      left: { title: "Update implementation", paths: left.paths },
      right: { title: "Update implementation", paths: right.paths }
    }) : observe;
    const row = await measureRangePair(pair, inputs, request, condition);
    if (parent) row.rightParent = parent;
    plans.push({ pair, inputs, row });
  }
  return plans;
}

function readPair(f, drafts, withhold) {
  const a = observeDraft(f, drafts.dir, drafts.left);
  const b = withhold ? null : observeDraft(f, drafts.dir, drafts.right);
  assert.ok(a && (withhold || b), "An expected draft could not be inspected");
  return [a, b];
}

function checkpoint(plan, observed) {
  const { row, inputs } = plan;
  const [a, b] = observed;
  const inspection = inspectDrafts(inputs, observed);
  const reversed = inspectDrafts([inputs[1], inputs[0]], [b, a]);
  assert.deepEqual(reversed, { ...inspection, left: inspection.right, right: inspection.left });
  const forward = draftDecision(row.prediction.forward, row.proposal, inspection);
  const other = row.prediction.reverse === "same" ? row.prediction.forward : row.prediction.reverse;
  const reverse = draftDecision(other, row.proposal, reversed);
  return { observed, inspection, forward, reverse };
}

function evaluate(f, plan, change, { control, probe }) {
  const { row, pair } = plan;
  const parent = control === "alternate_right_parent" ? distinctParent(f) : row.rightParent;
  const withhold = control === "unavailable_right";
  const late = change?.stage === "last";
  const initial = late ? { ...pair, id: pair.id + "-initial" } : change?.pair ?? pair;
  const firstDrafts = createDrafts(f, initial, parent);
  const first = checkpoint(plan, readPair(f, firstDrafts, withhold));
  const finalDrafts = late ? createDrafts(f, change.pair, parent) : firstDrafts;
  const final = checkpoint(plan, readPair(f, finalDrafts, withhold));
  const ranges = probe?.(f, finalDrafts, {
    expected: plan.inputs.map((input) => input.revision), final,
    serialize: row.prediction.forward.recommendedAction === "serialize"
  });
  // No merge has taken place in either direction when the final priority is recorded.
  const git = mergeDrafts(f, finalDrafts);
  return { row: { ...row, first, final, ...(probe ? { ranges } : {}), git }, finalDrafts };
}

// Allow a paired timing run to reuse a fixed set of verified Git objects.
// The caller owns the disposable repository until all measurements finish.
export async function collectTrials(f, project, probe, parent) {
  const plans = await predictAll(f, project, parent);
  const variants = Object.entries(project.changes ?? {}).map(([id, [, kind, a, b]]) => [id, kind, a, b]);
  const changes = prepareCases(f, { ...project, pairs: variants });
  const revisions = new Map(changes.map((pair) => [pair.id, { pair, stage: project.changes[pair.id][0] }]));
  return plans.map((plan) => evaluate(f, plan, revisions.get(plan.row.id), {
    control: project.controls?.[plan.row.id], probe
  }));
}

async function batch(directory, project, alternate, { probe, afterMerge }) {
  const pairs = project.pairs.filter(([id]) => (project.conditions?.[id] === "distinct_parent") === alternate);
  if (!pairs.length) return [];
  return inRepository(directory, project, async (f) => {
    const parent = alternate ? distinctParent(f) : undefined;
    const trials = await collectTrials(f, { ...project, pairs }, probe, parent);
    // Keep executable checks separate from predictions and the two Git oracles.
    if (afterMerge) {
      for (const { row, finalDrafts } of trials) row.contracts = await afterMerge(f, row, finalDrafts);
    }
    return trials.map(({ row }) => row);
  });
}

export async function collectDrafts(directory, project, probe, afterMerge) {
  const normal = await batch(directory, project, false, { probe, afterMerge });
  const alternate = await batch(directory, project, true, { probe, afterMerge });
  const rows = [...normal, ...alternate];
  assert.deepEqual(rows.map(({ id }) => id), project.pairs.map(([id]) => id));
  return { project: project.project, revision: project.revision, rows };
}

if (process.argv[1] === import.meta.filename) {
  const [directory, group, name] = process.argv.slice(2);
  const project = draftCases()[group].projects.find((item) => item.project === name);
  console.log(JSON.stringify(await collectDrafts(resolve(directory), project)));
}
