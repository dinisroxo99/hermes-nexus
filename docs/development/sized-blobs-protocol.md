# Grouping Git objects by expected response bytes

Freeze before measurement. The [shrinking graph study](shrinking-graphs-evaluation.md)
observed real output buffer failures even in groups of four. Reuse its
[six frozen references](shrinking-graphs-reference.json), original names,
two public projects, edits and deliberate regressions. Run offline in
disposable clones. Preserve both merge directions, all nine checks on
each of five visits, ordered evidence and independent VMs.

Compare Single (individual reads), Four (up to four objects), Batch
(up to 24) and Sized (up to 24 with a 256 KiB reply budget). Only
Sized requests lengths from Git in each timed literal tree listing.
Group fresh objects in listing order, allowing for each header, decimal
length and delimiter. Start a new group when the next member would
exceed a limit. Fetch singleton objects individually. Keep the existing
output and pending-content caps, per-clone storage and per-task lifetime.
Only a complete validated group may supply bytes.

Charge listing metadata, grouping, object reads, validation and all
recovery. Measure listing bytes and elapsed time, attempted batches,
actual output including rejected stdout, unused payload, individual
reads, retries and total time. Reconstruct the physical requests and
sizes independently from the frozen reference. Require no oversized
Sized requests with correct metadata and exact contract outcomes.
Exercise missing, malformed and inconsistent size information outside
timing, including a real batch whose reply contradicts a claimed size.

Run two consecutive processes in opposite case order with one warm-up
per arm and case and eight paired rounds in balanced order and its
reverse. Exclude fixture construction, original path discovery,
reference grading and reporting. Preserve raw sessions and failures.
Report median and nearest-rank p95, strict wins, median paired and
cumulative savings. Compare Sized with each other arm. Primary timing
comparison is Sized against Batch at 132 KiB of padding per file on
each library. Require all controls, at least seven strict wins in eight
rounds and positive savings in each process per case and comparator.
Report prevented overflows separately from timing.
