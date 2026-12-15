# Exact reads for the remainder of one task

Freeze before timing. The [bounded probe](bounded-confirmation-evaluation.md)
rejected 25 listings in five tasks when a directory exceeded 72 KiB.
Test whether avoiding the four later optional listings after a base
probe exhausts its buffer reduces the cost. The decision must expire
with the reader at the end of the task. Probe again on the next task,
even with the same base. Never classify a partial reply as confirmed.

Compare Individual, Two, Wide and Task on the same six frozen cases
in d3-array and Ramda. Wide and Task have the same 73,728-byte base
probe, 65,536-byte admission limit and 512-entry cap. Both can retain
two lists of original paths under one 2,048-byte budget only after a
complete validated overflow. Only Task skips optional listings after
an interrupted base probe with ENOBUFS. Observe the actual number of
skipped visits. A transient Git error, malformed reply or interruption
on an edited tree alone must not trigger suppression.

Keep five alternating tasks, both actual Git merges, all nine contracts
on each of five trees, fresh readers per task and fresh VMs per visit.
Verify outcomes, tree identities, graphs, ordered module evidence,
probe snapshots, fallback and time accounting against the pinned cases.

Use two consecutive processes in opposite case order, one untimed
reference and one warm-up per strategy per case. Run eight paired
rounds in the balanced four-strategy order and its reverse. Include
all decisions, failed calls, validation, discovery, reads and execution.
Exclude fixture setup, merge construction, reference grading and
reporting. Preserve failed observations. Report median and nearest-rank
p95, strict wins, median paired and cumulative savings against every
comparator. Require all controls, at least seven strict wins out of
eight and positive total savings in each process per case. The primary
comparison is Task versus Wide at 73,729 bytes on each project.

Separately count the opportunity cost on mixed-size visits. Combine
the base of one frozen case with four post-edit trees from the other
size of the same project and edit pair, in both directions. Check
actual module reads and verdicts against Individual. Keep these
constructed sequences outside the timing and actual merge results.
Exercise retry, malformed data and transient errors separately.
Keep the experiment offline.
