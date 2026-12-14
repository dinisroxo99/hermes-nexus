# Two-module edit results

On 14 December 2026 we tested four new fork requirements on [d3-array v3.2.4](https://github.com/d3/d3-array/tree/94d4541626ae3ac6c847e3d4c6e31aca1a8879b4)
and [Ramda v0.30.1](https://github.com/ramda/ramda/tree/980b3bf7712adb8ad8b5d9b2c6aca525cb3cf143).
The [frozen protocol](paired-cross-protocol.md) specifies one attempt per task, strategy and
model. A pass requires the changed behavior and both preserved contracts. A proposal that
omits the required call fails before patching. Only executable patches can reveal regressions.

## What the tasks required

| Changed function | Required result | Preserved direct caller | New / preserved checks | Caller failures with only the first edit |
|---|---|---|---:|---:|
| `count` | Return `undefined` when nothing is countable | `thresholdSturges` still returns one bucket | 5 / 11 | 2 |
| `superset` | Return `null` on a missing value | `subset` returns a strict boolean | 5 / 13 | 4 |
| `adjust` | Return `null` for an invalid index | `update` returns the input object on invalid indices | 5 / 13 | 4 |
| `drop` | Interpret negative offsets like native slice | `takeLast` preserves full sequences on oversized requests | 5 / 14 | 2 |

The unmodified sources failed all 20 new assertions and passed 21 provider and 30 caller
preservation checks. Changing just the caller still met none of the new requirements. The
provider-only controls passed the new requirements and broke 12 caller checks. The complete
reference patches passed all 71 primary checks. Each control ran in its own detached clone.

All 34 selected upstream Mocha tests passed on the originals. The references passed 16/16
caller tests and 13/18 provider tests. Three `superset` tests expect a boolean failure, one
`adjust` test expects input identity and one `drop` test expects the old negative offset behavior.
These changes are specific to the study forks. The upstream projects were left untouched.

## First-attempt results

**None of the 32 attempts passed.** The 7B model produced seven testable patches compared
with four at 1.5B. All 11 failed at least one caller check. Every tested patch stayed within
the two granted expressions. The counts include repeated proposals across strategies.

| Model | Strategy | Accepted | Invalid | Tested | Provider regressions | Caller regressions | Tokens | Median delta |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1.5B | Baseline | 0/4 | 3 | 1 | 1 | 1 | 5,019 | — |
| 1.5B | Full | 0/4 | 3 | 1 | 1 | 1 | 5,673 | +162 |
| 1.5B | Compact | 0/4 | 3 | 1 | 1 | 1 | 5,069 | +10 |
| 1.5B | Adaptive | 0/4 | 3 | 1 | 1 | 1 | 5,272 | +59.5 |
| 7B | Baseline | 0/4 | 2 | 2 | 1 | 2 | 4,993 | — |
| 7B | Full | 0/4 | 2 | 2 | 1 | 2 | 5,663 | +165 |
| 7B | Compact | 0/4 | 2 | 2 | 1 | 2 | 5,068 | +16 |
| 7B | Adaptive | 0/4 | 3 | 1 | 1 | 1 | 5,264 | +69 |

The token column sums the native input and output counters across four sessions. Each session
made one API call and no tool calls. The paired delta is the median change in total tokens
against Baseline on the same task and model. The same 192-token ceiling applied to all arms.
Actual evidence ranged from 161 to 173 tokens for Full, 14 to 17 for Compact and 56 to 76 for
Adaptive. Baseline had no extra evidence. Prompt lengths differed. Full is scoped to the direct
import and source digests in this experiment.

Every pair of strategies tied on first-attempt acceptance for each of the four tasks at each
model size. There were no paired wins or losses. Adding examples to Compact increased median
total usage by 52.5 tokens at 1.5B and 46.5 at 7B. Adaptive used 105.5 fewer tokens than Full
at the median on both models. It used more tokens than Baseline on both models.

## Failure analysis

Every 1.5B response was a pair of numbers. For the first three tasks, each answer dropped
the required call represented by `result`. On `drop`, the four pairs were legal expressions.
Each patch passed just 1/5 new checks, 2/6 provider preservation checks and 1/8 caller checks.

At 7B, all eight d3-array answers and the Adaptive answer for `adjust` omitted `result`.
Baseline, Full and Compact emitted a number for the out-of-range branch of `adjust` and
used `result` in the caller. All three kept the five existing provider checks but failed
all five new requirements and all eight caller checks. For `drop`, every arm returned
`1.1` and `1.2`, giving the same primary check counts as the smaller model.
The lower number of observed Adaptive regressions at 7B reflects one fewer executable patch.

In total, 29 responses contained just two numbers. The 21 invalid answers all omitted
the mandatory call. The grammar admits numeric literals and cannot enforce the meaning of
the result. The AST gate rejects a missing, repeated or conditionally evaluated call.
We independently re-counted all 32 evidence strings. Reference answers fit in 5 to 17 tokens
on both tokenizers, within the 160-token limit.

A separate sweep added after collection began caught four deliberately faulty implementations
that could pass the primary suite. These included an incorrect count at nine elements and
a suffix calculation that failed beyond the first oversized request. The references passed
all 2,200 supplemental assertions. The [sweep](../../scripts/benchmarks/cross-sweep.mjs)
and Mocha results are diagnostic. Neither was used to change an acceptance score.

## Interpretation and next test

Keep the current defaults. The added examples produced no acceptance gain in this sample.
The concentration of numeric answers makes this a poor test of how well each strategy
communicates changes. One rotation on two libraries cannot distinguish the effect of
numbering the requested lines from other prompt, model or constrained decoding effects.

First test whether explicitly naming provider and caller fields improves valid editing.
Use separate calibration tasks with fixed evidence and record syntax validity, required
call preservation and executable acceptance independently. Freeze the response format before
repeating the strategy comparison on unseen changes. Keep the existing observations intact.

## Verification and replay

[PR #85](https://github.com/dinisroxo99/hermes-nexus/pull/85) added the
[producer and evaluation tools](paired-cross.md). Collection began on `d0e0538` with the
new code in development. Both records have the same implementation digest. Subsequent
input validation and grading diagnostics are included in the integrated revision.
All paired rows matched on user prompt, evidence, grammar, sources and project revision.
The two Qwen2.5-Coder-Instruct Q4_K_M models ran locally through Hermes with six CPU
threads, constrained generation and an empty tool inventory. Both modules and exact spans
were provided. This does not measure source discovery, general editing or host confinement.

The original grading checked the native session database hashes, model aliases, counters,
tool calls, user messages and answers. The ephemeral context is identified by its dispatch
digest. The persisted system prompt cannot independently confirm the final API payload.
Private databases are excluded. Public replay reproduced every score, check, patch digest,
compatibility result and aggregate on `fc8bd3d`. Private verification flags and elapsed
validation time are excluded from that equality check.

| Model | Input records | Verified results |
|---|---|---|
| 1.5B | [16 proposals](paired-cross-1.5b-proposals.json) | [Checks and metrics](paired-cross-1.5b-outcomes.json) |
| 7B | [16 proposals](paired-cross-7b-proposals.json) | [Checks and metrics](paired-cross-7b-outcomes.json) |

Prepare the [pinned projects](paired-edits.md#reproduce-grading-without-a-model) and
[upstream tools](paired-edits.md#check-original-project-behavior-separately) first.
Use new output directories. Omit `--tools` to skip the separate Mocha comparison.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/grade_cross.py --projects ../edit-projects \
    --proposals "docs/development/paired-cross-${size}-proposals.json" \
    --tools ../edit-tools --output "../replay-cross-$size"
done
python3 -B -m unittest discover -s tests -p 'test_cross*.py'
```
