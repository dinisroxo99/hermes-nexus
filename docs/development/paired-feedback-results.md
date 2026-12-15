# Can one measured failure help a model correct a two-module edit?

**Decision on 15 December 2026** — Incomplete. Five of eight scheduled corrections
reached a model. All five finished and none passed. Three 7B requests timed out
during server startup. They have no reply, score or observed usage. Only one of
the two primary pairs is complete. Keep Review as the control, retain Named and
leave production settings unchanged. These two selected failures cannot establish
a model ranking or an effect on fresh tasks.

## Correcting the model's own answer

[Both starting patches](paired-examples-results.md) passed the invocation probes
but broke their public examples and hidden contracts. The new comparison gives
both arms the same bad proposal and an opportunity to correct it once. Only
Feedback sees what the original code change actually returned.

| Project and model | Public result supplied to Feedback | Review | Feedback |
|---|---|---|---|
| d3-array 1.5B | `leastIndex([null, NaN])` returned `true`, expected `null` | Same regression, 1,103 tokens | Same regression, 1,124 tokens |
| Ramda 7B | `mean([1024, 3072])` returned 2,097,152, expected 2 | Server startup timeout | Unchanged provider, 1,537 tokens |

Both d3-array answers repeated the original patch byte for byte. The provider
returned a boolean and the caller compared that value with −1. Each passed all
five invocation probes, zero of five requested behavior checks, three of eight
provider preservation checks and one of eleven caller checks. Feedback added
21 tokens. Including the first attempt, Review cost 2,169 tokens and Feedback
cost 2,190. A correct call count alone cannot guarantee a compatible return value.

On Ramda the 7B Feedback answer kept `total / size` and proposed `result / 1024`
in the caller. The provider edit is mandatory, so the evaluator rejected the pair
before applying it. This path cost 3,013 tokens including the first proposal.
There is no paired token difference for this task.

## Correcting the other model's answer

| Project and correcting model | Review | Feedback |
|---|---|---|
| Ramda 1.5B | Two uses of `result`, 1,523 tokens | Three uses of `result`, 1,562 tokens |
| d3-array 7B | Server startup timeout | Server startup timeout |

The two Ramda transfers would both duplicate the provider call. Both failed the
Named validation before application. Feedback added 39 tokens. Transfers are
descriptive only. No hidden checks ran against rejected answers.

## Separate 7B startup check

The [supplementary protocol](paired-feedback-startup-protocol.md) selects only the
three questions that never reached a worker. It pins the original 7B report, checks
the rebuilt inputs against it and assigns fresh session IDs. The server readiness
limit rose from 150 to 600 HTTP checks. The generation limit stayed at 110 seconds
and the worker limit at 135 seconds. The check did not resend Ramda Feedback.

| Task and arm | Time to readiness | Execution | Correction tokens | Outcome |
|---|---:|---|---:|---|
| d3-array Review | 47.330 s | Completed | 1,097 | Repeated regression |
| d3-array Feedback | 12.200 s | Completed | 1,155 | Different patch, same failed checks |
| Ramda Review | 126.665 s | Completed | 1,507 | Unchanged provider |

All three workers completed. Neither d3-array patch fixed the public example.
Feedback changed both comparisons from `== -1` to `== null`. It still returned
a boolean, passed all five invocation probes and failed ten of eleven caller
checks. Ramda Review returned the same expressions seen in the original Feedback
answer. That observation is descriptive only.

Hermes added a calendar reminder to d3-array Feedback when the date changed
during collection. The 58-token difference includes this extra system text.
It cannot be attributed to the feedback alone.

Readiness measures elapsed server setup, independent of model
generation. A poll count has no fixed duration. This check cannot identify why the
original servers timed out. The original decision stays incomplete. Ramda has no
paired result in this check. Do not combine the two runs.

See the [supplementary proposals](paired-feedback-startup-7b-proposals.json),
[separate scores](paired-feedback-startup-7b-outcomes.json) and
[collector](https://github.com/dinisroxo99/hermes-nexus/commit/e15e35ad40e326d46369d0adb6cc58ff0b4bd138).

## Audit and reproduction

The [correction protocol](paired-feedback-protocol.md) froze the seed sessions, order,
budget, eligibility and decision rule before inference. The inputs come from the original
[1.5B](paired-examples-1.5b-proposals.json) and [7B](paired-examples-7b-proposals.json)
proposals. Their digests are pinned. The [builder](../../scripts/benchmarks/feedback_study.py)
reconstructs the direct import with Nexus, checks the previous prompt hash and applies the
validated prior answer in a disposable copy. The [public probe](../../scripts/benchmarks/feedback-probe.mjs)
calls only the provider with the declared example input. It accepts a failed result that
is a boolean or a safe integer and discards error text. Both arms use the unmodified
files in a fresh clone. Neither receives a hidden assertion, reference expression or
prior outcome report.

Both local Qwen2.5-Coder-Instruct Q4_K_M models received the same two prior answers under
the original Named grammar. Review and Feedback use the same request, three public examples,
earlier proposal and instruction to revise it once. Feedback adds a line with the first
public failure. The standalone prefixes including the newline cost 88 and 105 tokens
for d3-array, 113 and 143 for Ramda, below the cap of 192. Six CPU threads, seed 42,
temperature zero, 160 output tokens and the same run and worker timeouts apply to both
arms. A new server and home were used for each turn. No tools or study retries were enabled.

The [grader](../../scripts/benchmarks/grade_examples.py) rechecks each first answer separately
from its corrections. It retains primary and transfer comparisons separately in each
outcomes file. `totalTokens` counts the correction only. `combinedTokens` is the cost of
one path through the original and the correction. Never add those path totals across arms
or models because the starting answers were reused. Missing usage remains unknown.

| Model making the correction | Inputs and replies | Controls and hidden scores |
|---|---|---|
| 1.5B | [Proposals](paired-feedback-1.5b-proposals.json) | [Outcomes](paired-feedback-1.5b-outcomes.json) |
| 7B | [Proposals](paired-feedback-7b-proposals.json) | [Outcomes](paired-feedback-7b-outcomes.json) |

The [published collector](https://github.com/dinisroxo99/hermes-nexus/commit/3f2f2074388fda52f012cfee2705a20d19325aef)
has the same tree as the local revision recorded in proposals. The original, provider-only,
caller-only and reference controls use the [unchanged checks](paired-examples-results.md#controls-and-evidence).
The references passed all 57 hidden checks including the early return in empty median,
and all nine upstream caller tests. Upstream compatibility covers four Mocha files.
The new provider behavior intentionally supersedes four upstream expectations.

Private replay verified the first messages, answers and usage of the five
original replies and the three supplementary replies. In the original study the
system prompts agreed within each model after accounting for temporary paths.
In the supplementary study a local comparison also had to account for the
14–15 December start dates and one additional date reminder. The stored digests
cover the unmodified prompts. No runtime setting or token count was adjusted
to remove these differences.

Public replay reproduced all five reports, including the two earlier Examples
reports, with the three private verification flags off. It checks the prompts
rebuilt from public inputs, controls, grades and reported counts. Without native
snapshots it cannot establish which messages were delivered or verify billing.

To replay without a model, use a clean checkout with Node 22, Python 3.12 and the
[pinned projects and tools](paired-edits.md#reproduce-grading-without-a-model).
Install Nexus dependencies with `npm ci` and keep the original proposals in place. Use new output directories.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/grade_examples.py --feedback --projects ../edit-projects \
    --tools ../edit-tools --proposals "docs/development/paired-feedback-$size-proposals.json" \
    --output "../feedback-replay-$size" || test $? = 2 || exit 1
  test -s "../feedback-replay-$size/result.json" || exit 1
done
python3 -B scripts/benchmarks/grade_examples.py --feedback --startup-check \
  --projects ../edit-projects --tools ../edit-tools \
  --proposals docs/development/paired-feedback-startup-7b-proposals.json \
  --output ../feedback-startup-replay-7b || test $? = 2 || exit 1
test -s ../feedback-startup-replay-7b/result.json || exit 1
python3 -B -m unittest discover -s tests -p 'test_feedback*.py'
node --test tests/feedback-probe.test.js
```

The `first-attempts`, `patches` and `references` directories contain the original proposed
edits, executable corrections and operator references respectively. Identical patches
within one directory share a file. Count trials from the rows in `result.json`.
An incomplete run can exit 2 with a saved report. Inspect execution states before using it.

For fresh inference use the [original local setup](paired-examples-results.md#reproduce).
Add `--feedback` to `example_sessions.py`, use a new output directory per model, and
pass the resulting proposals to the grading command above with `--sessions` pointing
to that run's private sessions directory. To reproduce the supplementary collection, use
`--feedback --startup-check --model-size 7b` with the original 7B proposals still in the
repository and a separate output directory. Do not publish the SQLite snapshots. Use
only trusted pinned sources. Temporary clones and VM contexts do not confine host code.
