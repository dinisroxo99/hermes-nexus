# Does the position of a large Git object change execution time?

Freeze before timing. The [on-demand study](demand-blobs-evaluation.md)
observed three pending payload blocks when both large files were in
the interior of a Ramda listing. Its diagnostic excluded timing.
Reproduce those observations before measuring new cases.

Use the same pinned Ramda mean and median edits, including the deliberate
regression, with both a dropped import and the alias that retains it.
Add 96 or 132 KiB of inert comments per file. Use three placements in
the original list of 18 paths, numbered from one.

| Placement | Modules | Positions | Needed after the import is dropped |
|---|---|---|---|
| Outer | add, sum | 1, 18 | Neither |
| Gaps | _createReduce, _xwrap | 4, 14 | Neither |
| Used | _curry1, _isPlaceholder | 5, 10 | Both |

Freeze separate exact traces. Require the same original paths, visit
order, demand indices and outcomes as the corresponding unpadded edit.
Check every changed object length and every untouched object ID.
Physical placements change which files carry the extra bytes. Compare
planners within each tree to separate planning order from file content.

- Sized packs objects in listing order.
- Ends moves the first and last large objects to the ends of the
  fresh object sequence before applying Sized. Keep all other objects
  in relative order. Leave zero or one large object in place.
- Fence reads large objects individually and ends each group at a gap.
- Demand reads large objects individually and packs across gaps.

Use live metadata with the existing inclusive 64 KiB cutoff, 24-object
maximum, 256 KiB framed reply limit and separate 256 KiB pending payload
cap. No planner sees the reference or future demand. Preserve original
listing positions, per-clone storage within one task, exact recovery,
independent VMs and both Git merge directions. Run offline on trusted
disposable clones. Require exact ordered request and module evidence,
all 45 outcomes per task, no rejected replies and no overflow.

Measure calls, blocked groups, individual reads, unused payload, total
pipe bytes and elapsed time. Include batch stdin and all Git stdout
including listings and five tree IDs. Exclude argv and stderr. Charge
metadata, reordering, validation, recovery and contracts. Exclude
fixture preparation, original path discovery, grading and reporting.
Retain raw sessions and any failures.

Use consecutive forward and reverse case orders. Warm each arm once
per case per process. Run eight paired rounds in balanced order and
its reverse. Report median and nearest-rank p95, strict wins, median
paired savings and cumulative savings. Compare Demand with Sized,
Fence and Ends, and Ends with Sized. Primary tests are Demand and
Ends against Sized in each 132 KiB Gaps case. Require fewer blocks
and calls separately from timing. A repeatable timing win needs at
least seven strict wins in eight and positive cumulative savings in
each process for that case. Report the other placements and sizes
separately. Keep the study offline.
