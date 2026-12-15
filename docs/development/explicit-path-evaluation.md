# Does it pay to discover module paths before querying Git?

**Keep this strategy in the offline benchmark.** Counting discovery on
every batch, literal path queries consistently beat individual reads in
five of six Ramda cases and zero of six d3-array cases. They beat both
alternatives in four Ramda cases. Those four all exceeded a listing
limit and used a current revision. At exactly 512 entries, recursive
listing won every paired round against literal paths in both libraries.

The cost of loading the original graph explains why fewer execution
queries can be misleading. On d3-array with both paths known, five
listings replace ten individual queries, but discovery adds six Git
calls. On Ramda, five listings replace 90 queries at a discovery cost
of 38 calls. With 513 entries, the Ramda batches saved 28.5% and 34.6%
against individual reads across the six rounds in each process.

[Protocol](explicit-path-protocol.md) · [Measured data](explicit-path-results.json) ·
[Initial series](explicit-path-initial.json) · [Previous experiment](limit-evaluation.md)

## Design and checks

We ran the pinned d3-array sets-b and Ramda center-b edits in disposable
copies. The [fixture setup](../../scripts/benchmarks/measure-contract-limits.mjs)
pads the original with unrelated files and checks both real Git merge
directions. In this experiment we ran all nine checks together on the
base, each side and both merge results. Each visit uses a fresh VM,
even when both merges produce the same tree. Only verified immutable
blob bytes can be shared within a clone and batch.

- **Individual** runs an exact Git query per module request.
- **Recursive** attempts a source directory listing per visit with
  limits of 512 entries and 65,536 bytes. Overflow triggers individual
  reads for that visit.
- **Explicit** [loads the original modules](../../scripts/benchmarks/contract-path-reader.mjs)
  in an independent VM with no contract checks. It uses individual reads
  and verifies the revision and tree. Only candidate paths bound to the
  project, revision and tree pass to execution. Each tree gets its own
  literal Git query with at most 96 paths and 16 KiB of path arguments.
  Missing or unusable entries fall back to individual reads.

The first three conditions keep the original paths intact. Byte overflow
means 65,537 bytes. The last three conditions vary that case. The new
identity import appears on the right and both merges. It triggers three
exact queries in d3-array and six in Ramda including the internal
dependency. Withholding the caller triggers five. Marking the list with
the unpadded parent revision disables all explicit listings while still
charging discovery. Execution then uses 10 or 90 exact queries.

The [checker](../../scripts/benchmarks/check-contract-paths.mjs) compares
the pinned parent, edits, listing dimensions, tree IDs, ordered lookup
evidence and contract outcomes. Every batch matched the individual
reference. We retained the NaN equality failure on the d3-array side
and the odd median type failure that appears only after merging the
Ramda edits. A clean textual merge alone did not catch these behaviors.

## Git calls per batch

Counts include revisions, index tree writes, exact lookups, listing
attempts and blob reads. Discovery is included in Explicit total.
Execution fallback counts only exact lookups after discovery.

| Library | Condition | Individual | Recursive | Explicit total | Discovery | Execution fallback |
|---|---|---:|---:|---:|---:|---:|
| d3-array | 512 entries | 23 | 18 | 24 | 6 | 0 |
| d3-array | 513 entries or byte overflow | 23 | 28 | 24 | 6 | 0 |
| d3-array | Added import | 28 | 33 | 29 | 6 | 3 |
| d3-array | Caller omitted | 23 | 28 | 29 | 6 | 5 |
| d3-array | Stale revision | 23 | 28 | 29 | 6 | 10 |
| Ramda | 512 entries | 151 | 66 | 104 | 38 | 0 |
| Ramda | 513 entries or byte overflow | 151 | 156 | 104 | 38 | 0 |
| Ramda | Added import | 161 | 166 | 114 | 38 | 6 |
| Ramda | Caller omitted | 151 | 156 | 109 | 38 | 5 |
| Ramda | Stale revision | 151 | 156 | 189 | 38 | 90 |

## Timing

We ran two consecutive Node processes under Ubuntu on WSL x64 using
Node 22.22.2 and Git 2.43.0. The second reversed the case order. Each
case had an untimed full reference, a warm-up per strategy and all six
permutations of the three strategies as paired rounds. That gives 432
timed batches, each with 45 checks. Timers include the Git subprocesses,
module validation and VM execution. Fixture construction, merging,
reference comparisons and reporting are outside the timers.

All pairs below show the first process / second process. Medians and
nearest-rank p95 are in milliseconds. With six samples p95 is the
maximum. These measurements describe warmed local runs on the two
graphs. They cannot establish a universal cutoff for other repositories.

### Median batch time

| Library | Condition | Individual | Recursive | Explicit total | Discovery alone |
|---|---|---:|---:|---:|---:|
| d3-array | 512 entries | 84.1 / 94.1 | 71.8 / 76.5 | 90.0 / 93.2 | 18.8 / 19.0 |
| d3-array | 513 entries | 109.4 / 87.0 | 133.1 / 104.6 | 112.0 / 88.4 | 23.8 / 17.2 |
| d3-array | Byte overflow | 109.3 / 84.0 | 135.8 / 95.1 | 122.7 / 86.5 | 23.7 / 18.3 |
| d3-array | Added import | 87.9 / 91.0 | 108.0 / 113.7 | 92.7 / 101.5 | 16.3 / 17.5 |
| d3-array | Caller omitted | 76.8 / 77.6 | 92.2 / 95.9 | 91.0 / 99.4 | 16.0 / 17.8 |
| d3-array | Stale revision | 80.2 / 86.8 | 93.3 / 98.0 | 95.5 / 106.4 | 17.8 / 18.3 |
| Ramda | 512 entries | 456.0 / 559.2 | 234.7 / 299.3 | 354.5 / 445.9 | 108.5 / 140.3 |
| Ramda | 513 entries | 515.6 / 557.0 | 513.5 / 551.6 | 378.8 / 398.5 | 117.9 / 117.8 |
| Ramda | Byte overflow | 517.4 / 540.1 | 535.3 / 581.9 | 359.7 / 424.5 | 115.0 / 127.1 |
| Ramda | Added import | 513.7 / 601.2 | 504.7 / 557.6 | 394.3 / 393.7 | 112.3 / 122.8 |
| Ramda | Caller omitted | 491.3 / 471.2 | 555.2 / 477.7 | 388.5 / 327.8 | 113.6 / 101.0 |
| Ramda | Stale revision | 569.1 / 514.3 | 606.1 / 501.7 | 692.2 / 572.0 | 122.9 / 109.1 |

### p95 batch time

| Library | Condition | Individual | Recursive | Explicit total |
|---|---|---:|---:|---:|
| d3-array | 512 entries | 97.4 / 113.3 | 77.6 / 85.7 | 92.9 / 98.4 |
| d3-array | 513 entries | 118.0 / 96.6 | 140.8 / 109.5 | 132.0 / 106.1 |
| d3-array | Byte overflow | 159.0 / 105.0 | 164.9 / 100.2 | 184.8 / 98.7 |
| d3-array | Added import | 95.0 / 163.8 | 122.0 / 138.0 | 104.9 / 119.1 |
| d3-array | Caller omitted | 85.1 / 96.1 | 112.7 / 112.6 | 101.6 / 123.4 |
| d3-array | Stale revision | 85.6 / 127.8 | 122.3 / 129.4 | 107.8 / 127.0 |
| Ramda | 512 entries | 483.2 / 896.6 | 244.7 / 360.4 | 401.4 / 522.7 |
| Ramda | 513 entries | 630.0 / 706.2 | 582.4 / 627.4 | 402.8 / 419.7 |
| Ramda | Byte overflow | 538.3 / 706.3 | 624.5 / 627.0 | 483.0 / 483.1 |
| Ramda | Added import | 670.6 / 663.0 | 535.4 / 710.4 | 497.9 / 613.2 |
| Ramda | Caller omitted | 592.0 / 577.0 | 611.4 / 505.2 | 420.3 / 469.8 |
| Ramda | Stale revision | 617.2 / 568.0 | 711.5 / 580.7 | 796.0 / 637.6 |

### Paired differences including discovery

Savings equal comparator time minus Explicit time. Positive values favor
Explicit. The percentage uses the sum of comparator times. A repeatable
advantage requires all controls, at least five strict wins out of six
and a positive cumulative saving in each process.

| Library | Condition | Comparator | Wins | Median saving (ms) | Sum saved (ms) | Saved |
|---|---|---|---:|---:|---:|---:|
| d3-array | 512 entries | Individual | 2 / 4 | −6.6 / +5.0 | −15.0 / +18.5 | −2.9% / +3.2% |
| d3-array | 512 entries | Recursive | 0 / 0 | −18.5 / −16.0 | −101.4 / −91.2 | −23.4% / −19.8% |
| d3-array | 513 entries | Individual | 3 / 1 | −4.9 / −5.6 | −38.9 / −27.5 | −6.0% / −5.4% |
| d3-array | 513 entries | Recursive | 6 / 5 | +15.5 / +14.4 | +99.3 / +78.6 | +12.6% / +12.7% |
| d3-array | Byte overflow | Individual | 1 / 2 | −17.9 / −7.2 | −90.8 / −11.6 | −12.7% / −2.3% |
| d3-array | Byte overflow | Recursive | 4 / 5 | +21.9 / +6.0 | +30.0 / +35.3 | +3.6% / +6.3% |
| d3-array | Added import | Individual | 0 / 1 | −7.2 / −11.3 | −42.7 / −9.5 | −8.1% / −1.6% |
| d3-array | Added import | Recursive | 6 / 6 | +14.3 / +12.1 | +81.4 / +94.0 | +12.5% / +13.1% |
| d3-array | Caller omitted | Individual | 0 / 0 | −15.0 / −20.3 | −92.2 / −121.1 | −19.8% / −25.1% |
| d3-array | Caller omitted | Recursive | 3 / 3 | +0.8 / −0.5 | +13.8 / −19.4 | +2.4% / −3.3% |
| d3-array | Stale revision | Individual | 0 / 1 | −15.4 / −17.6 | −93.7 / −83.3 | −19.6% / −14.8% |
| d3-array | Stale revision | Recursive | 3 / 2 | −1.8 / −3.6 | +9.9 / −23.1 | +1.7% / −3.7% |
| Ramda | 512 entries | Individual | 6 / 5 | +81.3 / +113.3 | +553.1 / +903.9 | +20.6% / +24.9% |
| Ramda | 512 entries | Recursive | 0 / 0 | −124.0 / −155.9 | −724.3 / −896.4 | −51.5% / −49.1% |
| Ramda | 513 entries | Individual | 6 / 6 | +132.5 / +187.0 | +892.3 / +1247.6 | +28.5% / +34.6% |
| Ramda | 513 entries | Recursive | 6 / 6 | +138.7 / +186.5 | +878.2 / +1005.9 | +28.2% / +29.9% |
| Ramda | Byte overflow | Individual | 5 / 6 | +155.3 / +134.5 | +795.6 / +866.9 | +26.0% / +25.4% |
| Ramda | Byte overflow | Recursive | 5 / 6 | +172.2 / +161.1 | +977.8 / +901.7 | +30.1% / +26.2% |
| Ramda | Added import | Individual | 6 / 6 | +143.8 / +161.8 | +858.1 / +894.7 | +26.2% / +25.5% |
| Ramda | Added import | Recursive | 6 / 5 | +102.4 / +139.9 | +611.4 / +851.4 | +20.2% / +24.5% |
| Ramda | Caller omitted | Individual | 6 / 5 | +119.7 / +137.7 | +694.5 / +799.0 | +22.8% / +27.6% |
| Ramda | Caller omitted | Recursive | 6 / 6 | +157.1 / +131.1 | +920.5 / +749.6 | +28.1% / +26.3% |
| Ramda | Stale revision | Individual | 0 / 0 | −136.2 / −55.9 | −755.4 / −391.4 | −22.3% / −12.8% |
| Ramda | Stale revision | Recursive | 0 / 0 | −84.5 / −64.7 | −427.0 / −430.2 | −11.5% / −14.3% |

### Secondary estimate excluding discovery

Subtracting each sample's discovery duration gives three repeatable
wins against Individual on d3-array and five on Ramda. This arithmetic
does not measure cache reuse. It omits the cost of checking and
invalidating a retained graph and cannot remove filesystem warming.

| Library | Condition | Explicit execution median (ms) | Saved vs Individual | Saved vs Recursive |
|---|---|---:|---:|---:|
| d3-array | 512 entries | 69.8 / 70.2 | +19.1% / +25.7% | +2.9% / +8.0% |
| d3-array | 513 entries | 88.0 / 71.2 | +16.1% / +14.3% | +30.8% / +29.1% |
| d3-array | Byte overflow | 101.1 / 67.1 | +11.5% / +20.0% | +24.3% / +26.7% |
| d3-array | Added import | 76.7 / 83.8 | +10.8% / +15.7% | +27.8% / +27.9% |
| d3-array | Caller omitted | 75.2 / 80.8 | +1.4% / −2.4% | +19.7% / +15.4% |
| d3-array | Stale revision | 77.5 / 87.0 | +2.6% / +5.3% | +20.0% / +14.4% |
| Ramda | 512 entries | 236.8 / 301.0 | +46.6% / +48.2% | −2.0% / −2.9% |
| Ramda | 513 entries | 251.1 / 275.5 | +52.1% / +54.3% | +51.9% / +51.0% |
| Ramda | Byte overflow | 244.7 / 296.6 | +51.1% / +48.0% | +53.8% / +48.5% |
| Ramda | Added import | 280.8 / 269.6 | +47.1% / +47.3% | +42.8% / +46.7% |
| Ramda | Caller omitted | 270.3 / 223.9 | +46.6% / +49.6% | +50.3% / +48.7% |
| Ramda | Stale revision | 563.8 / 461.9 | +0.7% / +8.7% | +9.5% / +7.5% |

## Audit and reproduction

The [initial series](explicit-path-initial.json) already charged discovery
time but counted only execution Git calls. After independent review we
added separate discovery counters and retained rejected observations
during discovery and graph comparison. We reran the entire protocol.
The tables use only the rerun. Both series agreed on all primary results
against Individual. Against Recursive, d3-array byte overflow passed
only in the first series. No observations from the two series were pooled.
The raw sessions were also checked independently against the references,
totals, paired differences and reported statistics.

Prepare the [local public copies](paired-edits.md#reproduce-grading-without-a-model).
Use only the pinned trusted fixtures. A VM provides state isolation and
does not sandbox untrusted code. From the repository root in Bash run

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-contract-paths.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-contract-paths.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-explicit-paths.test.js tests/contract-limits.test.js tests/contract-trees.test.js
```

The tests replay the recorded rerun without external projects. New
timings will vary. Before considering a runtime change, measure the real
cost of retaining only path hints across distinct tasks on a shared base
and verify invalidation independently of the contract outcomes.
