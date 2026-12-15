# Reachable ICM stage dependencies

On 2026-12-15 we compared 24 pairs of task context packs on two pinned projects.
The [optional check](../project-intelligence/04_ICM_AND_CONTEXT_PACK.md#optional-stage-dependency-check)
identified all six reachable cycles. Both cases with an unresolved sibling
retained the cycle and the missing binding. No unresolved case was labelled
acyclic. The [machine-readable results](stage-dependency-results.json) retain
the expected status, observations, closed paths, issues, source hashes and
serialized byte differences.

## What was measured

We used d3-array `94d4541626ae3ac6c847e3d4c6e31aca1a8879b4` and Ramda
`980b3bf7712adb8ad8b5d9b2c6aca525cb3cf143` with the same target, caller
and test artifacts as the [name comparison](stage-inputs.md). Each disposable
checkout received the same 12 controlled stage scenarios. The repositories
supply real source trees and analysis budgets. The workflow declarations were
written for this experiment. The two repetitions do not estimate the frequency
of cycles in upstream projects.

| Scenarios | Pairs | Expected | Observed |
|---|---:|---|---|
| Leaf with an unreachable cycle, diamond with a shared prerequisite | 4 | Acyclic | 4 acyclic |
| Self-reference, nested cycle, nested cycle plus unbound sibling | 6 | Cycle | 6 closed paths |
| Unbound existing document, bound but unobserved document | 4 | Unknown | 4 unknown with distinct reasons |
| Missing dependency field, wrong stage, duplicate key | 6 | Unknown | 6 unknown |
| Truncated root excerpt, competing directory spelling | 4 | Unknown | 4 unknown |

Each control selected only the review stage. Its paired request included
`dependencyStages` on exactly the same observation. The builder preserved the
source digest, task, files, tests, workspaces, constraints, symbols, references
and policy in every pair. The check added 253–665 serialized UTF-8 bytes.
All 24 complete control packs matched the builder at `60c3f7f`. We also replayed
the [input](stage-input-results.json) and [reference](stage-reference-results.json)
reports byte for byte.

Separate tests compare all 512 three-stage directed graphs, including self-loops,
against transitive closure. They check reachability and every witness edge. Other
tests cover a 16-stage cycle with 105 missing bindings, duplicate index rows,
redaction, eviction, stale input digests and HTTP behavior. Five initial tests
failed because a fixture placed a stage in the excluded `build` directory. The
fixture now uses `stage-build`, and the test suite checks that `build` stays
excluded. All 115 selected regression tests passed after the correction.

## Reproduce

Use Git, Linux with case-sensitive paths, Node 22.22.2 and a clean checkout
with the parent revision available locally. Prepare the two trusted repositories
as in the [edit study](paired-edits.md#reproduce-grading-without-a-model).
The optional second directory loads the previous Nexus builder for direct
comparison. Use a trusted checkout of that revision with its own dependencies.

```bash
npm ci
git clone --no-local --no-checkout . ../nexus-control
git -C ../nexus-control checkout --detach 60c3f7fda43a7cdb3a2e05ecd0e4db117994b2ac
npm --prefix ../nexus-control ci
node scripts/benchmarks/check-stage-dependencies.mjs ../edit-projects ../nexus-control > ../dependencies.json
cmp docs/development/stage-dependency-results.json ../dependencies.json
node --test --test-concurrency=2 tests/task-context*.test.js tests/icm*.test.js \
  tests/task-brief*.test.js tests/stage-*-evaluation.test.js tests/create-name-key.test.js
```

Omit `../nexus-control` to reproduce just the within-revision pairs. The
comparison executes no upstream code and calls no model. It measures the
accuracy of a deterministic context check. It cannot establish that a workflow
is complete, a transition is valid or an agent will make a better edit.
The caller still decides whether to proceed.
