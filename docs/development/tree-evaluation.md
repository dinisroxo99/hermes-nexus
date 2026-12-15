# Bounded Git tree lookups during contract execution

A single bounded listing per tree was faster in **63 of 64 paired
comparisons**. With [verified blob reuse](blob-evaluation.md) already
enabled, replacing individual lookups cut the time for eight batches by
15.6% and 16.1% on d3-array, and 55.5% and 51.3% on Ramda. The ordered
evidence for every requested module matched the individual queries.
All full contracts were executed again. Keep the experiment offline.

## Paired results

The [protocol](tree-protocol.md) held the eight pairs and all checks
fixed. Each library has four pairs of edits, with nine checks per pair
on the base, both isolated edits and both merged trees. That makes 180
executions per batch. Each cell below shows process 1 / process 2.
Times are milliseconds. A win is a strictly shorter batch compared with
individual queries under the same blob policy. The percentage uses
the sum of the eight differences divided by the sum of the eight
individual-query batch times.

| Library | Blob reads | Wins out of 8 | Median paired saving | Saved over 8 batches | Percent saved |
| --- | --- | ---: | ---: | ---: | ---: |
| d3-array | Fresh | 7 / 8 | 45.8 / 53.2 | 230.1 / 523.5 | 8.3% / 17.2% |
| d3-array | Reused | 8 / 8 | 45.2 / 49.4 | 392.4 / 424.4 | 15.6% / 16.1% |
| Ramda | Fresh | 8 / 8 | 1110.7 / 1016.5 | 8774.6 / 8013.2 | 40.0% / 40.1% |
| Ramda | Reused | 8 / 8 | 1211.7 / 1056.4 | 9747.6 / 8205.2 | 55.5% / 51.3% |

All four comparisons met the rule of fewer Git tree queries, at least
six wins and positive total savings in each process. The slowest batch
with fresh blobs in the first d3-array process took longer with listing.
For a separate comparison, switching on both listing and blob reuse
together saved 24.0% / 26.9% in d3-array and 64.4% / 60.9% in Ramda
against individual queries and fresh blobs in these same rounds.

## Command costs

Tree and blob counts are physical Git invocations per batch. The last
column measures time inside Git tree calls, including process startup and
transfer. Parsing and validating the listing, computing evidence, building
fresh VMs and executing checks are included in batch time. Nearest-rank
p95 is the slowest of the eight samples.

| Library | Strategy | Trees | Blobs | Median batch | p95 batch | Median tree calls |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| d3-array | Individual | 40 | 40 | 342.9 / 376.0 | 395.2 / 469.0 | 112.5 / 124.4 |
| d3-array | Listed | 20 | 40 | 307.1 / 306.9 | 417.0 / 381.5 | 59.7 / 60.0 |
| d3-array | Individual + reuse | 40 | 28 | 306.2 / 330.5 | 355.3 / 376.4 | 110.6 / 118.1 |
| d3-array | Listed + reuse | 20 | 28 | 262.7 / 264.9 | 291.5 / 324.2 | 56.6 / 58.8 |
| Ramda | Individual | 400 | 400 | 2776.3 / 2465.8 | 2906.4 / 2704.7 | 1219.4 / 1104.8 |
| Ramda | Listed | 20 | 400 | 1659.4 / 1480.8 | 1845.7 / 1640.5 | 67.4 / 60.9 |
| Ramda | Individual + reuse | 400 | 202 | 2236.2 / 1959.2 | 2382.6 / 2186.9 | 1237.6 / 1105.1 |
| Ramda | Listed + reuse | 20 | 202 | 981.3 / 938.6 | 1215.6 / 1244.9 | 65.7 / 63.6 |

The d3-array batches read 1,220 directory entries (82,880 bytes) to
serve 40 requested paths. Ramda read 7,160 entries (527,360 bytes) to
serve 400. Each batch traversed 20 trees with fresh lookup state on
each change of clone or tree. The largest single listing was 358 entries
and 26,368 bytes. No timed listing required fallback. These measurements
do not establish the cost for larger repositories or a mutable checkout.

## Integrity and isolation

- The [reader](../../scripts/benchmarks/contract-tree-reader.mjs) retains
  one map for a single clone, exact tree and source directory. Git emits
  NUL-delimited records. Each listing is capped at 64 KiB and 512 entries.
  Paths are restricted to at most 256 ASCII characters and eight components.
  Each entry must identify a regular file with mode `100644` and a full
  Git blob ID.
- Invalid, duplicated, conflicting or truncated records discard the map.
  Unavailable listings and absent paths use the original individual query.
  Missing or invalid individual evidence still fails the run. Tests cover
  malformed records, real Git output overflow, changed modes, removed paths,
  dirty copies, clone changes and stateful modules.
- Each strategy hashes the ordered clone names, tree IDs, requested paths
  and exact returned Git records. The digest must agree across all batches
  and both processes. Each consumer still verifies the blob bytes. Fresh
  VMs and module graphs isolate tree executions. No result or VM is reused.
- Both processes repeated the two merge directions for every pair. The
  [verifier](../../scripts/benchmarks/check-contract-trees.mjs) compares
  Git evidence and full results against the digest-pinned
  [preceding report](blob-results.json). Four compatible pairs, one
  interaction and three isolated regressions were preserved, including
  each individual failed check. No earlier timing was used as a control.

## Reproduce

Use the [local public copies](paired-edits.md#reproduce-grading-without-a-model).
The two processes ran serially on Ubuntu under WSL x86-64, Node 22.22.2
and Git 2.43.0. The second reversed library order. Provisioning, coverage
setup, task observation, actual merging and comparison were outside the
batch timers. Each process ran a fresh full reference, a warm-up per
strategy and eight rounds with balanced positions and transitions.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-contract-trees.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-contract-trees.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-trees.test.js tests/contract-blobs.test.js tests/contract-timing.test.js
```

The [recorded report](tree-results.json) includes all 128 timed batches
in nanoseconds. An independent Python calculation verified evidence,
counts, medians, p95, paired differences and totals. The previous report
also replayed byte for byte. Fresh times will vary. Before widening use,
measure the cost of falling back when unrelated paths exceed the limits.
