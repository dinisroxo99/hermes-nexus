# When does contract selection save time?

Only intact coverage on d3-array met the [timing rule](timing-protocol.md)
in both processes. It won all 16 paired rounds. After eight batches the
savings including setup were 757 ms and 156 ms. Ramda ran 30 of 44 checks
with intact coverage and still took longer overall. **Keep selection
offline.** None of the three coverage conditions paid for setup in the
first batch on either library.

## What ran

The [eight new pairs](../../scripts/benchmarks/timing-cases.json) use
four provider and caller combinations at the same two public revisions
as the [fallback study](fallback-evaluation.md). Each pair changes both
files. Git merged all pairs cleanly in both directions. Each suite has
eleven named checks, including one with 32,768 elements.

| Library | Provider and caller | Pair A | Pair B |
| --- | --- | --- | --- |
| d3-array | min and transpose | Compatible | Interaction on an empty row |
| d3-array | permute and sort | Compatible | Right edit broke accessor and tie ordering |
| Ramda | times and repeat | Compatible | Left edit shifted the callback index |
| Ramda | adjust and update | Compatible | Right edit broke negative indexing |

In the interaction, one edit made the minimum calculation ignore zero.
The other passed row lengths directly to it. Only the combination
failed the empty-row contract. Compatibility here is limited to the
checks exercised. All four strategies preserved every observed failing
check and all eight classifications. The two processes agreed on the
Git objects, original coverage, decisions and complete reference results.

A batch repeats all four pairs in one library. Full requests 44 checks,
each on the original, both isolated edits and both merged trees. Intact
uses verified coverage of either changed line. Partial removes the first
trace in the second suite (ordering or replacement), forcing that whole
suite to run. Stale binds both records to another revision and runs
both suites in full. Selection is fixed before merging and recomputed
from the same receipts inside every batch. Each timed result must match
the corresponding subset of the full reference on the same trees.
The [verifier](../../scripts/benchmarks/check-contract-timing.mjs) also
rejects omitted failures even when the overall classification survives.

## Elapsed time

All times are in milliseconds. Each cell gives process 1 / process 2.
Each process had eight paired rounds per library. A win means strictly
faster than Full in the same round. The median saving uses the paired
differences. With eight samples the nearest-rank p95 is the maximum.

| Library | Strategy | Requests | Median | p95 | Wins out of 8 | Median saving |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| d3-array | Full | 44 | 474.4 / 539.4 | 544.1 / 562.3 | — | — |
| d3-array | Intact | 20 | 374.8 / 473.6 | 389.2 / 536.8 | 8 / 8 | +111.2 / +75.2 |
| d3-array | Partial | 32 | 442.9 / 527.2 | 524.3 / 619.5 | 5 / 4 | +31.0 / +7.0 |
| d3-array | Stale | 44 | 518.1 / 581.9 | 603.5 / 625.1 | 1 / 1 | −43.0 / −48.3 |
| Ramda | Full | 44 | 1074.9 / 1058.5 | 1248.3 / 1246.5 | — | — |
| Ramda | Intact | 30 | 1076.3 / 1106.1 | 1348.8 / 1199.2 | 2 / 3 | −54.5 / −37.7 |
| Ramda | Partial | 38 | 1070.1 / 1088.8 | 1154.5 / 1208.6 | 5 / 5 | +25.0 / +23.5 |
| Ramda | Stale | 44 | 1049.0 / 1120.0 | 1208.4 / 1211.8 | 5 / 5 | +27.2 / +25.6 |

Intact skipped both large inputs in d3-array and kept both in Ramda.
Median planning time for intact coverage was 38.1 / 49.8 ms in d3-array
and 42.1 / 48.7 ms in Ramda. All strategies still read Git objects and
create fresh VMs. These observations cannot isolate the cause of the
timing difference. Repeated rounds measure variation on the same edits.

## Recovering setup costs

We measured profiling and trusted index construction eight times per
library per process. The first sample is charged once for a cold profile.
A warm profile is already available. Every check still runs from scratch.

| Library | First setup | Median setup | p95 setup |
| --- | ---: | ---: | ---: |
| d3-array | 170.3 / 340.1 | 147.9 / 339.4 | 170.3 / 369.5 |
| Ramda | 341.5 / 312.8 | 314.4 / 164.3 | 341.5 / 312.8 |

Positive values below are cumulative savings relative to Full. Recovery
is the first batch after which the cold saving stayed positive through
batch eight. The protocol requires recovery and at least six wins in
**each** process, with all correctness controls passing.

| Library | Strategy | Cold 1 | Cold 4 | Cold 8 | Warm 8 | Recovery |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| d3-array | Intact | −70.1 / −333.5 | +285.8 / −176.7 | +756.7 / +156.4 | +927.0 / +496.5 | 2 / 7 |
| d3-array | Partial | −134.8 / −369.9 | −137.8 / −308.8 | +31.5 / −318.8 | +201.8 / +21.3 | 8 / — |
| d3-array | Stale | −201.1 / −338.3 | −353.1 / −468.3 | −540.2 / −669.4 | −369.9 / −329.2 | — / — |
| Ramda | Intact | −449.3 / −570.1 | −650.1 / −809.3 | −632.0 / −661.6 | −290.5 / −348.8 | — / — |
| Ramda | Partial | −423.2 / −452.7 | −447.0 / −377.3 | −301.7 / −336.5 | +39.8 / −23.7 | — / — |
| Ramda | Stale | −451.0 / −498.8 | −348.2 / −449.3 | −294.8 / −448.5 | +46.7 / −135.7 | — / — |

## Reproduce

Use the [local project copies](paired-edits.md#reproduce-grading-without-a-model)
on Linux. These measurements used Ubuntu on WSL x86-64, Node 22.22.2
and Git 2.43.0. Run the two processes serially on one host. The second
reverses library order. Each uses fresh disposable repositories, an
untimed reference and one warm-up per strategy before the balanced rounds.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-contract-timing.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-contract-timing.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-timing.test.js
```

The [report](timing-results.json) preserves 128 timed batches and 32
setup samples in nanoseconds, with shared inputs and outcomes recorded
once. Timers include routing, optional diff reads, selection and contract
execution. Provisioning, prediction, merging, reference comparisons
and reporting are outside the batch timer. No samples were discarded.
An independent tally reproduced the paired statistics and recovery
points. The tests replay the recorded measurements. New runs will have
different durations. These data cover one host and eight controlled
pairs, with no inference about savings beyond eight batches.
