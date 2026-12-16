# Can the first contract run populate reusable path lists?

**On Ramda the first task took 17.5–20.8% less time with Seed than
with Collect at 73,728 bytes.** Seed won 15 of 16 paired rounds.
The first two tasks used distinct entry points and won all 16 rounds
when measured together. On d3-array the first task won 13 of 16,
missing the required seven wins per process.

Across five tasks, Seed reduced calls from 455 to 413 on Ramda and
from 114 to 108 on d3-array. Neither full sequence passed the timing
criterion against Collect. Ramda saved 6.4–7.4% but won six rounds in
each process. On d3-array a 3.3% saving in one process became a 0.3%
loss in the other. Keep this optimization offline.

[Protocol](confirmed-paths-protocol.md) · [Frozen cases](bounded-confirmation-reference.json) ·
[Report](confirmed-paths-results.json) · [Forward](confirmed-paths-forward.json) ·
[Reverse](confirmed-paths-reverse.json) ·
[Measurement](../../scripts/benchmarks/measure-confirmed-paths.mjs) ·
[Replay checks](../../scripts/benchmarks/check-confirmed-paths.mjs)

## Where the calls go

A successful recursive probe that exceeds 512 entries or 65,536 bytes
can establish that the base directory is too large for this reader.
It cannot supply module contents. The [previous study](task-paths-evaluation.md)
used separate discovery to find the original imports after that decision.
This study asks whether reading the base for its own contracts can also
supply those names.

- **Individual** resolves every module with an exact query.
- **Two** walks the original import graph on each cache miss and then
  requests the discovered paths from Git on all five visits.
- **Collect** uses Two after a confirmed overflow. It first probes the
  base with a 73,728-byte buffer. A usable response serves the first
  visit and an interrupted response allows only within-task collection.
- **Seed** changes what happens on a cache miss after confirmed overflow.
  It records the paths from the exact base queries, freezes the list
  before the first edited tree and uses literal paths on four visits.
  Only a successful batch may add its original paths to the shared cache.

For an original graph of *n* modules, separate discovery costs *n* exact
queries and *n* blob reads before execution. Seed keeps *n* exact queries
in execution, avoids the duplicate blob reads and eliminates one literal
listing. The difference is *n* + 1 Git calls per miss. Both policies
resolve HEAD and the base tree on each lookup. On a hit, both query the
paths in each current Git tree. The first rejected recursive probe counts
once. The last task adds an import, requiring exact reads in the right
edit and both merges. Ramda also imports an internal helper there.

The [collector](../../scripts/benchmarks/contract-task-paths.mjs) allows
up to 96 names and 2,048 UTF-8 bytes including a NUL per name. The
[shared cache](../../scripts/benchmarks/contract-path-slot.mjs) separately
limits two serialized lists and their keys to 2,048 bytes in total.
Keys include the clone location, project, revision, base tree and ordered
entry points. The policy evicts the least recently used list first.
The limits exclude JavaScript object overhead and diagnostic records.
Only original names pass between tasks. Missing entries and unusable
literal replies fall back to exact lookups.

## Paired measurements

We used disposable clones of d3-array and Ramda with five alternating
edit pairs per sequence. Each original directory had two additional
versions padded with unrelated files. The padded listings within a
project have the same entry count and differ by one byte. The 73,728-byte
case returned a complete listing. At 73,729 bytes the probe stopped with
`ENOBUFS`. Both adaptive readers then discarded their paths at the end of
each task and probed the next base independently.

Two consecutive processes visited the six cases in opposite orders on
Linux x64 under WSL with Git 2.43.0 and Node 22.22.2. Each case had an
untimed reference and one warm-up per strategy. Across eight measured
rounds each strategy occupied each position twice and each ordered
adjacent pair occurred twice. Each sequence began with empty reader
state. We did not flush operating system caches.

The timer covers the probe, decisions, binding checks, discovery,
collection, storage, Git operations and contract execution. On a Seed
miss the [lookup timer](../../scripts/benchmarks/contract-confirmed-paths.mjs)
pauses during the contract batch and resumes for admission after grading.
Fixture preparation, Git merge construction, reference grading and report
generation are outside the timer.

Values show forward / reverse in milliseconds unless marked otherwise.
Nearest-rank p95 is the largest of eight measurements per process.
A comparison passes if Seed is strictly faster in at least seven rounds
and saves time in aggregate in **each** process for that case. Savings
subtract Seed from its comparator. Percentages use the comparator's total.
The primary comparisons are task 1 and tasks 1–5 against Collect at
73,728 bytes. The other periods overlap and are reported separately.

### Confirmed overflow by task

| Library | Tasks | Calls Collect → Seed | Collect median | p95 | Seed median | p95 | Wins / 8 | Median saving | Total saving | Saved | Pass |
|---|---|---|---|---|---|---|---|---|---|---|---|
| d3-array | 1 | 25 → 22 | 82.7 / 98.2 | 94.9 / 108.2 | 74.2 / 90.0 | 94.0 / 110.5 | 6 / 7 | +8.3 / +10.1 | +48.6 / +63.7 | +7.2% / +8.0% | No |
| d3-array | 1–2 | 49 → 43 | 162.9 / 194.0 | 206.6 / 209.6 | 145.8 / 173.8 | 171.8 / 222.1 | 6 / 7 | +19.1 / +24.0 | +131.9 / +143.4 | +9.8% / +9.1% | No |
| d3-array | 3–5 | 65 → 65 | 227.2 / 254.0 | 251.4 / 282.9 | 224.3 / 264.6 | 298.5 / 327.1 | 4 / 1 | −0.2 / −14.8 | −28.4 / −155.2 | −1.6% / −7.6% | No |
| d3-array | 5 | 25 → 25 | 84.9 / 94.3 | 90.2 / 96.7 | 80.9 / 99.1 | 100.2 / 126.2 | 5 / 1 | +2.2 / −6.4 | +18.7 / −65.9 | +2.8% / −8.8% | No |
| d3-array | 1–5 | 114 → 108 | 382.8 / 445.9 | 447.9 / 492.5 | 372.2 / 437.3 | 450.6 / 549.2 | 5 / 6 | +8.1 / +9.7 | +103.4 / −11.8 | +3.3% / −0.3% | No |
| Ramda | 1 | 105 → 86 | 539.3 / 525.9 | 630.6 / 575.9 | 422.2 / 421.7 | 491.2 / 504.0 | 8 / 7 | +121.3 / +120.5 | +898.3 / +721.0 | +20.8% / +17.5% | Yes |
| Ramda | 1–2 | 229 → 187 | 1071.5 / 1125.1 | 1248.8 / 1238.6 | 884.5 / 889.1 | 1058.5 / 981.9 | 8 / 8 | +191.9 / +242.4 | +1426.1 / +1732.9 | +16.4% / +20.0% | Yes |
| Ramda | 3–5 | 226 → 226 | 1137.4 / 1182.9 | 1340.5 / 1297.7 | 1181.3 / 1186.1 | 1340.8 / 1427.2 | 2 / 4 | −28.4 / +4.5 | −262.3 / −408.0 | −2.8% / −4.5% | No |
| Ramda | 5 | 78 → 78 | 423.8 / 380.8 | 477.9 / 419.7 | 401.6 / 406.5 | 463.3 / 503.0 | 4 / 3 | +3.7 / −27.9 | +111.1 / −293.8 | +3.3% / −9.8% | No |
| Ramda | 1–5 | 455 → 413 | 2223.8 / 2320.3 | 2546.7 / 2536.3 | 2091.1 / 2050.0 | 2388.0 / 2332.6 | 6 / 6 | +180.0 / +218.4 | +1163.7 / +1324.9 | +6.4% / +7.4% | No |

### Full sequences

| Library | Bytes | Individual median | p95 | Two median | p95 | Collect median | p95 | Seed median | p95 |
|---|---|---|---|---|---|---|---|---|---|
| d3-array | Original | 372.0 / 521.3 | 462.1 / 547.1 | 354.3 / 506.2 | 391.9 / 547.8 | 310.4 / 447.9 | 361.8 / 582.3 | 298.2 / 424.8 | 345.0 / 455.1 |
| d3-array | 73,728 | 397.6 / 466.2 | 483.8 / 505.1 | 378.2 / 447.3 | 456.2 / 499.1 | 382.8 / 445.9 | 447.9 / 492.5 | 372.2 / 437.3 | 450.6 / 549.2 |
| d3-array | 73,729 | 449.0 / 423.6 | 530.4 / 495.8 | 422.8 / 414.5 | 514.2 / 527.5 | 406.4 / 392.2 | 497.8 / 468.7 | 400.8 / 405.0 | 430.0 / 513.5 |
| Ramda | Original | 2693.7 / 4084.2 | 3266.0 / 4521.9 | 1577.9 / 2980.6 | 1936.0 / 3143.1 | 1360.4 / 2493.0 | 1650.9 / 2852.6 | 1320.1 / 2547.7 | 1658.1 / 2914.0 |
| Ramda | 73,728 | 3522.9 / 3449.0 | 3882.5 / 3803.8 | 2362.1 / 2312.7 | 2566.4 / 2606.3 | 2223.8 / 2320.3 | 2546.7 / 2536.3 | 2091.1 / 2050.0 | 2388.0 / 2332.6 |
| Ramda | 73,729 | 4508.8 / 2424.2 | 4791.1 / 2766.1 | 3172.6 / 1455.3 | 3368.5 / 1716.0 | 2994.3 / 1515.9 | 3347.1 / 1689.7 | 2949.3 / 1517.2 | 3449.4 / 1771.8 |

| Library | Bytes | Comparator | Wins / 8 | Median saving | Total saving | Saved | Pass |
|---|---|---|---|---|---|---|---|
| d3-array | Original | Collect | 5 / 8 | +14.9 / +26.9 | +80.0 / +290.1 | +3.2% / +7.9% | No |
| d3-array | Original | Individual | 8 / 8 | +73.3 / +85.5 | +626.8 / +779.2 | +20.4% / +18.7% | Yes |
| d3-array | Original | Two | 7 / 8 | +60.8 / +83.2 | +402.5 / +684.4 | +14.1% / +16.8% | Yes |
| d3-array | 73,728 | Collect | 5 / 6 | +8.1 / +9.7 | +103.4 / −11.8 | +3.3% / −0.3% | No |
| d3-array | 73,728 | Individual | 6 / 6 | +37.1 / +19.8 | +241.5 / +98.7 | +7.4% / +2.7% | No |
| d3-array | 73,728 | Two | 6 / 5 | +11.1 / +3.9 | +137.5 / +4.2 | +4.3% / +0.1% | No |
| d3-array | 73,729 | Collect | 5 / 5 | +4.8 / +9.8 | +65.2 / −157.7 | +2.0% / −4.9% | No |
| d3-array | 73,729 | Individual | 8 / 5 | +44.9 / +31.6 | +339.2 / +105.8 | +9.5% / +3.1% | No |
| d3-array | 73,729 | Two | 7 / 6 | +40.4 / +20.8 | +300.1 / +142.3 | +8.5% / +4.1% | No |
| Ramda | Original | Collect | 4 / 1 | −8.8 / −65.3 | +54.8 / −417.6 | +0.5% / −2.1% | No |
| Ramda | Original | Individual | 8 / 8 | +1387.8 / +1625.3 | +11257.9 / +12925.5 | +50.6% / +39.0% | Yes |
| Ramda | Original | Two | 8 / 8 | +224.2 / +392.6 | +1867.4 / +3027.4 | +14.5% / +13.0% | Yes |
| Ramda | 73,728 | Collect | 6 / 6 | +180.0 / +218.4 | +1163.7 / +1324.9 | +6.4% / +7.4% | No |
| Ramda | 73,728 | Individual | 8 / 8 | +1369.3 / +1343.3 | +11331.2 / +10663.1 | +40.1% / +39.3% | Yes |
| Ramda | 73,728 | Two | 7 / 7 | +213.6 / +244.2 | +1678.7 / +1746.9 | +9.0% / +9.6% | Yes |
| Ramda | 73,729 | Collect | 4 / 4 | +45.0 / +7.9 | +217.5 / +16.4 | +0.9% / +0.1% | No |
| Ramda | 73,729 | Individual | 8 / 8 | +1382.7 / +942.4 | +11583.7 / +7635.1 | +32.5% / +38.6% | Yes |
| Ramda | 73,729 | Two | 6 / 3 | +166.3 / −39.5 | +1176.3 / −345.7 | +4.7% / −2.9% | No |

### Git calls and storage

Each count was identical across the 16 repetitions per case.
The last six columns describe Seed. Base reads count exact queries
during collection. Literal calls count listings from those collections.
Exact queries include fallbacks. Hits refer to shared lists. Payload
and retained storage are separate peak byte counts.

| Library | Bytes | Individual | Two | Collect | Seed | Base reads | Literal calls | Exact | Hits | Payload | Retained |
|---|---|---|---|---|---|---|---|---|---|---|---|
| d3-array | Original | 120 | 113 | 92 | 92 | 0 | 0 | 0 | 0 | 0 | 0 |
| d3-array | 73,728 | 120 | 113 | 114 | 108 | 4 | 8 | 7 | 3 | 30 | 398 |
| d3-array | 73,729 | 120 | 113 | 105 | 105 | 10 | 20 | 13 | 0 | 30 | 0 |
| Ramda | Original | 829 | 454 | 358 | 358 | 0 | 0 | 0 | 0 | 0 | 0 |
| Ramda | 73,728 | 829 | 454 | 455 | 413 | 40 | 8 | 46 | 3 | 560 | 1419 |
| Ramda | 73,729 | 829 | 454 | 462 | 462 | 98 | 20 | 104 | 0 | 560 | 0 |

Probe time is part of the decision time. Discovery includes checking
and maintaining the shared cache. Collection is already part of
execution. The last column uses microseconds. Values are medians of
the five-task sums.

| Library | Bytes | Strategy | Probes | Interrupted | Decision | Probe | Discovery | Collection (µs) |
|---|---|---|---|---|---|---|---|---|
| d3-array | Original | Collect | 5 | 0 | 12.8 / 19.3 | 12.2 / 18.7 | 0.0 / 0.0 | 0.0 / 0.0 |
| d3-array | Original | Seed | 5 | 0 | 12.8 / 18.6 | 12.2 / 18.0 | 0.0 / 0.0 | 0.0 / 0.0 |
| d3-array | 73,728 | Collect | 1 | 0 | 3.2 / 3.7 | 2.7 / 3.3 | 50.3 / 58.6 | 0.0 / 0.0 |
| d3-array | 73,728 | Seed | 1 | 0 | 3.3 / 3.9 | 2.8 / 3.3 | 24.8 / 30.8 | 59.2 / 57.6 |
| d3-array | 73,729 | Collect | 5 | 5 | 16.2 / 16.9 | 15.9 / 16.7 | 0.0 / 0.0 | 159.4 / 134.9 |
| d3-array | 73,729 | Seed | 5 | 5 | 15.2 / 19.6 | 15.0 / 19.3 | 0.0 / 0.0 | 166.6 / 137.5 |
| Ramda | Original | Collect | 5 | 0 | 17.8 / 19.1 | 16.3 / 17.0 | 0.0 / 0.0 | 0.0 / 0.0 |
| Ramda | Original | Seed | 5 | 0 | 18.8 / 18.3 | 16.4 / 16.8 | 0.0 / 0.0 | 0.0 / 0.0 |
| Ramda | 73,728 | Collect | 1 | 0 | 3.8 / 3.9 | 3.1 / 3.2 | 321.3 / 329.6 | 0.0 / 0.0 |
| Ramda | 73,728 | Seed | 1 | 0 | 3.8 / 4.2 | 3.1 / 3.2 | 30.9 / 28.1 | 553.2 / 429.7 |
| Ramda | 73,729 | Collect | 5 | 5 | 20.8 / 17.3 | 20.2 / 17.0 | 0.0 / 0.0 | 1311.8 / 1078.9 |
| Ramda | 73,729 | Seed | 5 | 5 | 20.3 / 16.8 | 20.0 / 16.5 | 0.0 / 0.0 | 1361.7 / 1066.4 |

## Verification and limits

The pinned reference fixes the edit pairs, Git results, tree IDs,
module graphs, ordered lookup evidence and individual contract outcomes.
Each batch runs nine checks on each of the base, the two edits and both
actual merge directions. Each visit uses a fresh VM and revalidates the
source. Immutable blob copies stay within a single task and clone.
All 1,920 measured batches matched the reference, including 6,144 expected
negative results (18 per d3-array sequence and 14 per Ramda sequence).
That is 86,400 Boolean outcomes across 9,600 tree visits.

A separate [negative control](../../scripts/benchmarks/probe-confirmed-paths.mjs)
flipped one expected check on the reverse merge for each library after
preparing the pinned edits. The reader collected the correct names and
the grading failure prevented admission. The retry repeated the exact
base reads with the previously confirmed overflow. Only the next lookup
hit the cache. [Tests](../../tests/contract-confirmed-paths.test.js)
also exercise stale revisions, changes in entry order, eviction, invalid
lists, interrupted probes and altered measurements.

The observations cover two small JavaScript graphs and one local Git
environment. The rounds repeat the same edits. They do not measure
production latency, concurrent cache access or model quality. The
experiment leaves the installed Hermes plugin, conflict scores,
scheduling and grants unchanged.

## Next experiment

All of the saved calls came from tasks 1 and 2. Tasks 3–5 made the same
number of Git calls with either strategy. Their elapsed time varied
even on the original and interrupted controls, where both strategies
used the same reader. These measurements cannot isolate the cause of
that variation.

On Ramda at 73,728 bytes, Seed still issued 56, 68 and 60 blob reads
on tasks 3, 4 and 5. Those 184 reads out of 226 Git calls accounted for
44.7% / 44.3% of elapsed time. The corresponding d3-array totals were
26 of 65 calls and 27.0% / 28.4%. These exploratory shares divide
the sum of `blob.ns` by the sum of `total` across those three tasks
and all eight rounds per process in the raw sessions.

Compare bounded Git batch reads with the existing individual blob
reads within each clone and task. Charge startup, extra bytes and
fallback. Require the same ordered evidence, hash checks, fresh VMs
and outcomes, including changed imports and failed batch reads.

## Reproduction

Prepare [the public clones](paired-edits.md#reproduce-grading-without-a-model).
Use only trusted, pinned fixtures. Run from the repository root in Bash.
To replay the recorded observations without timing Git, run

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-confirmed-paths.mjs \
  docs/development/confirmed-paths-{forward,reverse}.json | \
  cmp - docs/development/confirmed-paths-results.json
node --test tests/contract-task-paths.test.js tests/contract-confirmed-paths.test.js
```

To reconstruct the references and repeat both processes, run

```bash
set -euo pipefail
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/bounded-confirmation-cases.mjs \
  "$projects" > "$out/reference.json"
cmp "$out/reference.json" docs/development/bounded-confirmation-reference.json
node --experimental-vm-modules scripts/benchmarks/probe-confirmed-paths.mjs "$projects"
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-confirmed-paths.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-confirmed-paths.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

New times and session digests will vary. The report hashes each parsed
session serialized with `JSON.stringify` without its trailing newline.
The reference digest covers the complete file including its newline.
