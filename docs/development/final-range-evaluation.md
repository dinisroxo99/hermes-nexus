# Verified final edit intervals

On 15 December 2026 a comparison of 68 task pairs found that checking
individual edits in the final Git objects could remove **12 of 31 clean
merges from priority review** while keeping all 30 textual conflicts
flagged. The largest gain was on the 24 fresh pairs. Their precision rose
from 50% to 80%. These are controlled examples. The results describe
review priority after both draft commits exist.

The experiment runs offline. It preserves all 19 serialization
recommendations and changes no HTTP endpoint, grant or scheduling rule.

## Three review policies

The control is the [previous final draft inspection](draft-drift-evaluation.md).
It detects newly shared paths and restores review priority when a draft
changes. Both candidates start from that decision. An enclosing interval
covers the first through last edit on each side. The separate interval
rule compares each edit with every edit on the other side. Losing priority
counts as silence, so a dropped conflict would be counted as a miss.

| Group | Policy | Correct alerts | Clean reviews | Misses | Correct silences | Precision | Recall |
|---|---|---:|---:|---:|---:|---:|---:|
| Original 20 | All three | 8 | 9 | 0 | 3 | 47.1% | 100% |
| Draft drift 24 | Control | 10 | 10 | 0 | 4 | 50.0% | 100% |
| Draft drift 24 | Either interval rule | 10 | 7 | 0 | 7 | 58.8% | 100% |
| Fresh 24 | Control | 12 | 12 | 0 | 0 | 50.0% | 100% |
| Fresh 24 | Enclosing | 12 | 6 | 0 | 6 | 66.7% | 100% |
| Fresh 24 | Separate | 12 | 3 | 0 | 9 | 80.0% | 100% |

| Group and project | Detected conflicts | Control clean reviews | Enclosing | Separate |
|---|---:|---:|---:|---:|
| Original d3-array | 4/4 | 3 | 3 | 3 |
| Original Ramda | 4/4 | 6 | 6 | 6 |
| Draft drift d3-array | 5/5 | 4 | 2 | 2 |
| Draft drift Ramda | 5/5 | 6 | 5 | 5 |
| Fresh d3-array | 6/6 | 6 | 3 | 1 |
| Fresh Ramda | 6/6 | 6 | 3 | 2 |

The [preselected criteria](final-range-protocol.md) passed for both task
orders and merge directions. Both policies retained every detection and
introduced no alerts. On the original 20 pairs the only two eligible
checks found overlapping edits. The next group avoided the two clean
reviews of hidden shared files and the one harmless revision in d3-array.

### Why separate intervals helped

In the fresh d3-array case `interleaved`, one task changed lines 4 and 11
of `src/nice.js`. The other changed line 8. The enclosing interval covers
all three lines of interest, while the actual edits leave the middle
available. Git merged cleanly. The same geometry in Ramda and a revised
d3-array proposal account for the three additional reductions over the
enclosing rule. The corresponding revised Ramda case retained its
serialization recommendation.

All four new insertion and deletion cases at a neighboring edit boundary
conflicted. All four corresponding distant cases merged cleanly and lost
priority. Both same-gap insertion pairs conflicted. Two repeated-line
insertions admitted multiple equally good alignments. Both kept priority
even though Git merged them automatically.

## Evidence and bounds

The [new cases](../../scripts/benchmarks/final-range-cases.json) use eight
files outside the four earlier sets. In ten cases per project a task added
an undeclared shared file to a later draft. In another the declared edit
moved. The remaining declared pair was a stable collision. The two
[previous groups](draft-drift-results.json) retain their original
missing, stale and revised evidence. Removing only the new range field
must reproduce all 44 prior records, including the Git object IDs.

The [inspector](../../scripts/benchmarks/inspect-final-ranges.mjs) only
considers existing reviews of revised or newly shared work. Before and
after reading the objects it checks both checkout heads, parent revisions
and raw change records against the final inspection. It reads a common
base and two results per shared path, verifies Git blob hashes and
preserves whitespace and line endings. A pair has a total 256 KiB read
budget. Unsupported paths, incompatible parents, non-UTF-8 data, NULs,
missing evidence, read failures and changed bindings keep priority.
Optional read failures are recorded and fail the study control for an
expected verification. Failures of the independent Git merge oracle stop
the run.

The [alignment algorithm](../../scripts/benchmarks/final-blob-intervals.mjs)
accepts exact full-file equality first. Otherwise, it finds the longest
common subsequence of whole lines between each result and the original.
Prefix and suffix scores identify all line pairs that can belong to
any optimal alignment. If the union contains more pairs than one alignment
could use, the mapping is ambiguous. A comparison is bounded to one
million table cells and 32 changed intervals per side per file.

Intervals use zero-based half-open coordinates on the original text.
An insertion at gap `i` occupies `[i,i)`. Two intervals must leave at
least one unchanged line between them. Equality of endpoints counts as
contact. Every shared file must qualify. Neither rule sees merge results
or case labels when it makes its decision.

## Validation and limitations

Both request orders and both Git directions agreed on all recorded
outcomes. The 136 real merges therefore supply 68 observations.
The [full report](final-range-results.json) records per-pair intervals,
controls and confusion matrices. The project-specific counts matter
because some edits recur and the fresh set deliberately includes many
collisions. No model or hosted provider is needed for this deterministic
comparison.

A separate Python tally reproduced the classification counts. Enumeration
of all possible unchanged-line matches agreed with the algorithm on 930
ordered pairs of distinct binary line sequences up to length four. Tests
also cover checkout movement during reads, a competing second file and
missing or malformed objects. An initial syntax error in the blob hash
check was fixed before measurement. Two negative test setups were corrected
after one reused an unchanged boolean and the other compared a deliberately
altered verification count. The measured cases and rules stayed fixed.
Independent review prompted explicit fallback on optional Git read failures.

Of 19 remaining clean reviews, 12 reflect serialization, five lack usable
evidence and two have ambiguous alignments. The textual oracle cannot tell
whether these combinations preserve behavior. Test the original, each
individual edit and the combined tree against executable contracts before
considering any change to live review policy.

## Reproduce

Use Linux with Node 22.22.2, Git 2.43.0 and local copies of
[d3-array and Ramda](paired-edits.md#reproduce-grading-without-a-model).
The runner pins both revisions and uses disposable Git fixtures.

```bash
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node scripts/benchmarks/check-final-ranges.mjs "$projects" > "$out/report.json"
cmp "$out/report.json" docs/development/final-range-results.json
node --test --test-concurrency=2 tests/final-*.test.js tests/draft-*.test.js \
  tests/edit-range*.test.js tests/task-conflict*.test.js tests/shared-path-evaluation.test.js
```
