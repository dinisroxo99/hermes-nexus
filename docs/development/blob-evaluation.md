# How much does reading Git objects cost?

Reusing verified blob bytes within a batch saved elapsed time in **60 of
64 paired comparisons**. With the full contracts, eight batches took
5.5% and 6.8% less time on d3-array, and 24.2% and 18.8% less on Ramda.
Both policies met the [predefined rule](blob-protocol.md) for reuse on
both libraries. Selecting fewer checks added no consistent benefit over
running the full suite with reuse. Keep the experiment offline.

## Paired savings from reuse

Each cell gives process 1 / process 2. Times are milliseconds. Each
process ran eight rounds on each library. A win is a strictly shorter
batch with the same checks. The median uses paired differences. Percent
saved divides the total saving by the total time without reuse.

| Library | Checks | Wins out of 8 | Median saving | Saved over 8 batches | Percent saved |
| --- | --- | ---: | ---: | ---: | ---: |
| d3-array | Full | 7 / 7 | 15.7 / 26.5 | 127.3 / 201.4 | 5.5% / 6.8% |
| d3-array | Selected | 7 / 7 | 34.0 / 55.6 | 271.0 / 418.3 | 10.4% / 12.7% |
| Ramda | Full | 8 / 8 | 624.8 / 460.4 | 4934.5 / 3654.4 | 24.2% / 18.8% |
| Ramda | Selected | 8 / 8 | 503.1 / 536.2 | 4136.0 / 4205.6 | 20.3% / 21.4% |

## Where time went

Each [batch](../../scripts/benchmarks/measure-contract-blobs.mjs) covers
four pairs, with five independent tree executions per pair. Full runs
nine checks per pair. Selected runs only checks reaching either changed
line in verified original coverage. Timing includes planning, reader
construction, cache fill, source validation, VM creation and execution.
Each batch starts empty. Profiling is charged separately below.

The read share is total synchronous Git read time divided by total
batch time over all eight rounds. It includes process startup and data
transfer. The nearest-rank p95 is the slowest of eight measurements.
Full reuse on d3-array improved the median but had a worse p95 in both
processes.

| Library | Strategy | Median batch | p95 batch | Median Git reads | Read share |
| --- | --- | ---: | ---: | ---: | ---: |
| d3-array | Full | 287.4 / 365.8 | 320.1 / 407.1 | 203.6 / 269.1 | 70.6% / 73.8% |
| d3-array | Full + reuse | 273.4 / 341.3 | 326.0 / 435.8 | 183.2 / 242.9 | 67.6% / 70.9% |
| d3-array | Selected | 327.7 / 412.5 | 353.5 / 453.3 | 246.8 / 320.1 | 75.7% / 77.4% |
| d3-array | Selected + reuse | 288.6 / 354.5 | 323.8 / 401.2 | 203.9 / 263.8 | 70.8% / 74.2% |
| Ramda | Full | 2503.3 / 2411.1 | 2865.6 / 2684.0 | 2195.8 / 2107.4 | 86.7% / 86.4% |
| Ramda | Full + reuse | 1942.7 / 2002.9 | 2130.4 / 2073.2 | 1603.4 / 1662.3 | 83.9% / 83.5% |
| Ramda | Selected | 2548.0 / 2423.8 | 2887.5 / 2735.2 | 2252.4 / 2137.9 | 87.0% / 86.9% |
| Ramda | Selected + reuse | 1951.5 / 1935.4 | 2328.2 / 2064.1 | 1669.3 / 1596.0 | 84.1% / 83.8% |

Median times by Git command follow. Read time includes the first three
columns. The last column measures writing the index tree for verification.
Medians of components need not add up to the median total.

| Library | Strategy | cat-file blob | ls-tree | rev-parse | write-tree |
| --- | --- | ---: | ---: | ---: | ---: |
| d3-array | Full | 86.3 / 114.9 | 89.9 / 120.5 | 27.4 / 36.9 | 18.4 / 25.3 |
| d3-array | Full + reuse | 60.8 / 78.0 | 93.6 / 124.4 | 28.6 / 38.3 | 18.9 / 25.8 |
| d3-array | Selected | 124.0 / 157.6 | 92.2 / 122.1 | 27.2 / 36.9 | 18.0 / 23.7 |
| d3-array | Selected + reuse | 79.3 / 103.2 | 96.8 / 125.1 | 27.8 / 35.2 | 20.3 / 25.9 |
| Ramda | Full | 1052.0 / 1001.2 | 1108.8 / 1072.7 | 34.1 / 34.5 | 23.5 / 23.4 |
| Ramda | Full + reuse | 514.7 / 518.7 | 1062.6 / 1101.1 | 33.5 / 32.7 | 22.2 / 21.9 |
| Ramda | Selected | 1087.8 / 1032.6 | 1124.9 / 1068.3 | 33.4 / 32.8 | 23.1 / 20.3 |
| Ramda | Selected + reuse | 535.6 / 517.6 | 1094.2 / 1059.0 | 33.7 / 31.6 | 22.8 / 21.7 |

## Physical reads and isolation

Counts were stable across rounds and processes. Each request below runs
on five trees. Selection needs 16 extra logical blob reads for the original
and edited contents of both files in four pairs. Each hit replaces one
physical blob read. Every batch still performs 12 revision lookups and
eight index writes. Retained bytes describe source payload only.

| Library | Strategy | Requests | Blob reads | Hits | Tree lookups | Retained bytes |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| d3-array | Full | 36 | 40 | 0 | 40 | 0 |
| d3-array | Full + reuse | 36 | 28 | 12 | 40 | 22068 |
| d3-array | Selected | 24 | 56 | 0 | 40 | 0 |
| d3-array | Selected + reuse | 24 | 36 | 20 | 40 | 28360 |
| Ramda | Full | 36 | 400 | 0 | 400 | 0 |
| Ramda | Full + reuse | 36 | 202 | 198 | 400 | 152738 |
| Ramda | Selected | 28 | 416 | 0 | 400 | 0 |
| Ramda | Selected + reuse | 28 | 210 | 206 | 400 | 159444 |

The [reader](../../scripts/benchmarks/contract-blob-reader.mjs) scopes
private byte copies to the exact clone directory and full Git blob ID.
The fixture owns each directory for the entire batch. The base repository,
left clone and right clone never share entries. Admission checks UTF-8,
NUL exclusion and Git object identity. Consumers revalidate bytes on
every use. The reader stops retaining new objects at 512 entries or
4 MiB. No measured batch reached either limit.

Module loading always resolves the exact tree, path and regular-file mode.
Every tree gets a fresh VM and module graph. Expressions within one suite
share that tree's VM as in the [original harness](timing-evaluation.md).
Plans and verdicts are recomputed. The reference is used only for
comparison. Tests exercise mutable buffers, missing or invalid objects,
clone boundaries, both limits, changed file modes and stateful modules.
Reusing bytes assumes fixed disposable clones and trusted fixtures. A
hit cannot attest to continued object availability in a mutable checkout.

## Contract outcomes and selection cost

The [eight new pairs](../../scripts/benchmarks/blob-cases.json) merged
cleanly in both directions. All strategies preserved each observed
failure on the original, isolated edits and both merged trees. Both
processes agreed on the Git evidence, coverage, choices and results.

| Library | Provider and caller | Pair A | Pair B |
| --- | --- | --- | --- |
| d3-array | superset and subset | Compatible | Left edit lost NaN equality |
| d3-array | ticks and nice | Compatible | Right edit rounded lower bounds inward |
| Ramda | mean and median | Compatible | Combined changes returned a string for odd lengths |
| Ramda | prop and pluck | Compatible | Right edit broke negative indices |

For the interaction, the provider returned a singleton directly and the
caller converted its middle values to strings. Each edit passed alone.
Together they bypassed numeric conversion for an odd-length median.

The following savings compare Selected with Full **under the same read
policy**. Each difference includes a single fresh coverage profile and
trusted index build. Negative values mean selection took longer. Only
one of the eight totals was positive.

| Library | Setup | Savings after 8, fresh | Savings after 8, reuse |
| --- | ---: | ---: | ---: |
| d3-array | 106.3 / 519.1 | −389.3 / −860.9 | −245.6 / −644.0 |
| Ramda | 413.3 / 282.2 | −400.7 / −434.2 | −1199.2 / +116.9 |

## Reproduce

Use the [local public copies](paired-edits.md#reproduce-grading-without-a-model).
The two processes ran serially on Ubuntu under WSL x86-64 with Node
22.22.2 and Git 2.43.0. The second reversed library order. Each process
used an untimed full reference, a warm-up per strategy and a balanced
order over eight rounds. Provisioning, task observations, actual merges,
correctness comparisons and formatting were outside the batch timers.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-contract-blobs.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-contract-blobs.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-blobs.test.js tests/contract-timing.test.js
```

The [recorded report](blob-results.json) contains all 128 batches in
nanoseconds. An independent Python tally reproduced the selections, read
counts, duration statistics and paired savings. The preceding timing
report replayed byte for byte. After the runs, independent review prompted
a change outside the timers. A failed control now writes the completed
projects, partial rounds and available failure evidence to the session
file and exits with an error. The verifier rejects that session. Replaying
the original captures reproduced the same report.

New durations will vary. These are repeated
controlled edits on one host. The next measurement should isolate tree
lookups, which still cost over a second per Ramda batch at the median.
