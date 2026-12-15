# Cost of falling back at Git listing limits

Freeze this protocol before collecting timings. Repeat the provider and
caller edits from [sets-b and center-b](../../scripts/benchmarks/blob-cases.json)
on pinned local copies of d3-array and Ramda. These include an isolated
regression and a merge-only regression. In disposable repositories add
unrelated ordinary files under the source directory. Use four separate
base commits per library and process.

| Case | Target | Other constraint |
| --- | ---: | --- |
| entries-at | 512 entries | Below 65,536 bytes |
| entries-over | 513 entries | Below 65,536 bytes |
| bytes-at | 65,536 bytes | Below 512 entries |
| bytes-over | 65,537 bytes | Below 512 entries |

Check the actual NUL-delimited listing size and count on the base, both
isolated edits and both real merge trees. Verify the original parent,
added paths, provider and caller blob IDs, merge symmetry, every named
outcome against the unpadded control and the complete ordered evidence
for each module request across strategies. Fail closed on missing source.
Keep failed observations and slow runs.

## Strategies

- Individual always queries each requested path.
- Listed tries one bounded listing per visit to a tree, then falls back
  to exact individual queries on invalid or incomplete evidence.
- Once remembers a size overflow only for the same clone, exact tree and
  source prefix within this batch. On another visit, skip that listing
  and still resolve every requested path individually. Never carry hints
  across batches or remember transient errors as size overflows.

All strategies start empty and use the same verified blob reuse. Split
the nine checks into the first four and remaining five in manifest order.
Run each group on all five trees with fresh VMs and module graphs. This
exercises repeated visits without repeating a check on the same stage.
Reference the original unsplit suite and recompute every verdict.

## Comparison

Run two sequential Node processes on one host. Reverse the order of the
eight cases in the second process. Warm up each strategy once, then use
all six permutations of the three strategies as six paired rounds.
Record monotonic batch time, Git lookup time, exact queries, listing
attempts, failures, suppressed attempts and source reads. Include reader
setup, listing, verification, any fallback, VM creation and all executions.
Exclude fixture creation, merging, reference comparisons and formatting.

Report median and nearest-rank p95, strict paired wins, median paired
savings and cumulative savings over six rounds. Compare both listing
modes against Individual and Once against Listed within each case. A
repeatable advantage requires all correctness controls, at least five
wins and positive cumulative savings in each process for that case.
Separate saved calls from elapsed savings. Keep the study offline.
