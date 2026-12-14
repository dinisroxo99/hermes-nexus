# One correction after an executable example fails

Freeze this protocol before collecting corrections on 14 December 2026. Can seeing the
actual result of a failed public check improve acceptance over an equally bounded review?
This is a development experiment with known prior failures. Keep all original attempts
in the [first study](paired-examples-results.md) and never replace them with corrections.

## Eligibility

Take every completed Examples reply that produced a two-file patch and failed the first
public provider check. This leaves two distinct starting points. Both original 1.5B Ramda
turns stopped. The 7B d3-array replies repeated a call. Compact at 7B on Ramda did not
change the expressions. The only other executable answer was an identical 1.5B d3-array
patch under Compact. Do not count it twice or import the Compact prompt.

| Task | Original session | Primary model | Transfer model |
|---|---|---|---|
| d3-array | `examples-1p5b-d3-leastindex-examples` | 1.5B | 7B |
| Ramda | `examples-7b-ramda-mean-examples` | 7B | 1.5B |

The [correction builder](../../scripts/benchmarks/feedback_study.py) pins both original
proposal digests. Rebuild the Nexus direct import and both sources, compare the first
inputs, validate Named and reapply the two expressions to the pinned tree. Measure the
first visible change example on the resulting provider. Require a failed check with a
bounded scalar result. Keep the hidden outcomes, references, caller failures, test names
and upstream tests out of both questions. Do not read a previous outcomes file to construct
a question.

## Treatment and controls

For each task and model create two fresh questions with the original Examples prefix,
the same previous proposal and a single request to review it. Retain the original request,
original source files, Named grammar and the three public assertions. Review receives
no test result. Feedback adds one line with the failed call, returned value and
expected value. Use the same user channel and never append a separate system message.
Verify the full first user message in private replay. Count both standalone prefixes
including the final newline against the same 192-token ceiling. Feedback can add tokens.

Run Review then Feedback on d3-array, Feedback then Review on Ramda, in each model.
Use the same [local Hermes and llama.cpp settings](paired-once-protocol.md), fresh clone,
home and server per turn, no tools, seed 42, temperature zero, 160 output tokens,
110-second run and 135-second worker limits. Eight sessions total. Never retry,
repair or select from multiple replies. Internal continuation calls remain visible.
Keep interruptions unscored and missing usage unknown.

## Decision

Use the prior evaluator and controls unchanged. Require both edits and exactly one
unconditional provider call at the edited site. An edit identical to the bad proposal
still runs on the original tree. Full acceptance requires every hidden change, preservation
and invocation probe to pass. Independently track whether the public provider check
passes, the patch is identical, the caller regresses and the original Mocha tests pass.
Report added model tokens and combined first plus correction totals where measured.

Compute Feedback wins, losses and token differences only for complete pairs. The two
same-model pairs are primary. A missing primary observation makes the primary decision
incomplete. Advance to a fresh study only if both primary pairs complete with at least
one full acceptance win for Feedback and no loss. Otherwise retain Review as the control.
The two cross-model pairs are descriptive and cannot replace a missing primary pair,
change the decision or establish a model ranking. No production settings change.
