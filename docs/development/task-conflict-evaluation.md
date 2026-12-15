# Parallel task alerts compared with Git merges

On 15 December 2026, Nexus recommended serializing nine of 32 task pairs.
Five of those nine pairs conflicted in Git. Five additional conflicts received
no severity. Using serialization as the alert for a textual conflict gave
**55.6% precision and 50% recall**. Checking for a shared declared path found
all ten conflicts with the same precision on this sample.

The [comparison API](task-conflicts.md) identifies overlapping work and
dependencies. A scope overlap can justify review even when Git can combine
the edits automatically. Keep the two decisions separate.

## Primary results

The [frozen protocol](task-conflict-protocol.md) specifies the labels, alert
rules and denominators. Each row below scores the same 32 pairs. The Git
oracle recorded ten conflicts and 22 clean merges. Both prediction orders
and both merge directions agreed on every pair. The 64 merges therefore
provide 32 observations for scoring.

| Alert rule | True positives | False positives | Misses | True negatives | Precision | Recall | F1 | Accuracy |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Nexus recommends serialization | 5 | 4 | 5 | 18 | 55.6% | 50.0% | 52.6% | 71.9% |
| Nexus recommends serialization or revalidation | 5 | 8 | 5 | 14 | 38.5% | 50.0% | 43.5% | 59.4% |
| Declared paths intersect | 10 | 8 | 0 | 14 | 55.6% | 100% | 71.4% | 75.0% |

These scores count a missing alert as silence. None of the 32 comparisons
established complete coverage. Thirteen returned incomplete findings and
19 returned `not_evaluated`. There were no HTTP errors. A true negative in
the table only means the policy emitted no alert on a clean merge. It cannot
establish that concurrent execution is safe.

| Project and budget | Conflicts | Serialization alerts | Correct alerts | Misses | Abstentions | Precision | Recall |
|---|---:|---:|---:|---:|---:|---:|---:|
| d3-array, default 64 KiB | 5 | 1 | 1 | 4 | 15 | 100% | 20% |
| Ramda, default 64 KiB | 5 | 8 | 4 | 1 | 4 | 50% | 80% |
| d3-array, exploratory 128 KiB | 5 | 7 | 4 | 1 | 5 | 57.1% | 80% |

See the [individual predictions and Git evidence](task-conflict-results.json)
and [scores by project and direction](task-conflict-summary.json). In the
recorded predictions, `reverse: "same"` means the independently executed
reverse request returned the same recorded fields.

## Where the decisions differed

- **Shared writes.** All nine serialization alerts identified an actual shared
  write. There were 18 shared-write pairs, giving 100% precision and 50% recall
  against that label. Ten conflicted, six edited separate regions of a shared
  file and two included an identical edit plus a separate change. The latter
  eight merged cleanly. In Ramda, changing the empty case and numeric ordering
  in `source/median.js` triggered serialization despite a clean merge.
- **Dependencies.** Four of eight direct imports had corroborating distance-one
  evidence on both checkouts. All four were Ramda warnings. All eight merged
  cleanly. The dependency from `mean.js` to its consumer `median.js` is useful
  for choosing a regression test even though Git edits two different files.
- **Other files.** All six pairs without a direct import between the targets
  merged cleanly. The service returned no severity. Shared dependencies or
  behavioral interference remain possible.

The [separate scope replay](task-conflict-scopes.json) sent the original 64
intents through the scope builder to diagnose missing evidence. Both sides
of 15 d3-array pairs reported `scope_budget_exceeded`, including four conflicts.
In Ramda, both edits to `test/mean.js` reported `impact_not_evaluated` with
`source_limit` and `source_unavailable`. That pair accounted for the fifth
miss. Three other Ramda pairs lacked a verified shared write.

## Exploratory budget comparison

After observing the rejections, we repeated all 16 d3-array pairs with only
`limits.compactBytes` changed to 131072 on both requests. The [supplementary
report](task-conflict-d3-128k.json) preserves the same commits, merge outcomes
and clean tree hashes. The change recovered three conflicts, added three
alerts on clean merges and corroborated all four direct imports. Accuracy
stayed at 12/16. Both multi-file cases still returned `scope_rejected`.
This follow-up was selected after seeing the primary data. It is excluded
from the pooled scores. Production settings and runtime permissions are unchanged.

## Reproduce

Use Linux with Git 2.43.0, Node 22.22.2, a clean Nexus checkout and trusted
local clones of [d3-array and Ramda](paired-edits.md#reproduce-grading-without-a-model).
The [manifest](../../scripts/benchmarks/conflict-cases.json) pins both revisions.
No model, hosted provider or installed Hermes runtime is needed.

```bash
npm ci
projects=../edit-projects
out=$(mktemp -d)
node scripts/benchmarks/check-task-conflicts.mjs "$projects" > "$out/results.json"
node scripts/benchmarks/diagnose-task-conflicts.mjs "$projects" > "$out/scopes.json"
node scripts/benchmarks/check-task-conflicts.mjs "$projects" --d3-scope-128k > "$out/d3-128k.json"
node scripts/benchmarks/conflict-score.mjs "$out/results.json" "$out/d3-128k.json" > "$out/summary.json"
for file in results scopes d3-128k summary; do
  cmp "$out/$file.json" "docs/development/task-conflict-$file.json" || exit 1
done
node --test --test-concurrency=2 tests/task-conflict*.test.js tests/effective-task-scope*.test.js
```

The runner submits requests in memory through the production handler on
clean sibling fixtures. Each project completes its predictions before any
edit commits are created. Independent input preparation checks each anchor
and parses each changed module without executing it. The Git oracle uses
disposable clones, checks the exact changed paths and runs `git merge` in
both directions with `ort`. It validates `MERGE_HEAD`, exit status and
unmerged index entries. Temporary identities and paths are excluded from
the reports. Repeating the primary and scope runs reproduced identical files.
All 559 focused tests passed. During preparation a quantile edit matched two
locations. The anchor was narrowed before freezing the manifest or recording
any predictions. No measured pair was removed.

The edits are controlled examples on real source trees. The sample contains
fully specified paths and deliberately includes collisions. It does not cover
renames, binary files, undisclosed writes or behavioral failures after a
clean merge. A useful next experiment is to surface unverified shared intent
when corroboration is unavailable and measure its effect on fresh cases.
Preserve revalidation and keep scheduling decisions with Hermes.
