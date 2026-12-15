# Proposed ICM transitions on two pinned projects

On 15 December 2026, the [bilateral transition check](../project-intelligence/04_ICM_AND_CONTEXT_PACK.md#optional-stage-transition-check)
matched the expected classification for all 32 paired observations. Four pairs
declared a transition and six contradicted it. The other 22 lacked evidence,
including four without a retained source document. The
[recorded results](stage-transition-results.json) retain the expected status,
endpoint evidence or omission reason and change in serialized size for each pair.

## How to interpret a result

The forward review-to-verify example had both required declarations. Reversing
the same two documents yielded an unknown result. Neither document described
the reverse direction. In the partial-denial case, one list was explicitly
empty and the other was absent. The checker recorded the exclusion on one
side and withheld the overall verdict. A dependency by itself also yielded no
transition verdict.

| Cases per project | Pairs across projects | Observed outcome |
|---|---:|---|
| Mutual declaration and explicit self-transition | 4 | Declared |
| Source excludes, destination excludes, both lists empty | 6 | Contradicted |
| Reverse direction, missing list, partial denial, dependency only | 8 | Unknown |
| Unobserved destination, wrong stage, duplicate key, truncated source, spelling collision | 10 | Unknown |
| Source unavailable or omitted by the document limit | 4 | Unknown in scoring, no check in the pack |

## Method and limitations

We reused the [pinned source and caller artifacts](stage-dependencies.md) on
d3-array `94d4541626ae3ac6c847e3d4c6e31aca1a8879b4` and Ramda
`980b3bf7712adb8ad8b5d9b2c6aca525cb3cf143`. Each repository received the
same 16 controlled scenarios in a disposable local clone. The stage contracts
are fixtures. The counts measure agreement with this explicit protocol.
They do not estimate how often real workflows contain contradictory rules.

The control selected the source stage. Its pair added only the proposed
destination. The source digest and the task, files, tests, workspace,
constraint, symbol, reference and policy sections matched in all 32 pairs.
The proposal added 94–393 serialized UTF-8 bytes. All control packs matched
the previous builder at `43c3f1c`. The [input](stage-input-results.json),
[reference](stage-reference-results.json) and [dependency](stage-dependency-results.json)
reports also reproduced byte for byte.

Separate tests covered 36 combinations of directional lists, competing paths,
request validation, redaction, byte eviction and independent dependency
verdicts. All 127 selected regression tests passed. No upstream code, model
or workflow was run by this evaluation. A declared pair says nothing about
execution authority or whether the stage's work has finished.

## Reproduce

Use Git, Linux with case-sensitive paths, Node 22.22.2 and a clean checkout
containing the previous revision. Prepare local d3-array and Ramda repositories
as in the [edit study](paired-edits.md#reproduce-grading-without-a-model).
The optional second directory loads the prior builder from a trusted checkout.

```bash
npm ci
git clone --no-local --no-checkout . ../transition-control
git -C ../transition-control checkout --detach 43c3f1cd191de4daec00b65fb8d1e760a1215624
npm --prefix ../transition-control ci
node scripts/benchmarks/check-stage-transitions.mjs ../edit-projects ../transition-control > ../transitions.json
cmp docs/development/stage-transition-results.json ../transitions.json
node --test --test-concurrency=2 tests/task-context*.test.js tests/icm*.test.js \
  tests/task-brief*.test.js tests/stage-*-evaluation.test.js tests/create-name-key.test.js
```

Omit `../transition-control` to reproduce the within-revision comparison alone.
The runner transfers Git objects locally and uses temporary project registries.
