# Four strategies on four new two-module changes

On 14 December 2026 **none of the 28 scored replies passed**. Hermes stopped four more
attempts for repetition. All 28 completed replies followed the Named format and parsed.
Only 11 produced a testable change to both files. All 11 broke a caller contract.

The [frozen protocol](paired-named-protocol.md) held the prompt and grammar fixed across
Baseline, Full, Compact and Adaptive. It used the Named format selected during
[calibration](paired-format-results.md) with one tool-free attempt per strategy, task and
model. Both files and edit sites were supplied. The four tasks used eight new edit sites
on pinned copies of d3-array and Ramda. The tasks differ from the earlier studies, so
differences across studies cannot establish an effect of changing formats.

## First attempts

Accepted and syntax counts use completed attempts. The call column covers only replies
with an editable `result` alias. The six completed percentile replies edit an argument
inside a fixed call. Regressions use only patches actually run, counting each attempt once.

| Model | Strategy | Accepted | Unscored | Valid syntax | Call kept | Tested | Caller regressions |
|---|---|---:|---:|---:|---:|---:|---:|
| 1.5B | Baseline | 0/3 | 1 | 3/3 | 2/3 | 0 | n/a |
| 1.5B | Full | 0/2 | 2 | 2/2 | 1/2 | 1 | 1/1 |
| 1.5B | Compact | 0/3 | 1 | 3/3 | 2/2 | 1 | 1/1 |
| 1.5B | Adaptive | 0/4 | 0 | 4/4 | 2/3 | 3 | 3/3 |
| 7B | Baseline | 0/4 | 0 | 4/4 | 1/3 | 2 | 2/2 |
| 7B | Full | 0/4 | 0 | 4/4 | 1/3 | 1 | 1/1 |
| 7B | Compact | 0/4 | 0 | 4/4 | 1/3 | 1 | 1/1 |
| 7B | Adaptive | 0/4 | 0 | 4/4 | 1/3 | 2 | 2/2 |

| Model | Task | Baseline | Full | Compact | Adaptive |
|---|---|---|---|---|---|
| 1.5B | `minIndex` | Unchanged | Regression | Regression | Regression |
| 1.5B | `quantile` | Stopped | Stopped | Unchanged | Regression |
| 1.5B | `all` | Unchanged | Missing call | Unchanged | Missing call |
| 1.5B | `times` | Missing call | Stopped | Stopped | Regression |
| 7B | `minIndex` | Duplicate call | Duplicate call | Duplicate call | Duplicate call |
| 7B | `quantile` | Regression | Regression | Regression | Regression |
| 7B | `all` | Regression | Unchanged | Unchanged | Regression |
| 7B | `times` | Duplicate call | Duplicate call | Duplicate call | Duplicate call |

“Unchanged” means at least one of the two edits was unchanged. Those six answers and
11 invalid calls failed before patching. The four stopped sessions remain unscored.
All checkouts stayed clean during inference, all native tool counts were zero and all
11 tested proposals stayed inside their grants. Each used a disposable checkout.

## What failed

At 1.5B the five tested patches passed **0/33** new-behavior checks and **12/44** caller
checks. At 7B six patches passed **32/36** new-behavior checks and **17/50** caller checks.
These totals count assertions across tested attempts, including repeated identical patches.
Different patches reached execution on each model, so these fractions do not estimate
a model-wide improvement.

The clearest case is `quantile`. Every 7B arm supplied `p / 100`, passing all seven change
and eight provider preservation checks. All four failed the same six of eight caller checks.
Full and Adaptive both returned the following pair.

```text
provider: p / 100
caller: half == 0.5
```

The second expression evaluates to true, which becomes 1%. The caller needs 50 to retain
the median. Separately, every 7B answer for `minIndex` and `times` used `result` twice.
Expanding that alias could repeat the original call. All eight were rejected before execution.

## Measured usage

The four-arm totals below use only tasks with completed, measured replies in every arm.
The 1.5B rotation has two such tasks, `minIndex` and `all`. The 7B rotation has all four.
The last column restricts both models to the same two tasks. Native cache reads and writes
were zero for all completed sessions. Times sum worker durations for the matched rows.

| Model | Strategy | Matched tasks | Input | Output | Total tokens | Seconds | Same two tasks, tokens |
|---|---|---:|---:|---:|---:|---:|---:|
| 1.5B | Baseline | 2 | 2,611 | 19 | 2,630 | 19.75 | 2,630 |
| 1.5B | Full | 2 | 2,927 | 24 | 2,951 | 19.03 | 2,951 |
| 1.5B | Compact | 2 | 2,633 | 26 | 2,659 | 19.95 | 2,659 |
| 1.5B | Adaptive | 2 | 2,724 | 23 | 2,747 | 19.50 | 2,747 |
| 7B | Baseline | 4 | 5,563 | 77 | 5,640 | 193.27 | 2,631 |
| 7B | Full | 4 | 6,218 | 68 | 6,286 | 190.19 | 2,961 |
| 7B | Compact | 4 | 5,616 | 71 | 5,687 | 154.26 | 2,659 |
| 7B | Adaptive | 4 | 5,791 | 93 | 5,884 | 166.47 | 2,761 |

All pairwise acceptance comparisons had zero wins and zero losses. Adaptive had three
scored pairs against each of Baseline and Compact at 1.5B, and four at 7B. Its median
per-task token delta against Baseline was +73 at 1.5B and +60.5 at 7B. Against Compact
the deltas were +52 and +49.5. At 7B Compact used 599 fewer tokens than Full (9.5%)
and 47 more than Baseline (0.8%). These small samples support no quality ranking.

Both tokenizers reproduced the recorded evidence lengths. Baseline added zero tokens,
Full 157–167, Compact 14–16 and Adaptive 54–68 under a 192-token ceiling. The median time
to build the shared evidence was 152.0 ms at 1.5B and 156.8 ms at 7B. The machine also
ran verification work during collection. Timing is descriptive.

The 28 completed sessions each recorded one model call. The four 1.5B interruptions
reported seven calls in the worker and zero persisted counters. Their token use is
unknown. No attempt was rerun to fill the missing data.

## Controls and a missed case

The original sources and the caller-only edits failed all 23 requested-change
checks. The original source passed the 64 preservation checks. Changing only the provider
broke 19 caller checks. With both reference edits, all 87 primary checks passed.

| Task | New behavior | Provider preserved | Caller preserved | Caller failures with provider only | Extra probes passed |
|---|---:|---:|---:|---:|---:|
| `minIndex` and `leastIndex` | 7 | 7 | 9 | 6 | 66/66 |
| `quantile` and `median` | 7 | 8 | 8 | 6 | 27/27 |
| `all` and `none` | 4 | 7 | 9 | 3 | 66/67 |
| `times` and `repeat` | 5 | 7 | 9 | 4 | 33/33 |

The eight original Mocha files passed 68/68 tests on unmodified sources. All 30 caller tests
passed on the references. The provider tests passed 19/38, with 10 failures for `minIndex`,
eight for `quantile` and one for `all`. These tests still expect the original APIs.
The complete upstream suites were outside the study.

The supplemental checks exposed a limitation in the `ramda-all` reference. When a matching
predicate empties the array, `result || size === 0` observes its length after the mutation.
It returns true where `none` should return false. A separate experiment with
`(size === 0) !== result` passed the 67 extra probes but broke the upstream transducer test.

A manual fix in another clean clone saved the initial state before running the predicate.

```js
var wasEmpty = input.length === 0;
return all(_complement(fn), input) || wasEmpty;
```

With `return idx > 0;` in `all`, this passed 20/20 primary, 67/67 supplemental and 5/5 original
`none` tests. The original empty-list test for `all` still expects true. The extra local variable
falls outside the model's expression-only grant. This diagnostic is excluded from all scores.
The frozen reference and its failing probe remain in both public records.

## Decision

Keep the production defaults unchanged. Named made all completed replies parseable on these
tasks. It left a separate problem with preserving the original invocation. The next development
experiment should compare the current format with a caller grammar that requires exactly one
unconditional `result`, using independent calibration tasks. Keep argument-only callers separate,
include mutable predicates and transducers in controls, and measure regressions even when the
call is retained. Reserve new tasks for an evidence comparison after that calibration.

## Reproduce the comparison

| Model | First attempts and native counters | Scores, controls and diagnostics |
|---|---|---|
| 1.5B | [Proposals](paired-named-1.5b-proposals.json) | [Outcomes](paired-named-1.5b-outcomes.json) |
| 7B | [Proposals](paired-named-7b-proposals.json) | [Outcomes](paired-named-7b-outcomes.json) |

The [protocol and tests](paired-named-protocol.md) were frozen before dispatch. Both
rotations used base `cdaab03` plus the collection changes in [`9d48b4d`](https://github.com/dinisroxo99/hermes-nexus/commit/9d48b4dbb7d4fc1b958247c4c8302ab202cbd119).
The recorded implementation digest covers source bytes. To reconstruct it from that commit,
use CRLF for `cross_sessions.py` and `cross_study.py` and the Git blob bytes elsewhere.
The independently verified source hashes, protocol and evidence bindings are in each proposal file.

[Prepare the pinned projects and tools](paired-named.md#replay-without-inference) and run
the following from a clean Nexus checkout. A partial rotation returns 2. Inspect the report
to distinguish retained unscored attempts from unexpected errors.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/grade_named.py --projects ../edit-projects \
    --proposals "docs/development/paired-named-$size-proposals.json" \
    --tools ../edit-tools --output "../named-replay-$size" || test "$?" = 2 || exit 1
  cat "../named-replay-$size/report.md" || exit 1
done
python3 -B -m unittest discover -s tests -p 'test_named*.py'
node --test tests/named-*.test.js
```

Private replay checked SQLite snapshots for native model identity, tool counts, metadata and
usage, plus the base prompt and final answer for completed sessions. The public replay on
`e5953d3dd116cc96acd49a36205c8993def3ca62` reproduced all verdicts, controls, diagnostics and measured totals. It cannot
recheck private messages or counters. Extra system context is ephemeral, so the recorded
selection and digest do not independently establish delivery. Neither runtime retry counts,
human intervention rates nor monetary costs were measured reliably.
