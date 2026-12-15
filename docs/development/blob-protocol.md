# Measuring Git reads during contract execution

Freeze the [eight edit pairs](../../scripts/benchmarks/blob-cases.json)
before running. Use four new suites across the two public repositories
from the [timing study](timing-evaluation.md). Each pair changes a provider
and its caller. Grade all five trees including both real Git merges.

## Comparisons

Cross full and verified line selection with fresh and reused blob reads.
Each batch runs four pairs from one project. Compare reuse against fresh
within each check policy. Also compare both selected strategies with their
full counterparts after charging the first original coverage profile and
trusted index once per project and process. Measure that setup separately
with fresh reads. Full does not pay for profiling. Do not warm the cache
with the profile, reference, warm-up, another strategy or a previous batch.

Only verified UTF-8 bytes of regular source blobs may be reused. Limit
retention to 512 objects and 4 MiB per batch. Bypass retention on overflow.
Bind entries to one disposable repository directory and exact Git object
ID, including separate namespaces for the two draft clones. Compare the
hash before admission, reject invalid input, and keep private copies.
Always resolve the tree entry, validate source at the consumer, create a
new VM and module graph per tree and execute every requested expression.
Never share mutable module instances, results, index state or decisions.

## Measurement and controls

Run two sequential Node processes on one host. Reverse project order in
the second. Use an untimed full reference, one warm-up per strategy and
eight paired rounds per project per process in the balanced order from
the previous study. Count and time synchronous Git calls with a monotonic
clock. Separate blob reads, tree lookups, revision lookups and index writes.
Read time includes Git startup and transfer. Batch elapsed time includes
reader setup and fill, routing, optional line discovery and all executions.
Exclude repository provisioning, task observation, actual merging, result
comparisons and formatting. Retain all measured samples and failed controls.

Verify decisions made before merging, all named results against the full
reference, individual failures on every tree, expected classifications,
direction symmetry and agreement across processes. Require unchanged tree
and revision lookup counts, writes and logical blob requests between each
fresh and reuse pair. A hit must account for exactly one avoided cat-file
call. Test mutation, wrong IDs, missing objects, invalid bytes, overflow,
cross-repository separation, tree binding and module state isolation.

Report median and nearest-rank p95, paired median savings, wins, physical
reads, cache hits, retained bytes and the fraction of total batch time in
Git reads. For a repeatable reuse advantage require all controls, fewer
physical reads, at least six strictly faster paired batches out of eight
and positive cumulative elapsed savings in both processes for that project
and policy. Show the effect of selection separately with profiling charged
once. Keep the experiment offline regardless of the outcome.
