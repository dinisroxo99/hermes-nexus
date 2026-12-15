# Preventive advice for shared task paths

On 15 December 2026 the [comparison endpoint](task-conflicts.md) gained
an optional `sharedPathAdvisory` for inconclusive task scopes. A client
that surfaces it alongside serialization recommendations would have
caught every textual conflict in both samples. **Keep the hint informational.**
On fresh tasks the extra reviews split evenly between conflicts and clean
merges. Making the hint a scheduling constraint would delay useful parallel
work.

## What changed

The handler compares permitted paths explicitly declared by both tasks
when an otherwise bound scope exceeds its budget or Impact cannot evaluate
it. It checks project, repository, worktree and revision identity and
rechecks both Impact snapshots. A candidate can cost two additional Impact
observations. The path is untrusted text. A collection limit can leave its
existence unknown. Even an observed file gives no proof of a future write.

The HTTP result keeps null severity, empty overlaps, mandatory revalidation
and the recommendation to reobserve. The non-HTTP comparison, worker guard,
permissions, scheduler and 64 KiB default scope budget are unchanged.

## Comparison with Git

The [protocol](shared-path-protocol.md) and [16 new cases](../../scripts/benchmarks/shared-path-holdouts.json)
were fixed before running either handler on the new pairs. All targets
in that set are new relative to the 32 [previous pairs](task-conflict-evaluation.md).
The baseline counts only serialization. The combined policy also counts
the new advice. Both exclude dependency warnings.

| Pairs | Alert policy | Correct alerts | False alarms | Misses | Correct silences | Precision | Recall |
|---|---|---:|---:|---:|---:|---:|---:|
| Previous 32 | Baseline | 5 | 4 | 5 | 18 | 55.6% | 50.0% |
| Previous 32 | Combined | 10 | 8 | 0 | 14 | 55.6% | 100% |
| Fresh 16 | Baseline | 1 | 1 | 5 | 9 | 50.0% | 16.7% |
| Fresh 16 | Combined | 6 | 6 | 0 | 4 | 50.0% | 100% |

Both groups passed the exploratory rule of at least one recovery, no lost
alerts, at most one extra false alarm per recovery and no more than five
percentage points of precision loss. The cost ratio was selected for this
study without an operator-supplied cost model. It was 4/5 on the previous
pairs and 5/5 on the fresh ones. The decision applies to each group as a
whole. For instance, fresh d3-array had no baseline alerts, so its baseline
precision is undefined.

| Set | Project | Baseline correct / false | Recovered | Extra false alarms | Advice with an unobserved source |
|---|---|---:|---:|---:|---:|
| Previous | d3-array | 1 / 0 | 4 | 4 | 0 |
| Previous | Ramda | 4 / 4 | 1 | 0 | 1 |
| Fresh | d3-array | 0 / 0 | 3 | 3 | 0 |
| Fresh | Ramda | 1 / 1 | 2 | 2 | 4 |

The share of **clean merges** triggering review grew from 4/22 to 8/22
and from 1/10 to 6/10. Every clean merge involving a shared file triggered
the combined policy. Six of the nine extra false alarms across both groups
involved disjoint edits and three involved identical edits. No disjoint-file
pair received an advisory. All five hints with unobserved sources were in
Ramda and three of those pairs conflicted. Omitting these hints would miss
those three conflicts.

The original 19 and 14 results without a severity stayed unclassified.
Of these, ten and four respectively also lacked an advisory. Neither silence
nor an inconclusive result means it is safe to merge. The [full report](shared-path-results.json)
includes both orders, per-project counts and each pair's paths, prediction
and Git verdict. All requests returned HTTP 200. Both orders agreed on all
recorded fields and both merge directions agreed on all 48 outcomes. Each
pair contributes once to the scores.

## Reproduction

Use Linux, Node 22.22.2, Git 2.43.0 and local copies of [d3-array and Ramda](paired-edits.md#reproduce-grading-without-a-model)
at the pinned revisions. Each project and group runs in its own disposable
fixture. The runner obtains both predictions before constructing competing
commits. The [Git oracle](task-conflict-protocol.md) executes 96 real merges
with `ort` and verifies the exit status, merge state and unmerged index.

```bash
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node scripts/benchmarks/check-shared-path-advisory.mjs "$projects" > "$out/report.json"
cmp "$out/report.json" docs/development/shared-path-results.json
node --test --test-concurrency=2 tests/task-conflict*.test.js tests/effective-task-scope*.test.js tests/shared-path-evaluation.test.js
```

Removing just the optional field must reproduce every recorded prediction
and Git result from the [prior report](task-conflict-results.json) and the
digest of a separate fresh-pair run on the prior handler. The runner rejects
drift. To regenerate that second control from the repository's history, use
the same shell and pinned projects as above.

```bash
base=22616ac41405fc79a7d596b49aff89bd8eb579a2
mkdir "$out/control"
git archive "$base" | tar -x -C "$out/control"
cmp package-lock.json "$out/control/package-lock.json"
ln -s "$PWD/node_modules" "$out/control/node_modules"
manifest=$PWD/scripts/benchmarks/shared-path-holdouts.json
(
  cd "$out/control" || exit 1
  node --input-type=module - "$projects" "$manifest" <<'NODE'
import { readFileSync } from "node:fs";
import { collectProject } from "./scripts/benchmarks/check-task-conflicts.mjs";
const results = [];
for (const project of JSON.parse(readFileSync(process.argv[3])).projects) {
  results.push(await collectProject(process.argv[2], project));
}
console.log(JSON.stringify(results, null, 2));
NODE
) > "$out/control.json"
echo "d222f9f36eebffc50967de697177e4e320f696c8afa9667c2799f7c7e21be1dd  $out/control.json" | sha256sum -c -
```

These are controlled edits on real public code with fully declared paths.
The sample deliberately contains many collisions and reuses two projects.
It cannot estimate the prevalence or cost of conflicts in live work.
Git can also merge code with incompatible behavior. The next comparison
should test whether revision-bound edit ranges and identical change
detection can reduce clean-merge reviews without losing the recovered cases.
