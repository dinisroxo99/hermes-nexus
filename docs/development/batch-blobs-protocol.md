# Bounded Git blob reads during contract execution

Freeze before measurement. In the [previous study](confirmed-paths-evaluation.md)
at 73,728 bytes, individual blob reads accounted for 44.3–44.7% of
the last three tasks on Ramda. Use the same two pinned cases at that
boundary. Keep Seed's decisions, two path lists, binding checks, fresh
per-task reader and per-visit VMs. Change only how uncached source
objects are obtained. No deployment or model calls.

Compare four strategies. Single invokes Git separately for every
uncached object. Four and Batch use groups of up to 4 and 24 objects
respectively. Cut uses Batch and removes the last byte of the first
complete batch response in every task before validation. Include the
full response cost. Only validated literal paths on the current visit
may suggest a group. Exclude previously served IDs in this clone.
Read singletons, exact base queries and uncovered imports individually.
Never reuse object bytes across tasks or clones.

Limit a batch to 24 different SHA-1 IDs and 256 KiB of output.
Require complete ordered headers, object type, length, delimiter,
text and digest checks before using any part of a reply. Discard a
failed group and charge every individual retry. Measure process calls,
request and response bytes, redundant and unused payload, time spent
in Git including process startup and total elapsed time. Check malformed
and excess data, unrequested candidates and exact fallback separately.

Use the [frozen references](bounded-confirmation-reference.json),
both real merges, all five visits and all nine contracts per visit.
Check tree identities, graphs, ordered module evidence, outcomes,
cache decisions, byte accounting and call counts. Preserve failures.
Run two consecutive processes in opposite case order. Use untimed
fixture preparation, independent path discovery, one warm-up per
strategy and eight paired rounds per process in balanced order and
its reverse. Include selection, validation, rejected attempts and
fallback in elapsed time. Exclude reference grading and report generation.

Primary comparison per library is Batch against Single across all five
tasks. Report the first two tasks, last three and changed import task
separately. Report median and nearest-rank p95, strict wins, median
paired and cumulative savings. Require every control, seven or more
strict wins out of eight and positive cumulative savings in each
process. Report the smaller groups and forced recovery independently.
