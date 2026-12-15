# Checking draft changes before a merge

On 15 December 2026 the final draft inspection recovered both conflicts
missed in the [preceding study](edit-range-evaluation.md). On 24 new pairs
it recovered **three more conflicts than a single inspection**, at the cost
of one additional clean-merge review. One in two final alerts on the new
pairs still corresponded to a clean merge. Keep this experiment offline.

## Results

The [frozen protocol](draft-drift-protocol.md) defines four decisions.
The paths policy counts serialization or unverified shared-path advice.
Initial ranges apply the prior simulation to the proposed edits. The
first inspection checks the first two isolated draft commits. The final
inspection checks the exact commits submitted to the Git oracle. An alert
is counted as a request for review. A missed alert counts as silence,
including when a pair had insufficient evidence.

| Pairs | Decision | Correct alerts | False alarms | Misses | Correct silences | Precision | Recall |
|---|---|---:|---:|---:|---:|---:|---:|
| Previous 20 | Paths | 6 | 12 | 2 | 0 | 33.3% | 75% |
| Previous 20 | Initial ranges | 6 | 9 | 2 | 3 | 40.0% | 75% |
| Previous 20 | First inspection | 8 | 9 | 0 | 3 | 47.1% | 100% |
| Previous 20 | Final inspection | 8 | 9 | 0 | 3 | 47.1% | 100% |
| New 24 | Paths | 6 | 10 | 4 | 4 | 37.5% | 60% |
| New 24 | Initial ranges | 4 | 5 | 6 | 9 | 44.4% | 40% |
| New 24 | First inspection | 7 | 9 | 3 | 5 | 43.8% | 70% |
| New 24 | Final inspection | 10 | 10 | 0 | 4 | 50.0% | 100% |

Both groups passed the exploratory cost rule in both directions. Relative
to initial ranges the final check added no false alarms for two recoveries
in the replay, then five false alarms for six recoveries on the new cases.
All 17 serialization recommendations kept priority. Both task orders and
both Git directions agreed across the 44 pairs. All requests returned 200.

| Group and project | Initial detections | First inspection | Final inspection | Clean reviews at each of those three stages |
|---|---:|---:|---:|---|
| Previous d3-array | 3/4 | 4/4 | 4/4 | 3, 3, 3 |
| Previous Ramda | 3/4 | 4/4 | 4/4 | 6, 6, 6 |
| New d3-array | 1/5 | 3/5 | 5/5 | 0, 3, 4 |
| New Ramda | 3/5 | 4/5 | 5/5 | 5, 6, 6 |

### Why the last check matters

- The replay caught the hidden writes to `src/map.js` and `source/drop.js`.
  The true changed paths were visible in the first commits.
- On both new projects an additional write to a shared file appeared
  only in a later draft. In d3-array two initially identical edits to
  `src/union.js` also diverged. These three conflicts account for the
  difference between the two inspections. Ramda already had a serialization
  recommendation for its initially identical drafts.
- A harmless revision to `src/some.js` incurred the extra clean review.
  Relative to paths alone the final check added reviews for two previously
  hidden clean overlaps and avoided two reviews of unchanged d3-array drafts.
  The total of ten clean reviews therefore hides a change in which pairs
  were flagged.

## Measurement boundaries

The [new cases](../../scripts/benchmarks/draft-drift-cases.json) use 14
files absent from all 68 prior pairs. Only the 20 most recent pairs were
replayed. Removing the two inspection fields must recover every recorded
field for those pairs, including the Git object IDs. The other 48 records
remain in the [unchanged control](edit-range-results.json).

The [collector](../../scripts/benchmarks/collect-draft-drift.mjs) records
the initial HTTP predictions and proposed intervals before constructing
task commits. Late revisions use distinct versions with the same parent.
An independent parent adds an unrelated file for the stale-base control.
One right-hand draft per new project is withheld from both inspections.
The final decision precedes either merge. The [Git oracle](task-conflict-protocol.md)
checks exit status, merge state and unmerged index entries in both directions.
The 88 merges provide 44 scored pairs.

The [inspector](../../scripts/benchmarks/draft-inspection.mjs) uses
single-parent commits and NUL-delimited raw Git diffs inside disposable
fixtures. It accepts up to 32 regular-file replacements and compares
paths, expected parents and the original and proposed Git blob IDs.
These fixtures use SHA-1 repositories. Unexpected Git errors stop the
run. A change to either draft invalidates the simulated priority reduction.
Missing or incompatible observations fall back to the original path policy.
An additional review requires an observed path shared by both drafts
that at least one declaration omitted. A path change alone is insufficient.

The source projects are real. The timing, edits and omissions are
controlled examples, and some tasks recur. Exact pre-merge inputs are
available later than task assignment. The findings cannot establish how
often these events occur in practice. The trial excludes uncommitted
writes, merges with multiple parents, renames, file creation and deletion,
and behavioral regressions after clean merges. Nothing here changes the
HTTP contract, worker permissions, scheduling or execution.

Next, test whether newly computing ranges from verified final blobs can
avoid reviews of harmless revisions and omitted clean overlaps. Include
multi-hunk edits, repeated lines and changes at insertion boundaries.
Keep all serialization decisions and refuse priority reductions if the
final evidence is missing or changes.

## Reproduce

Use Linux with Node 22.22.2, Git 2.43.0 and local copies of
[d3-array and Ramda](paired-edits.md#reproduce-grading-without-a-model).
The runner pins both revisions and creates disposable repositories. This
deterministic Git comparison needs no model, Hermes installation or paid
provider. The [report](draft-drift-results.json) contains public paths and
Git identifiers, with no proposed source text or local checkout paths.

```bash
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node scripts/benchmarks/check-draft-drift.mjs "$projects" > "$out/report.json"
cmp "$out/report.json" docs/development/draft-drift-results.json
node --test --test-concurrency=2 tests/draft-*.test.js tests/edit-range*.test.js tests/task-conflict*.test.js tests/shared-path-evaluation.test.js
```

The documented command reproduced the initial report byte for byte.
A separate Python tally confirmed all confusion matrices in both orders.
An initial negative test replaced a time point's decision alongside its
observations and failed its assertion that the score was unchanged. After
restricting the artificial corruption to the observed commits, all 57
focused tests passed. No measured case or decision was changed.
