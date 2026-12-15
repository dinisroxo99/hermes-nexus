# Does path discovery pay across distinct tasks?

**On Ramda, reusing original paths saved 18.3–21.5% over rediscovery
and 38.0–40.2% over individual reads.** Reuse won every paired round
against both strategies in both processes. On d3-array the result
against individual reads changed from an 8.0% saving to a 0.2% loss.
Neither comparison met the repeatability rule on d3-array.

Keep reuse in the offline benchmark. The two-module graphs do not
establish a benefit, and the 18- and 22-module graphs come from a single
library. This experiment measures actual reuse, including the cost of
checking the supplied base on every hit. The
[previous study](explicit-path-evaluation.md) subtracted discovery
time to estimate the possible benefit.

[Protocol](path-reuse-protocol.md) · [Recorded results](path-reuse-results.json) ·
[Reader](../../scripts/benchmarks/contract-path-slot.mjs) ·
[Verification](../../scripts/benchmarks/check-path-reuse.mjs)

## What crossed the task boundary

Each sequence started empty. We retained a single serialized key and
the names of original modules. The key includes the absolute source
clone path in the disposable fixture, project, commit, tree and ordered
entry paths. The fixture keeps each clone directory stable throughout
the sequence. Even a hit checks HEAD and resolves the commit tree
again. A mismatch in key replaces the retained graph. A failed binding
check stops the measurement. No edited module is added to the slot.

Every task starts with a new Git reader. Each of the five visits
creates a fresh VM and module graph and rechecks every requested module.
Only verified bytes can be shared within the same clone and task.
The tests also change the project and clone independently, reverse the
entries, supply an invalid tree, advance HEAD without changing the tree
and attempt to mutate returned paths. A stateful module starts at the
same value on both consecutive hits and its blob is read again.

## Workload and controls

We used the original public commits without directory padding. The
[measurement](../../scripts/benchmarks/measure-path-reuse.mjs) replays
the four edit pairs per project from the [blob study](blob-evaluation.md)
and adds the caller variant with a pinned identity import. Each task has
its own pair of edits and actual Git merges in both directions.

| Task | d3-array | Ramda | Reuse behavior |
|---|---|---|---|
| 1 | sets-a | center-a | Discover the first graph |
| 2 | sets-b | center-b | Hit with changed edits |
| 3 | sets-b-import | center-b-import | Hit with new dependencies |
| 4 | grid-a | keys-a | Replace after entry change |
| 5 | grid-b | keys-b | Hit on the second graph |

Individual uses exact Git reads. Fresh builds a new slot on every
task. Reuse retains one slot for five tasks. Both listing strategies
resolve original names separately in each visited tree. In task 3,
exact queries covered the new dependency on the right and both merges,
three lookups for d3-array and six for Ramda including the internal
dependency. The recorded key and path payloads occupied 204 and 194
bytes for d3-array and 647 and 772 bytes for Ramda. These are encoded
lengths for the two graphs in the measured clones. They exclude JS
object overhead and can vary with the absolute clone path.

The two processes used opposite project order, one warm-up per strategy
and all six strategy orders per project. Each of the 360 timed batches
ran nine checks on the base, both isolated edits and both merge results.
All 16,200 outcomes matched the full individual references. Ordered
module evidence matched as well. The original side failures and the
Ramda interaction that appears only on merge remained visible.
An independent calculation checked both raw sessions, the Git call
counts, cumulative times, paired differences and import fallback.

## Git calls in one sequence

These totals include all discovery reads, revision checks, index tree
writes, listings, individual lookups and blob reads.

| Library | Strategy | Task 1 | Task 2 | Task 3 | Task 4 | Task 5 | Total |
|---|---|---:|---:|---:|---:|---:|---:|
| d3-array | Individual | 23 | 23 | 28 | 23 | 23 | 120 |
| d3-array | Fresh | 24 | 24 | 29 | 24 | 24 | 125 |
| d3-array | Reuse | 24 | 20 | 25 | 24 | 20 | 113 |
| Ramda | Individual | 151 | 151 | 161 | 183 | 183 | 829 |
| Ramda | Fresh | 104 | 104 | 114 | 124 | 124 | 570 |
| Ramda | Reuse | 104 | 68 | 78 | 124 | 80 | 454 |

## Timing

Times are in milliseconds. Each pair shows forward / reverse process
order on Ubuntu WSL x64, Node 22.22.2 and Git 2.43.0. Each task column
shows median cumulative time through that task. The nearest-rank p95
for five tasks is the maximum of six totals. The last column shows
median time spent on path discovery and lookup across all five tasks,
already charged in the totals. Git setup, merges, comparisons against
the oracle and report formatting are outside the timers.

| Library | Strategy | 1 | 2 | 3 | 4 | 5 | p95 for 5 | Path preparation |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Individual | 77.7 / 84.5 | 155.2 / 171.6 | 245.5 / 270.1 | 325.8 / 363.7 | 415.2 / 446.1 | 488.1 / 471.0 | 0.0 / 0.0 |
| d3-array | Fresh | 80.6 / 88.3 | 159.7 / 175.1 | 258.7 / 278.1 | 339.1 / 375.6 | 424.3 / 464.8 | 435.2 / 537.7 | 84.7 / 94.3 |
| d3-array | Reuse | 80.3 / 86.9 | 147.6 / 161.3 | 232.2 / 266.0 | 315.4 / 363.0 | 391.0 / 444.3 | 418.4 / 508.8 | 47.7 / 55.3 |
| Ramda | Individual | 473.1 / 478.8 | 999.4 / 989.7 | 1486.1 / 1489.3 | 2037.3 / 2090.7 | 2610.1 / 2644.6 | 3018.7 / 2845.9 | 0.0 / 0.0 |
| Ramda | Fresh | 406.2 / 373.6 | 767.1 / 780.2 | 1172.6 / 1214.7 | 1596.3 / 1655.0 | 2008.3 / 2061.3 | 2457.7 / 2215.7 | 656.9 / 660.7 |
| Ramda | Reuse | 339.2 / 353.9 | 612.3 / 618.3 | 900.0 / 911.2 | 1338.4 / 1388.3 | 1644.6 / 1679.2 | 1838.3 / 1807.4 | 262.4 / 293.1 |

Positive savings favor Reuse. The percentage is the sum of paired
differences divided by the comparator's total. A repeatable advantage
requires all controls, at least five strict wins out of six and positive
cumulative savings in each process.

| Library | Comparator | Wins | Median paired saving (ms) | Total saved (ms) | Saved |
|---|---|---:|---:|---:|---:|
| d3-array | Individual | 4 / 2 | +31.1 / −14.1 | +201.2 / −6.6 | +8.0% / −0.2% |
| d3-array | Fresh | 6 / 4 | +29.1 / +22.3 | +214.2 / +151.5 | +8.5% / +5.4% |
| Ramda | Individual | 6 / 6 | +1078.4 / +1015.4 | +6470.2 / +6124.6 | +40.2% / +38.0% |
| Ramda | Fresh | 6 / 6 | +334.8 / +379.3 | +2632.1 / +2238.7 | +21.5% / +18.3% |

## Reproduction

Prepare the [pinned public clones](paired-edits.md#reproduce-grading-without-a-model).
From the repository root in Bash run

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-path-reuse.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-path-reuse.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-path-reuse.test.js tests/contract-explicit-paths.test.js
```

The tests replay stored observations without external repositories.
Use only trusted fixtures. New times will vary. This study assumes a
stable base and a fixed task order. It does not evaluate concurrent use,
changing revisions during execution, filesystem replacement or runtime
deployment. A useful next test is to alternate the two entry sets and
compare one slot against two under the same memory and identity checks.
