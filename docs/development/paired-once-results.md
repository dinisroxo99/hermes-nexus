# Named vs Once on two-module changes

On 14 December 2026 **Once retained one unconditional call in all three completed primary
replies**. Named did so in one of three. None passed the full change contract. Two different
sessions stopped for repetition, leaving just one complete pair on each model. The
[predeclared decision](paired-once-protocol.md) is **incomplete**. Keep Named as the comparison
baseline and Once as an opt-in calibration mode. Production defaults stay unchanged.

## What the grammar guarantees

The [collector](../../scripts/benchmarks/calibration_sessions.py) supplied the same Named
instructions, both source files and the same provider expression language in each pair.
Neither arm received extra context or tools. The [Once caller rule](../../scripts/benchmarks/cross_study.py)
requires `result` as its first operand, optionally preceded by a unary operator. All
remaining caller terms, including nested groups and conditional branches, exclude `result`.
The original invocation is substituted for that alias only after the closed AST checks.
An expression like `result ?? empty` evaluates the original call once even when the fallback
is skipped. Named can generate `result == null ? null : result`, which fails validation.

The guarantee covers a complete valid replacement when execution reaches the edited site.
The grammar restricts operand order, so it also excludes some safe expressions such as
`1 + result`. It cannot guarantee completion, meaningful use of the return value or correct
behavior. Argument-only edits remain separate. The [executable oracle](../../scripts/benchmarks/once-acceptance.mjs)
counts calls through a wrapper around the actual imported export. Probes reset the counter
for each fully supplied invocation. Returning the correct value with zero or two calls fails.
A throw after a single call still counts as one. Separate assertions test exception propagation.

## Primary results on new tasks

| Model | Grammar | Call retained / scored | Patches tested | Correct invocation counts | Caller regressions | Accepted |
|---|---|---:|---:|---:|---:|---:|
| 1.5B | Named | 0/1 | 0 | n/a | n/a | 0/1 |
| 1.5B | Once | 2/2 | 2 | 10/10 | 2/2 | 0/2 |
| 7B | Named | 1/2 | 1 | 6/6 | 1/1 | 0/2 |
| 7B | Once | 1/1 | 1 | 6/6 | 1/1 | 0/1 |

All six completed responses had valid labels and expression syntax. Each used one model
call. The two stopped sessions each reported two worker calls with no positive persisted
token counts. Their consumption is unknown. All 16 sessions across both studies used fresh
checkouts, no model tools and no extra evidence. No tested change exceeded the two-file grant.

| Task | Model | Named | Once | Matched total tokens, Named → Once |
|---|---|---|---|---|
| `deviation` → `thresholdScott` | 1.5B | Stopped | Regression | n/a |
| `deviation` → `thresholdScott` | 7B | Repeated call | Stopped | n/a |
| `filter` → `reject` | 1.5B | Repeated call | Regression | 1,676 → 1,668 |
| `filter` → `reject` | 7B | Regression | Regression | 1,646 → 1,650 |

On d3-array, the 7B Named answer correctly proposed `2 * sigma` in the provider. Its caller
used `result ? 2 * result : result`. This was rejected before execution. The reference
uses `result / 2` to preserve Scott bin counts. At 1.5B Once produced an empty string in
the provider and compared the returned value with an empty string in the caller.

On Ramda at 7B both grammars produced the identical patch.

```text
provider: null
caller: result || empty
```

All four empty-array requirements passed. Always returning null in the edited branch broke
eight of eleven provider preservation checks. Seven of thirteen caller checks failed,
including mutation and exception propagation. A custom dispatch returning false or zero
also exposed how `||` loses a valid falsy result. The reference guards the change with
`array && size === 0` and uses `result ?? empty`. Custom methods returning null or undefined
are outside this request. A separate mutant with the correct provider and `||` in the
caller fails the falsy dispatch check alone.

## Supplementary development check

After the two interruptions, a [separate protocol](paired-once-check-protocol.md) fixed
a fresh comparison on both previously used [development tasks](paired-format-results.md).
All eight attempts completed. The prior Named input hashes match. This check is exploratory
and cannot fill the missing primary pairs.

| Model | Grammar | Call retained | Tested | Accepted | Total tokens |
|---|---|---:|---:|---:|---:|
| 1.5B | Named | 0/2 | 0 | 0/2 | 2,159 |
| 1.5B | Once | 2/2 | 0 | 0/2 | 2,157 |
| 7B | Named | 2/2 | 1 | 1/2 | 2,166 |
| 7B | Once | 2/2 | 1 | 1/2 | 2,154 |

Once kept the original invocation at 1.5B by leaving the caller unchanged in both tasks.
Both failed the two-edit requirement. At 7B both arms left the `isNil` provider unchanged.
For `transpose` and `zip` both generated the same accepted patch, `null` and `result || empty`.
It passed all 23 checks, including four direct invocation counts, and all five original
caller tests. These are two observations of one solution. Once had no paired acceptance
win or loss. Median token differences per matched task were −1 at 1.5B and −6 at 7B.

## Controls and evidence

Each task used an original, provider-only, caller-only and full reference control. The first
and third failed every requested change. Each provider-only control passed the provider
groups but broke caller behavior. The full references passed every primary assertion.

| Task | Change | Provider preserved | Caller preserved | Calls | Caller failures with provider only |
|---|---:|---:|---:|---:|---:|
| `deviation` | 6 | 7 | 8 | 4 | 5 |
| `filter` | 4 | 11 | 13 | 6 | 3 |
| `transpose` | 4 | 7 | 8 | 4 | 2 |
| `isNil` | 3 | 7 | 9 | 4 | 2 |

The four original Mocha files per study passed 25/25 and 13/13 tests on the original trees.
All 10 primary and six supplementary upstream caller tests passed on the references.
The reference providers intentionally replaced expectations in five primary and two
supplementary upstream tests. The full library suites were outside the study.
The two new direct imports were also verified with Nexus. Neither import brief was sent
to a model.

| Study | Model | Raw attempts and counters | Verified controls and scores |
|---|---|---|---|
| Primary | 1.5B | [Proposals](paired-once-1.5b-proposals.json) | [Outcomes](paired-once-1.5b-outcomes.json) |
| Primary | 7B | [Proposals](paired-once-7b-proposals.json) | [Outcomes](paired-once-7b-outcomes.json) |
| Supplement | 1.5B | [Proposals](paired-once-check-1.5b-proposals.json) | [Outcomes](paired-once-check-1.5b-outcomes.json) |
| Supplement | 7B | [Proposals](paired-once-check-7b-proposals.json) | [Outcomes](paired-once-check-7b-outcomes.json) |

The raw files preserve local collector revision IDs. The corresponding GitHub commits with
identical trees are [primary](https://github.com/dinisroxo99/hermes-nexus/commit/8c2ba859922f8389ceca4f9ba5f5f22fe3cd1d5f)
and [supplementary](https://github.com/dinisroxo99/hermes-nexus/commit/8074210143fefda68a259983437e410a559e5035).
Private replay verified SQLite digests, models, counters and zero tool counts, plus the
base prompt and final answer for completed sessions. The public replay reproduced all
grades, controls and measurements without access to the private databases. It cannot
independently attest to private messages, native usage or the runtime's application of the
decoder constraint. Monetary costs and internal retries remain unknown.

## Reproduce

Follow the [pinned projects and tool setup](paired-named.md#replay-without-inference).
Use Node 22, Python 3.12 and new output directories. The two partial primary rotations
return 2 and still save their records. Require a report for every run.

```bash
for panel in once once-check; do
  for size in 1.5b 7b; do
    python3 -B scripts/benchmarks/grade_calibration.py "--$panel" --projects ../edit-projects \
      --proposals "docs/development/paired-$panel-$size-proposals.json" \
      --tools ../edit-tools --output "../replay-$panel-$size" || test "$?" = 2 || exit 1
    test -s "../replay-$panel-$size/result.json" || exit 1
  done
done
python3 -B -m unittest discover -s tests -p 'test_once*.py'
node --test tests/once-*.test.js tests/calibration-acceptance.test.js
```

For fresh inference follow the [Named collection setup](paired-named.md#collect-a-new-sample)
and substitute `calibration_sessions.py --once` or `calibration_sessions.py --once-check`
for `cross_sessions.py --named`. Keep session databases private. Supply the new proposals
and matching `--sessions` directory to the grader for native verification.
Use only reviewed, pinned checkouts. Disposable clones and VM contexts do not confine
arbitrary host code.

The next development experiment should test whether a small executable example for each
side of the change improves contract preservation. Keep exactly-once checks independent
of outcome checks. Use new tasks, retain the first attempt and account for interruptions.
