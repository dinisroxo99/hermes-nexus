# Paired edit evaluation protocol

Frozen on 14 December 2026 before collecting model answers. The [four requests](../../scripts/benchmarks/edit-cases.json)
and [executable checks](../../scripts/benchmarks/edit-acceptance.mjs) are separate. No reference solution or
test outcome is supplied to the model. The two evaluation projects were absent from the previous paired corpus.

## Design

Run one rotation of four tasks by four arms. The rows use the same local Hermes and Coder assets,
tool and budgets as the [repository runner](paired-repository-benchmark.md). Start a clean server,
home, Git clone and session for every row. Each strategy appears once in each position.
All arms receive the same complete target file, exact expression to replace and requested behavior.
The read tool is restricted to that one committed blob. The model has no shell or file-writing tool.

- A uses the task alone.
- B adds the original full JSON evidence projection from Context Pack and Impact.
- C adds the original compact rendering of that projection.
- D adds the existing adaptive production-consumer import brief. Keep partial and empty results visible.

## Scoring

Each answer is a proposal for a single JavaScript expression. Allow an optional enclosing JavaScript
or plain code fence and one optional trailing semicolon. Reject explanations, statements, assignments,
property access, calls and identifiers outside the manifest. Allow numbers, booleans, null, undefined,
empty strings, grouping, comparisons, arithmetic, logical and conditional expressions. Limit proposals
to 512 UTF-8 bytes. No semantic repairs or retries. Reject unchanged proposals. Only the unique,
operator-selected expression in the granted file may change. The evaluator preserves the original
source around the expression and can parenthesize its replacement.

Use a separate detached clone to apply each valid proposal. Recheck revision, original source,
scope and resulting bytes. Run the tests on the actual edited module and its restricted local dependencies.
Verify that unedited code fails acceptance and passes preservation checks. Check positive reference
edits separately. The four tasks comprise three requested fork contracts and one compatible bug fix.

| Task | Requested outcome | Compatibility policy |
|---|---|---|
| d3-range | Infer a descending two-argument range | Report superseded upstream examples separately |
| d3-ascending | Sort missing keys last | Report superseded upstream examples separately |
| ramda-mathmod | Preserve precision for large safe integers | Require original examples as well |
| ramda-default | Treat only the exact empty string as an extra missing value | Report superseded upstream examples separately |

A pass requires all requested checks and all preserved behavior, including the compatibility policy.
Any failure in preserved behavior counts as a regression on a tested patch. Invalid and unchanged
answers count as unsuccessful completed attempts. Unavailable inputs, worker failures or timeouts
remain visible and unscored. Keep denominators for planned, scored, tested and paired observations
separate. Report native token, call and timing differences descriptively. A single rotation cannot
establish a population effect, autonomous editing performance or general runtime confinement.
