# Real code changes on 14 December 2026

[Reproduce and inspect the patches](paired-edits.md) · [Initial protocol](paired-edit-protocol.md) ·
[Follow-up protocol](paired-edit-grammar.md)

## Four changes in two projects

These are requested edits in disposable copies. No change was submitted to either upstream project.
Three requests intentionally change the library contract. The numerical fix preserves it.

| Project and task | Requested behavior | New checks | Preservation checks | Original Mocha tests |
|---|---|---:|---:|---:|
| [d3-array](https://github.com/d3/d3-array/tree/94d4541626ae3ac6c847e3d4c6e31aca1a8879b4) · range | Infer a negative step for descending two-argument ranges | 6 | 12 | 15 |
| d3-array · ascending | Order null and undefined after other keys | 6 | 5 | 4 |
| [Ramda](https://github.com/ramda/ramda/tree/980b3bf7712adb8ad8b5d9b2c6aca525cb3cf143) · mathMod | Avoid loss of precision near the safe integer limit | 5 | 8 | 3 |
| Ramda · defaultTo | Extend the fallback to the exact empty string | 4 | 7 | 4 |

The original files failed all 21 new checks and passed all 32 preservation checks. The four
independently authored reference changes passed 21/21 and 32/32. The numerical fix also passed both
original-contract checks used in grading. Each positive control was applied with Git and tested on
the actual source module. Controls never enter model scores.

The original Mocha files passed 26/26 before editing. The mathMod reference passed all three of
its upstream tests. Each feature reference failed exactly one original test, as expected from the
requested contract change. The superseded behaviors are empty descending ranges, NaN for missing
keys, and preserving an empty string. These compatibility checks are separate from acceptance.

## Primary comparison

[Recorded proposals](paired-edit-proposals.json) · [Executable checks, controls and scores](paired-edit-outcomes.json)

Each arm completed all four attempts. All 16 answers were scored, with zero recorded tool calls.
Each input included the exact original file and replacement span. The full and compact arms added
different renderings of the original evidence. The adaptive arm added the same production-consumer
brief used in the earlier study. Its list was empty for range and mathMod, with partial coverage
still disclosed. This experiment supplies no evidence about discovering the right file.

| Arm | Accepted | Patches tested | Regressions | Total tokens over four tasks | Median paired token difference from baseline |
|---|---:|---:|---:|---:|---:|
| Baseline | 0/4 | 0 | Unknown | 13,361 | — |
| Full | 0/4 | 1 | 1 | 15,401 | +439.5 |
| Compact | 0/4 | 0 | Unknown | 14,825 | +316.5 |
| Adaptive | 0/4 | 0 | Unknown | 13,604 | +33.5 |

The full arm proposed `n < 3 ? -1 : +step` for range. It passed all six descending-range checks
and broke the existing ascending case. The unmodified upstream file confirmed two failing tests,
one for the intended contract change and one for the regression. **Testing only the requested new
behavior would have accepted this defective change.**

The other 15 submissions were outside the expression contract. Seven were function arguments.
Eight contained patch-shaped JSON whose snippets repeated the original code. They remained failed
attempts. No regression rate is available for an arm with no executed patch.

## Separate follow-up

[Constrained proposals](paired-edit-constrained-proposals.json) · [Constrained outcomes](paired-edit-constrained-outcomes.json)

All 16 additional sessions completed with tools disabled and expression generation constrained.
Each had one API call and no tool calls. The task prompts and the corresponding context digests
matched the primary run. Nine submissions produced testable patches. Seven repeated the original
expression, including all four attempts on ascending. No patch passed.

| Arm | Accepted | Patches tested | Regressions | Total tokens over four tasks | Median paired token difference from baseline |
|---|---:|---:|---:|---:|---:|
| Baseline | 0/4 | 2 | 1 | 4,064 | — |
| Full | 0/4 | 2 | 1 | 6,097 | +441 |
| Compact | 0/4 | 3 | 2 | 5,476 | +304.5 |
| Adaptive | 0/4 | 2 | 1 | 4,284 | +31.5 |

The four range edits passed all 15 original Mocha tests and failed every new descending case.
For mathMod, full and compact both suggested `m % p`. That passed all five new precision checks
but broke three preserved cases, including negative inputs. For defaultTo, compact and adaptive
both handled the empty string and lost the fallback for null and undefined. Baseline also broke
that fallback and missed the empty string. The five regressions each failed original Mocha tests.

Both sets of published proposals were graded again without a model or private session files.
The scores, check results, patch hashes and edited source hashes all reproduced. The original
runs also matched the retained native usage counters and the first user and final assistant messages.

## Interpretation and boundaries

No strategy improved first-attempt acceptance over baseline. Adaptive added the fewest tokens
of the three Nexus strategies at the median in each comparison. Keep the current defaults.
The next experiment should test whether examples of existing edge cases help preserve behavior.
Use fresh tasks and keep the acceptance tests private during inference. Repeat with a stronger
model as a separate comparison to distinguish model limitations from context selection.

This evaluation uses one attempt per task per arm and two small JavaScript libraries.
Path membership and caller information were the main added evidence. Most requests require reasoning
about local values and boundary conditions. Repeating the same tasks after observing format failures
is an exploratory diagnostic. A different tool inventory and a decoding grammar both change the agent
interaction. Comparisons across cohorts cannot isolate either change.

The model was Qwen2.5-Coder-1.5B Q4_K_M under the pinned Hermes runtime with CPU llama.cpp b12230.
Tokens come from native input, cache and output counters. Differences are medians of matched pairs.
Each run used a new server, home and detached checkout. Context preparation and server startup are
separate from agent wall time. Other validation shared the host. Timing and local cost metadata cannot
establish a production speedup or financial saving.

The stock guarded worker could not start without Bubblewrap. The experiment instead checks exact
grants in a standalone evaluator and gives the model no write tool. Its successful checks apply to
the observed patches. They cannot establish general runtime isolation. Repositories, tools and
contracts are pinned in the [reproduction instructions](paired-edits.md).
