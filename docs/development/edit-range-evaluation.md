# Proposed edit ranges and review priority

On 15 December 2026, a comparison of 68 task pairs found that complete
proposed edits could remove **12 clean merges from the priority queue**
while keeping all 22 detected textual conflicts. Nine reductions came
from the two earlier samples and three from the fresh sample. Both
methods missed two conflicts involving undeclared changes.

This was an offline simulation. Nexus still returns its existing
[shared-path advice](shared-path-advisory.md). The experiment changed
neither the API nor the guard, scheduler, grants or revalidation policy.

## Results

The control counts serialization recommendations and shared-path
advisories. The candidate retains every serialization recommendation and
lowers the priority of qualifying advisories. The group sizes below count
each pair once. Both task orders and both Git merge directions agreed on
every pair. All HTTP predictions returned 200.

| Pairs | Policy | Correct alerts | False alarms | Misses | Correct silences | Precision | Recall |
|---|---|---:|---:|---:|---:|---:|---:|
| Original 32 | Control | 10 | 8 | 0 | 14 | 55.6% | 100% |
| Original 32 | Candidate | 10 | 4 | 0 | 18 | 71.4% | 100% |
| Follow-up 16 | Control | 6 | 6 | 0 | 4 | 50.0% | 100% |
| Follow-up 16 | Candidate | 6 | 1 | 0 | 9 | 85.7% | 100% |
| Fresh 20 | Control | 6 | 12 | 2 | 0 | 33.3% | 75% |
| Fresh 20 | Candidate | 6 | 9 | 2 | 3 | 40.0% | 75% |

| Group | Project | Conflicts detected | Control false alarms | Candidate false alarms | Identical reductions | Separated reductions |
|---|---|---:|---:|---:|---:|---:|
| Original | d3-array | 5/5 | 4 | 0 | 1 | 3 |
| Original | Ramda | 5/5 | 4 | 4 | 0 | 0 |
| Follow-up | d3-array | 3/3 | 3 | 0 | 1 | 2 |
| Follow-up | Ramda | 3/3 | 3 | 1 | 1 | 1 |
| Fresh | d3-array | 3/4 | 6 | 3 | 1 | 2 |
| Fresh | Ramda | 3/4 | 6 | 6 | 0 | 0 |

All three groups met the frozen criteria in both directions. The rule
removed the nine additional false alarms reported in the earlier advisory
study. Across all groups 26 of 44 clean merges triggered priority review
under the control and 14 under the candidate. The reduction of 46.2%
is descriptive. Some edits recur, and the fresh set deliberately tests
unfavorable conditions. Only d3-array improved in that set.

## What the fresh cases show

- Both adjacent replacements conflicted in Git. The comparator retained
  them. One line of separation matters in this sample.
- The identical and separated drafts accounted for three clean-merge
  reductions on d3-array. On Ramda, all three corresponding pairs had
  serialization recommendations. The experiment preserved those decisions.
- Ten cases exercised five fallback conditions across two projects.
  Absent proposals preserved two correct alerts. Stale revisions, missing
  proposal files and different parents preserved six clean-merge alerts.
- In the two remaining cases the first task disclosed a secondary edit
  but hid the competing write to `src/map.js` or `source/drop.js`. Git
  reported both conflicts. Without a shared declared path neither method
  alerted. The candidate cannot repair an incomplete account of the work.

Before trying live prioritization, compare declared paths with actual
changes in an isolated draft. Test whether a once-identical or separated
proposal later changes in a way that makes it conflict. Restore the original
priority whenever the evidence changes. Treat the results here as an
opportunity to test this safeguard.

## Evidence and limits

The [frozen protocol](edit-range-protocol.md) specifies the review rule,
[20 new pairs](../../scripts/benchmarks/edit-range-cases.json) and decision
criteria. These pairs use 14 files outside both previous sets. The edits
are controlled JavaScript replacements on the same two public projects.
The result describes the opportunity when both drafts are available. It
does not measure how often authors provide faithful drafts at assignment
time. No model or hosted provider is needed for this deterministic test.

Each fixture collects Nexus predictions in both orders before applying
either task. The [collector](../../scripts/benchmarks/collect-edit-ranges.mjs)
gives the [comparator](../../scripts/benchmarks/edit-range-comparison.mjs)
only the repository, expected base revision, declared paths, independently
read original texts and disclosed proposals. It withholds case labels,
the Git verdict and the text of any hidden edit. The proposal mirrors the
later committed replacement except in the specified controls. An independent
parent commit adds one unrelated file to the right checkout in each
different-base case. Both tasks still share the pinned Git merge base.

Both proposals must cover all declared files exactly once, with matching
base revisions and original texts. The comparison accepts up to 32 files
and 256 KiB of original and proposed UTF-8 per task. It rejects NULs,
malformed text and excluded paths. It compares exact results first, then
finds one enclosing interval in the original file using common whole-line
prefixes and suffixes. The report uses one-based inclusive line numbers.
It retains line endings and requires an unchanged line between edits.
Adjacent and overlapping edits keep their priority. The distance rule
abstains on pure insertions or deletions. Collapsing multiple hunks into
one span can retain avoidable reviews. Repeated lines can make alignment
ambiguous.

A priority reduction requires all shared paths to qualify and full
agreement with an untruncated advisory. A lower priority counts as silence
in the evaluation so any missed conflict is visible. Even matching final
bytes offer no proof of behavioral compatibility. Do not infer safety from
a clean Git merge, a missing declaration or a lower priority.

## Reproduction

Use Linux with Node 22.22.2, Git 2.43.0 and local copies of
[d3-array and Ramda](paired-edits.md#reproduce-grading-without-a-model)
at the pinned revisions. No changes are made to those copies. The command
runs the three groups in separate processes, with disposable Git fixtures.

```bash
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node scripts/benchmarks/check-edit-ranges.mjs "$projects" > "$out/report.json"
cmp "$out/report.json" docs/development/edit-range-results.json
node --test --test-concurrency=2 tests/edit-range*.test.js tests/task-conflict*.test.js tests/shared-path-evaluation.test.js
```

The [report](edit-range-results.json) includes paths, revision identifiers,
bounded HTTP evidence, the range classification and both actual Git results
for each pair. The runner verifies the SHA-256 of the previous report and
requires all 48 prior observations to match after removing only the new
proposal field. As in the [original experiment](task-conflict-protocol.md),
a reverse prediction of `"same"` means the independently executed request
matched all fields retained for the forward order.

## Validation record

The first parallel collection wrapper returned exit status 1 after
writing all six observations. All six worker error logs were empty.
The cause of the wrapper status is unresolved. A separate run of the
documented command returned zero and reproduced the complete report
byte for byte. An independent tally from the raw rows agreed in both
directions. No cases were excluded or replaced.

Independent review found that a failed fallback control could leave the
aggregate decision positive. The final scorer checks each control before
approving a group. Regression tests deliberately corrupt control evidence
while preserving the confusion counts and require the decision to fail.
All 49 focused tests passed.
