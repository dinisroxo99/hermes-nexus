# Timing bounded Git tree lookups

Freeze this protocol before timing. Use the same [eight pairs](../../scripts/benchmarks/blob-cases.json)
as the [blob experiment](blob-evaluation.md) to isolate the lookup change.
Repeat the Git operations and execute all 36 requests per library on five
trees each. Compare the new observations against the previous recorded
Git inputs and contract outcomes. Do not compare times across studies.

## Strategies

Cross individual path queries and a bounded recursive Git listing with
both fresh blob reads and verified per-clone, per-batch blob reuse. Use
full suites for every strategy. Each batch starts empty. Include the
cost of listing, decoding, validating, lookup and any fallback. Every
strategy records the same ordered evidence for each requested module
including clone identity, tree, path, mode, type and object ID.

Keep only one active directory, exact tree and source prefix at a time.
Bound each listing to 64 KiB and 512 entries. Require complete NUL
framing, exact paths, unique regular blobs and full SHA-1 IDs. On error,
overflow, ambiguity, invalid bytes or unsupported entries discard the
listing. Use an individual Git query when the listing is unavailable
or omits a requested path. Missing or invalid individual evidence must
still fail the contract run. Test these cases and independent VM state.

## Measurement

Use two sequential Node processes, reversing library order in the second.
Use fresh disposable repositories. Keep the prior reference run, warm-up
per strategy and eight balanced rounds. Exclude provisioning, coverage
setup, task observation, actual merging, correctness comparisons and
formatting. Include fresh VMs, graph construction, routing, Git calls,
source verification and all requested executions. No warm state crosses
batches. Preserve negative results and failed controls.

Verify agreement with individual lookups for all requested entries, Git
trees, results, failures, logical source requests and physical blob reads
under the same blob policy. Count listings, served paths, fallback calls,
bytes and entries. Report median and nearest-rank p95 batch time, Git
lookup time, paired wins, median paired savings and cumulative savings
over eight rounds. A repeatable advantage requires all controls, fewer
physical tree queries, at least six strictly faster paired batches and
positive cumulative savings in each process for the project and blob
policy. Report the two libraries separately. Keep the study offline.
