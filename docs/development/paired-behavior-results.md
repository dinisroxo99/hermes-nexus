# Adaptive behavior evidence on 14 December 2026

[Protocol](paired-behavior-protocol.md) · [Producer and collection](paired-behavior.md) · [Earlier tasks](paired-edit-results.md)

With 7B, Adaptive matched Full and Compact at **3/4** and used **26.8% fewer tokens than Full**.
Baseline scored 2/4 and used the fewest tokens. With 1.5B, only Full improved on Baseline.
All 32 sessions completed with one API call each, no tools and no observed change outside the grant.
Both cohorts produced 16 testable patches. The comparison below keeps the cohorts separate.

## Design and controls

We tested four new functions in two previously studied libraries. Each change defines a fork
contract and is limited to the return expression in one real source file. Each strategy received
the complete target file and a precise request. Independent checks and reference edits were
withheld during inference. Neither upstream project was changed.

| Project and change | New checks | Preservation | Original Mocha file on base | Same file on reference |
|---|---:|---:|---:|---:|
| [d3-array](https://github.com/d3/d3-array/tree/94d4541626ae3ac6c847e3d4c6e31aca1a8879b4) · population variance for two or more observations | 8 | 6 | 10/10 | 6/10 |
| d3-array · return null when maxIndex finds no comparable value | 5 | 8 | 12/12 | 10/12 |
| [Ramda](https://github.com/ramda/ramda/tree/980b3bf7712adb8ad8b5d9b2c6aca525cb3cf143) · return null for numeric zero divisors | 5 | 8 | 1/1 | 1/1 |
| Ramda · preserve all non-nullish left operands in or | 7 | 6 | 1/1 | 0/1 |

The original implementations passed 0/25 new checks and 28/28 preservation checks. Independent
references passed 25/25 and 28/28. Seven original Mocha tests explicitly exercise the previous
contracts. Their failures on the reference edits are expected. This diagnostic is separate from
the frozen score. The compatibility run covered just the four relevant upstream test files.

### What Adaptive supplied

The extractor found 37 supported test assertions, including 22 edge cases. Selection retained 17
examples, 13 of them edge cases, and two declared signatures. Each item retains the original
project file digest and line. The four briefs contain at most six items each and stay within
768 bytes. Both models saw the same briefs.

- The variance and maxIndex briefs each had six examples. They show prior outputs for ordinary
  arrays, missing data, singletons and empty arrays.
- The divide brief had a signature and one ordinary quotient. No supported project assertion
  showed the difference between numeric zero and a string or boolean divisor.
- The or brief had a signature and a boolean truth table. One prior example explicitly conflicts
  with the requested new fallback rule.

The earlier adaptive arm selected import consumers. This study tests a different projection on
new functions. Task difficulty, the model and the available evidence all matter. Comparing the
two studies cannot establish an effect of switching projections.

The tables report four attempts per arm. Input, output, total tokens and agent seconds are sums.
Deltas are medians of four within-task total-token differences from Baseline. Time excludes
context preparation, server startup and grading. Validation shared the host, so elapsed times
are descriptive. No provider cost was available.

## Qwen2.5-Coder 1.5B

[Proposals](paired-behavior-1.5b-proposals.json) · [Outcomes and upstream checks](paired-behavior-1.5b-outcomes.json)

| Arm | Accepted | Tested | Regressions | Input | Output | Total | Paired median Δ tokens | Agent seconds |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 1/4 | 4 | 2 | 3,756 | 20 | 3,776 | — | 25.46 |
| Full | 2/4 | 4 | 1 | 5,625 | 28 | 5,653 | +461 | 39.19 |
| Compact | 1/4 | 4 | 3 | 5,035 | 16 | 5,051 | +308.5 | 32.72 |
| Adaptive | 1/4 | 4 | 3 | 4,103 | 18 | 4,121 | +88 | 27.56 |

Every arm solved variance. Only Full also solved or, giving Full one paired win and no losses
against Baseline. The other three or submissions used `a && b`. All three passed the seven
new checks and failed every preservation check. All four divide submissions returned the
constant `null`, passing all five new cases and breaking eight existing behaviors.

On maxIndex, Baseline and Full checked for undefined even though the old sentinel was -1.
Compact and Adaptive both returned a comparison instead of the original index. Adaptive used
367.5 fewer tokens than Full at the median but missed the extra accepted task.

## Qwen2.5-Coder 7B

[Proposals](paired-behavior-7b-proposals.json) · [Outcomes and upstream checks](paired-behavior-7b-outcomes.json)

| Arm | Accepted | Tested | Regressions | Input | Output | Total | Paired median Δ tokens | Agent seconds |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 2/4 | 4 | 1 | 3,752 | 60 | 3,812 | — | 114.95 |
| Full | 3/4 | 4 | 1 | 5,601 | 46 | 5,647 | +442 | 181.26 |
| Compact | 3/4 | 4 | 1 | 5,007 | 46 | 5,053 | +298 | 160.53 |
| Adaptive | 3/4 | 4 | 1 | 4,087 | 46 | 4,133 | +80.5 | 135.74 |

The three Nexus arms accepted exactly the same three changes. Each had one win over Baseline
on variance, no losses and three ties. Baseline retained the sample denominator when the outer
guard already guaranteed two observations. Every arm solved maxIndex and or.

All four divide proposals returned `null` when either operand was numeric zero. The requested
change applies to the divisor only. The proposals passed all five new zero-divisor checks and
the original Ramda test. The preservation check for signed zero caught the regression. For
example, `divide(-0, 13)` must still return negative zero. A test of a normal quotient alone
cannot expose this error.

Adaptive used 1,514 fewer total tokens than Full (26.8%) and 920 fewer than Compact (18.2%).
It used 321 more than Baseline (8.4%). The three Nexus arms produced identical answers on
each 7B task. Their token differences came entirely from input. The adaptive median difference
was −363.5 tokens against Full and +80.5 against Baseline.

## Decision

Keep behavior evidence opt-in. With 7B it was the least expensive Nexus variant by token count
and tied the other two on acceptance. At 1.5B it missed one task Full solved. The advantage over
Baseline at 7B came from a single task that all three Nexus arms solved. These observations cannot
attribute that gain specifically to examples, establish a general acceptance lift or demonstrate
savings against unassisted Hermes. The 7B sessions also took longer locally.

Next, test whether explicitly distinguishing requirements to preserve from behavior being replaced
reduces regressions. Use new tasks with separate caller and implementation files, independent
acceptance checks and a matched token budget. Compare a static brief with a version that adds
operator-supplied, public counterexamples. Keep scoring cases and reference implementations
out of model inputs.

## Verification and limitations

Both cohorts ran through [Hermes](https://github.com/NousResearch/hermes-agent/tree/903a57c540917cedd30c7d971938f1af7bdf60e2)
using local llama.cpp b12230 on CPU with six threads. The models were Qwen2.5-Coder-Instruct
1.5B and 7B, both Q4_K_M. They used the same tool-free constrained grammar, requests, clean
repository revisions and rotated order. Each strategy appeared once in each position.
The input file was supplied in every prompt. The model had no file-writing or shell capability.
The standalone grader applied eligible expressions and checked Git status and exact contents.

Collection used the code under development on top of `cc1a608`. Both proposal records carry
the same implementation digest. [PR #83](https://github.com/dinisroxo99/hermes-nexus/pull/83)
also includes subsequent checks for ambiguous module names, session binding and replay.
Regrading must reproduce the selected evidence, assertions, scores and patch hashes. The recorded
collection digest describes the original runner and may differ from a later checkout.

The native databases were kept private. The original grading checked the database hashes, model
aliases, tool counts, token counters, first user messages and final answers. The ephemeral context
is recorded as a projection digest at dispatch. The persisted system prompt omits that suffix, so
we cannot independently reconstruct the entire API request from the database alone.
Every corresponding pair matched on task, revision, user prompt, evidence and grammar digests.
Testing one rotation on two libraries gives a small descriptive sample. The study does not
measure discovery, free-form multi-file edits, production isolation or financial savings.

## Replay both cohorts

Prepare the two pinned [local projects](paired-edits.md#reproduce-grading-without-a-model).
The commands below do not need a model. Each output directory must be new.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/grade_edits.py --projects ../edit-projects \
    --proposals "docs/development/paired-behavior-${size}-proposals.json" \
    --output "../replay-$size"
done
python3 -B -m unittest discover -s tests -p test_edit_observations.py
```

The public replay leaves private verification flags false. The saved results include every attempt,
the original/reference checks and the separate Mocha comparison. To repeat that comparison, follow
the [upstream instructions](paired-edits.md#check-original-project-behavior-separately) for each proposal file.
