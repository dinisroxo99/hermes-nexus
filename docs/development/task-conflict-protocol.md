# Parallel task conflict evaluation protocol

Freeze the [case manifest](../../scripts/benchmarks/conflict-cases.json) before
running either the predictions or the merges. This study evaluates
`task-conflict-comparison-v2` at Nexus `5136c81e28b2a220e7e2fbc96f613a96d48fb0f9`.
The manifest SHA-256 is `951006e6021d4be2506924f5789c689974972931c5a32111bdb577b9995674ed`.

## Unit of analysis

Count the 16 pairs on each of the two pinned projects once. Both task orders
and both merge directions are repeated measurements of the same pair. Keep
the projects separate as well as pooled. The constructed edits target existing
JavaScript files. The strata are competing edits, separated edits in one
file, a shared identical change plus a separate edit, direct relative imports,
and different files without a direct import between them. The last stratum
can still have shared dependencies. Some modules recur. Do not extrapolate the
observed frequency of conflicts to an arbitrary project.

Check exact edit anchors, JavaScript syntax, shared paths and direct import
labels against the pinned source before measurement. Reject ambiguous anchors.
Do not use the labels to infer Git outcomes. Each side declares every path it
will edit. Each task sees the same starting commit in its own clean, disposable
linked checkout. No extra context budget, precomputed scopes or model is used.

## Predictions and outcomes

Use the task-conflicts route with local implementation semantics and tests
enabled. Observe both request orders before creating the competing commits.
Retain status, finding state, action, severity, reasons, overlap paths,
dependency evidence and truncation. Preserve missing evidence and HTTP errors.
Discard temporary identities and local paths. Measure order differences.

Create independent commits directly on the pinned base and require the changed
files to equal the declared paths. Run a real three-way Git merge with the
`ort` strategy, no fast-forward and no commit in each direction. Require
`MERGE_HEAD` and check the index. Exit 1 and unmerged entries establish a
conflict. Exit 0 and no unmerged entries establish a clean textual merge.
Any other combination is an execution error. Retain the conflicted paths or
the resulting tree hash. Report the forward direction as primary and score the
reverse separately. A clean merge carries no behavioral guarantee.

## Prespecified scoring

The primary alert is the Nexus `serialize` recommendation. Score it against an
actual Git conflict. Compare an inclusive `serialize` or `revalidate` alert
and a baseline that flags intersecting declared write paths. Score the same
predictions against shared writes separately. For direct imports, require
a dependency witness with the correct origin, consumer and distance one.

Count true positives, false positives, false negatives and true negatives for
each binary alert policy across all pairs. Precision is TP/(TP+FP), recall is
TP/(TP+FN), F1 is 2TP/(2TP+FP+FN) and accuracy is (TP+TN)/N. Return null for
a zero denominator. A missing alert is counted as silence for that operational
policy. Report the number and Git outcomes of abstentions separately. Never
interpret silence or an incomplete observation as a safe scheduling decision.
Do not adjust thresholds after observing merges.
