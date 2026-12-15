# Collect paths during the exact base visit

Freeze before timing. The [single-task fallback](task-fallback-evaluation.md)
saved 20 Git calls but forwent useful listings on smaller trees. Test
whether paths observed during the required exact base queries can
reduce work without a second discovery pass.

Compare Individual, Two, Task and Collect on the six frozen cases from
[bounded confirmation](bounded-confirmation-evaluation.md). Only an
interrupted 72 KiB base probe with ENOBUFS can start collection.
Store up to 96 distinct module names and 2,048 UTF-8 bytes including
one NUL per name. Reject the entire list on excess. Freeze names at
the end of the base visit, resolve them in each of the four subsequent
trees using literal path queries and read missing modules exactly.
Keep exact fallback on invalid responses, errors and new imports.
Discard these candidates at task end. Never derive paths from a
truncated response or persistent decisions from a failed probe.

Keep normal recursive reads on original directories and the existing
two-list decision for complete validated overflow. No source bytes,
VM state, verdicts or newly collected names can inform another task.
Charge collection, sorting, validation, all probes and Git calls,
discovery and contract execution. Record actual name sets, their size,
collection time, literal and exact calls, misses and rejected attempts.

Use two consecutive processes in opposite case order with one reference,
one warm-up per strategy and eight paired rounds in the balanced order
and its reverse. Preserve failures. Check five alternating tasks, both
actual merge directions, all nine outcomes on each of five trees,
module graphs and ordered evidence against the pinned references.
Exclude fixture setup, merge construction, reference grading and
reporting. Report median and nearest-rank p95 times, wins, median
paired savings and cumulative savings against each comparator. Require
all controls, seven or more strict wins in eight rounds and positive
cumulative savings in each process per comparator per case. The primary
comparison is Collect versus Task at 73,729 bytes in each library.

Separately replay the earlier mixed-size visits in both directions
and count work alongside Individual, Wide and Task. Keep these out
of timed comparisons and actual merge results. Exercise transient and
malformed replies, size and count limits, missing entries, new imports
and isolation across tasks. Keep this experiment offline.
