# Reuse of original path hints across tasks

Freeze this design before timing. Use the original unpadded public commits
from [the blob study](blob-results.json). Keep its four distinct task pairs
per project, with one additional caller change per project from the
[explicit path study](explicit-path-evaluation.md). Use the pinned caller
blobs from its [protocol](explicit-path-protocol.md). Run each project in
one disposable clone with both actual merge directions for each pair.

Run the two sets or center pairs in order, then the second pair with a
new identity dependency, then the two grid or keys pairs. Require five
distinct edit combinations. All three strategies visit the same five
trees per task with the full suite, new VMs and a fresh verified blob
reader per task. Keep no bytes, results, modules or indexes across tasks.

1. Individual reads every module path separately.
2. Fresh rediscovers the original graph and uses literal path queries.
3. Reuse starts each sequence with one empty slot. Bind path hints to
   the source clone, project, revision, tree and ordered entry paths.
   Replace on mismatch. Measure validation, storage and discovery.
   Reject incomplete bindings and fall back to individual queries for
   uncovered imports. Test invalidation of each identity component.

Verify all ordered lookup digests and outcomes against Individual and
pinned references, including failures and new imports. Preserve rejected
sessions. Record Git operations, path hint size, misses, hits and elapsed
nanoseconds. Compare total time for five tasks including cold discovery
and the entry switch. Also report the cumulative time after each task.
Exclude fixture setup, oracle comparisons and formatting.

Run two consecutive processes in opposite project order. Warm each
strategy once per project, then use all six strategy permutations as
paired rounds. Require all controls, at least five strict wins and
positive total saving in each process for a repeatable advantage against
each comparator. Report median and nearest-rank p95, paired wins,
median and cumulative paired savings. Keep this experiment offline.
