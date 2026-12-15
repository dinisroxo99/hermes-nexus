# Bounded confirmation of larger Git listings

Freeze before timing. Starting from the [overflow switch](overflow-switch-evaluation.md),
test whether allowing the first base listing to receive up to 72 KiB
can avoid repeated failed listings when a complete reply is available.
Keep the usable listing limit at 65,536 bytes and 512 entries. The
additional 8 KiB are for validation only. The new reader can use one
bounded call in place of the previous probe. It cannot retry or infer
overflow from a truncated buffer, an error code or an invalid record.

Compare Individual, Two, Switch (65,537-byte transport) and Wide
(73,728-byte transport) in disposable clones of d3-array and Ramda.
Use each original directory and unrelated padding to produce 73,728
and 73,729 bytes with fewer than 512 entries in both libraries.
The first padded case should switch only Wide to Two. The second
must force both adaptive readers to use exact queries and retry the
probe on each new task. Check smaller overflows, invalid final records,
failure recovery and changes of base outside timing.

Reuse the five alternating edits and both real merge directions.
Before measuring, freeze the references from exact reads and verify
the original trees after stripping only the padding. Check every
visit, graph, ordered lookup digest and all nine contracts per tree.
Use a fresh reader per task and VM per visit. Never share source bytes
or contract results across tasks. Preserve the 2,048-byte path budget.

Measure two consecutive processes in opposite case order. Each case
uses one untimed reference and one warm-up per strategy, then eight
paired rounds in the balanced four-strategy order and its reverse.
Charge every call, probe, decision, validation, discovery and execution.
Record the base probe budget, completed response length or failure,
listing counters and overflow counters before reader reuse or disposal.
Exclude fixture setup, merge construction, reference grading and
reporting. Preserve failed observations. Report call counts, median
and nearest-rank p95 times, strict wins, median paired and cumulative
savings of Wide versus each comparator. A case passes against one
comparator with all controls, at least seven strict wins in eight
rounds and positive savings in each process. The primary comparison
is Wide versus Switch at 73,728 bytes. Report original and above-cap
costs even when there is no repeatable advantage. Keep this offline.
