# Switching after a confirmed directory overflow

Freeze before measurement. Repeat the six [directory cases](tree-policy-evaluation.md)
on the same original, 513-entry and 65,537-byte copies of d3-array and
Ramda. Keep the five alternating pairs, both actual Git merges, full
suites, fresh VMs per visit and fresh byte readers per task. Check every
outcome and ordered module digest against the recorded tree policies.

Compare the three fixed strategies Individual, Recursive and Two with
Switch. Start each sequence empty. Switch tries the original source
directory before discovering paths. A valid listing supplies the first
visit without a second query. A structurally valid result beyond 512
entries or 65,536 bytes switches the current task and subsequent tasks
on that base to Two. Permit one extra transport byte only for detecting
the byte boundary. Never serve an oversized listing. A truncated,
malformed or failed read alone cannot establish overflow. Fall back to
exact reads on inconclusive results. Never infer the strategy from the
fixture label or an untimed size check.

Bind the decision to clone, project, revision, base tree and source
prefix. Discard both the decision and the two path lists on a change.
Require exact reads for new imports and verify the 2,048-byte shared
path budget. Outside the timing comparison, exercise real Git base
changes in both directions, unchanged tree with a new revision, invalid
late records, transient errors, and a return to a previous base.

Charge every query, decision, rejected attempt, discovery, validation
and contract execution. Exclude fixture setup, merge construction,
oracle comparisons and reporting. Run two consecutive processes in
opposite case order with an untimed reference and one warm-up per
strategy. Use the existing balanced four-strategy order and its reverse
for eight paired rounds. Preserve failed observations. Report median,
nearest-rank p95, paired wins, median paired and cumulative savings
against each fixed strategy. Require all controls, at least seven of
eight strict wins and positive total savings in each process per case
and comparator. Keep the experiment offline.
