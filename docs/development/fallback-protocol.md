# Coverage fallback protocol

Freeze the [26 new pairs](../../scripts/benchmarks/fallback-cases.json)
before collecting observations. Reuse four suites and their pinned
coverage from the [previous study](selection-evaluation.md). Keep that
experiment and its misses intact. This is a new set of changes on known
contracts. It cannot measure generalization to unknown repositories.

Each project contributes four insertion pairs, two with a statement
moved, one replacement pair, five pairs in which each side changes two
files and one textual collision. Include interactions, compatible pairs,
and isolated failures on either side. Require identical outcomes for
both task orders and both Git directions. Score each pair once.

## Policies fixed before merging

- Run all named checks from every affected suite as the reference.
- Extend the earlier either-line rule to the union of affected lines.
  Map an insertion to its two neighboring original lines, a move to its
  original and destination ranges. Require unambiguous alignment and
  evidence on both files in each suite. Fall back to the full affected
  suite if this is impossible.
- Compare that rule with the same selection after verifying each suite
  against its independently pinned coverage record. On incomplete or
  mismatched evidence run that entire suite. Retain the selection for
  unaffected suites. A missing executable contract remains unknown.

## Controls and decision

Rebuild the original coverage and require an exact match to the prior
report. Test intact coverage, a different revision, a missing named
trace, and a trace whose hit arrays have been emptied while retaining
its keys. For partial evidence alter only the last affected suite using
the manifest's named check. Each scenario repeats the same changes.
Also withhold executable contracts and require unknown with no checks.

Freeze decisions from the final draft receipts before either merge.
Execute each distinct nonempty subset on original, left, right and both
combined trees. Verify its check results against the complete suite.
A failure on one side takes precedence over a combined failure. Count
textual conflicts separately. Any broken original, divergent direction,
lost input binding or invalid run invalidates the comparison.

Report requests per scenario, five executions per clean-pair check,
one-time profiling cost, suite fallbacks, missed interactions, false
interaction alarms and lost isolated failures. The verified policy must
match all full-suite classifications, fall back on every damaged suite,
return unknown for absent contracts and reduce requests on intact data.
A reduction in executions alone cannot establish a wall-clock benefit.
Keep the experiment offline regardless of outcome.
