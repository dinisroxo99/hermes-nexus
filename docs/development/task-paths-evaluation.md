# Can the first exact reads supply paths for the rest of the task?

**Collect beat Task in 30 of 32 paired rounds at 73,729 bytes.**
Collect saved 10.2–15.5% on d3-array and 31.6–39.3% on Ramda.
Both libraries passed the primary comparison in both processes.
Across five tasks, Git calls fell from 125 to 105 on d3-array and
from 834 to 462 on Ramda. The earlier mixed-size penalty disappeared
in the separate call-count controls.

At that size Collect also consistently beat Individual. It did not
meet the threshold against Two in either library. On Ramda, Two used
eight fewer calls per sequence. On the original and 73,728-byte
directories, Task and Collect made identical numbers of calls.

All 1,920 timed batches matched the pinned references across 86,400
contract outcomes. These are repeated measurements on two libraries
with synthetic padding. Keep the strategy offline.

[Protocol](task-paths-protocol.md) · [Frozen cases](bounded-confirmation-reference.json) ·
[Report](task-paths-results.json) · [Forward](task-paths-forward.json) ·
[Reverse](task-paths-reverse.json) · [Mixed controls](task-paths-controls.json) ·
[Measurement](../../scripts/benchmarks/measure-task-paths.mjs) ·
[Replay checks](../../scripts/benchmarks/check-task-paths.mjs)

## What changes during one task

The [previous fallback](task-fallback-evaluation.md) made exact queries
for every module in every visit when the first Git listing exhausted
its 72 KiB buffer. On Ramda that meant 496 exact lookups per sequence.
This study asks whether those first lookups can supply a list of names
for the four remaining visits.

- **Individual** makes an exact query for every requested module.
- **Two** discovers up to two lists of original paths under a shared
  2,048-byte budget including their identities.
- **Task** probes the base. If the buffer fills it uses exact lookups
  for the whole task, starting fresh on the next one.
- **Collect** uses those same exact base lookups after `ENOBUFS`.
  It keeps distinct names until the next visit. Each later visit
  queries Git with those literal paths in the requested tree.

The [collector](../../scripts/benchmarks/contract-task-paths.mjs)
rejects the entire list if it would exceed 96 names or 2,048 bytes
of UTF-8 path data, counting a NUL per name. The bound covers the
path payload. JavaScript object overhead and the diagnostic report
are outside that bound. The reader sorts and freezes the list before
the first edited tree. Neither later edits nor new imports extend it.
Invalid replies, failed queries and absent modules fall back to exact
lookups. Only the current task can use this list.

Both adaptive readers keep the same behavior on original directories
and at exactly 73,728 bytes. A usable original listing serves the base
visit. A complete validated overflow can select Two for the sequence.
An interrupted probe cannot select Two. Neither reader serves entries
from a recursive listing beyond 512 records or 65,536 bytes.

## Timing

We replayed five alternating edit pairs on each original library and
on two copies padded with unrelated files. The two padded directories
within a project have the same entry count and differ by one byte.
Each visit runs nine contracts in a fresh VM on the base, either edit
or either actual Git merge result. The checker verifies tree identities,
graphs, outcomes and ordered module lookups against the pinned cases.
No source bytes, VM state or verdicts cross task boundaries.

Two consecutive processes ran the six cases in opposite order on
Ubuntu WSL x64 with Node 22.22.2 and Git 2.43.0. After an untimed
reference and one warm-up per strategy, eight paired rounds placed
each strategy in each position twice. Each ordered pair of adjacent
strategies occurred twice. Times cover five tasks, including probes,
failed attempts, decisions, collection, sorting, validation, discovery,
reads and execution. Fixture construction, merge construction, reference
grading and reporting were outside the timer.

Values show forward / reverse in milliseconds. Nearest-rank p95 is
the largest of eight observations in a process.

| Library | Bytes | Individual median | p95 | Two median | p95 | Task median | p95 | Collect median | p95 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 372.9 / 502.8 | 428.8 / 566.5 | 352.8 / 487.7 | 399.9 / 570.2 | 320.4 / 426.7 | 355.2 / 549.9 | 314.9 / 443.4 | 381.0 / 483.5 |
| d3-array | 73,728 | 397.5 / 484.4 | 437.3 / 544.1 | 392.5 / 458.9 | 489.7 / 521.1 | 393.0 / 457.6 | 475.3 / 482.8 | 386.0 / 479.1 | 427.4 / 535.4 |
| d3-array | 73,729 | 440.0 / 458.2 | 452.4 / 632.2 | 432.6 / 422.1 | 520.5 / 534.0 | 444.4 / 459.7 | 535.2 / 543.0 | 412.8 / 393.8 | 465.3 / 447.5 |
| Ramda | Original | 2799.0 / 4133.5 | 2964.3 / 4401.2 | 1657.4 / 2965.5 | 1787.8 / 3252.1 | 1313.2 / 2600.9 | 1610.3 / 2751.9 | 1288.4 / 2491.5 | 1693.8 / 3170.5 |
| Ramda | 73,728 | 3587.9 / 3203.1 | 4010.2 / 3513.9 | 2345.9 / 2243.7 | 2651.6 / 2475.0 | 2361.9 / 2149.5 | 2947.4 / 2421.3 | 2258.8 / 2172.7 | 2690.7 / 2408.9 |
| Ramda | 73,729 | 4702.2 / 2468.3 | 5142.0 / 2774.1 | 3336.6 / 1570.5 | 3626.8 / 1709.7 | 4685.3 / 2502.9 | 5276.5 / 2756.5 | 3142.5 / 1465.8 | 3495.7 / 1758.7 |

## Paired savings

The primary comparison is Collect versus Task at 73,729 bytes.
Differences are comparator time minus Collect time in the same round.
Percentages divide cumulative savings by cumulative comparator time.
A case passes against one comparator only if all controls hold and
each process has at least seven strict wins in eight rounds with
positive total savings. The processes had different absolute times,
so the table keeps both results. A small positive saving rounds to
+0.0% on Ramda at 73,728 bytes.

| Library | Bytes | Comparator | Collect wins | Median saving (ms) | Total saving (ms) | Total saving (%) | Pass |
|---|---|---|---:|---:|---:|---:|---|
| d3-array | Original | Task | 4 / 4 | +1.2 / −9.7 | −42.8 / −22.4 | −1.7% / −0.6% | No |
| d3-array | Original | Individual | 8 / 8 | +60.7 / +65.3 | +440.9 / +562.7 | +14.5% / +13.7% | Yes |
| d3-array | Original | Two | 6 / 6 | +31.9 / +72.2 | +272.2 / +490.9 | +9.5% / +12.2% | No |
| d3-array | 73,728 | Task | 5 / 4 | +3.5 / −1.4 | +74.6 / −120.0 | +2.3% / −3.3% | No |
| d3-array | 73,728 | Individual | 6 / 4 | +14.5 / +4.0 | +90.4 / +47.8 | +2.8% / +1.2% | No |
| d3-array | 73,728 | Two | 4 / 4 | −1.8 / +0.7 | +103.1 / −86.4 | +3.2% / −2.3% | No |
| d3-array | 73,729 | Task | 7 / 7 | +28.0 / +70.5 | +376.5 / +581.3 | +10.2% / +15.5% | Yes |
| d3-array | 73,729 | Individual | 7 / 7 | +32.1 / +70.7 | +190.4 / +677.0 | +5.4% / +17.6% | Yes |
| d3-array | 73,729 | Two | 7 / 6 | +31.4 / +39.4 | +287.3 / +311.5 | +8.0% / +8.9% | No |
| Ramda | Original | Task | 3 / 4 | −7.2 / −5.0 | −74.0 / −367.3 | −0.7% / −1.8% | No |
| Ramda | Original | Individual | 8 / 8 | +1277.8 / +1469.6 | +10609.1 / +11637.9 | +49.1% / +35.9% | Yes |
| Ramda | Original | Two | 8 / 8 | +276.4 / +327.4 | +2077.0 / +2471.4 | +15.9% / +10.6% | Yes |
| Ramda | 73,728 | Task | 5 / 4 | +67.5 / −16.9 | +395.8 / +2.4 | +2.1% / +0.0% | No |
| Ramda | 73,728 | Individual | 8 / 8 | +1214.2 / +1088.1 | +9799.8 / +8611.2 | +34.2% / +33.2% | Yes |
| Ramda | 73,728 | Two | 3 / 4 | −37.6 / −8.5 | −178.2 / +42.9 | −1.0% / +0.2% | No |
| Ramda | 73,729 | Task | 8 / 8 | +1493.9 / +999.9 | +11927.1 / +7844.7 | +31.6% / +39.3% | Yes |
| Ramda | 73,729 | Individual | 8 / 8 | +1447.4 / +956.9 | +11509.7 / +8064.0 | +30.8% / +40.0% | Yes |
| Ramda | 73,729 | Two | 7 / 3 | +132.1 / −19.5 | +888.9 / +31.6 | +3.3% / +0.3% | No |

## Work per sequence

The first four counts cover every Git call, including discovery and
revision checks. The next two columns isolate exact module queries
during contract execution. The final columns count literal queries
using newly collected paths and the largest such list in one task.
Counts were constant across all rounds and both processes.

| Library | Bytes | Individual | Two | Task | Collect | Task exact | Collect exact | Collected list queries | Peak bytes |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 120 | 113 | 92 | 92 | 0 | 0 | 0 | 0 |
| d3-array | 73,728 | 120 | 113 | 114 | 114 | 3 | 3 | 0 | 0 |
| d3-array | 73,729 | 120 | 113 | 125 | 105 | 53 | 13 | 20 | 30 |
| Ramda | Original | 829 | 454 | 358 | 358 | 0 | 0 | 0 | 0 |
| Ramda | 73,728 | 829 | 454 | 455 | 455 | 6 | 6 | 0 | 0 |
| Ramda | 73,729 | 829 | 454 | 834 | 462 | 496 | 104 | 20 | 560 |

At 73,729 bytes, all five base probes exhausted their buffers.
The exact base visits collected two names per task on d3-array and
18 or 22 on Ramda. Each of the four later visits paid for one literal
query. The fifth task added an import on the right. The right edit
and both merges each needed one extra exact query on d3-array and two
on Ramda, including an internal dependency. The resulting exact totals
were 10 + 3 on d3-array and 98 + 6 on Ramda.

At 73,728 bytes the reader used the existing two-list strategy.
The 25 literal queries in that mode belong to Two's path discovery
and reuse mechanism. The new collector remained inactive.

## Probe and collection costs

All times below are medians per sequence. Probe I/O is included
in the decision time. Discovery covers preparation and validation of
Two's lists. Collection measures recording, deduplication, payload
checks, sorting and freezing of names in **microseconds**. Its cost
is already included in the total. Literal Git I/O and validation of
returned entries also run inside the task timer.

| Library | Bytes | Strategy | Base probes | Interrupted | Decision (ms) | Probe I/O (ms) | Discovery (ms) | Collection (µs) |
|---|---|---|---:|---:|---:|---:|---:|---:|
| d3-array | Original | Task | 5 | 0 | 13.6 / 18.3 | 13.0 / 17.8 | 0.0 / 0.0 | — |
| d3-array | Original | Collect | 5 | 0 | 13.7 / 18.9 | 12.9 / 18.3 | 0.0 / 0.0 | 0.0 / 0.0 |
| d3-array | 73,728 | Task | 1 | 0 | 3.3 / 3.8 | 2.9 / 3.3 | 47.4 / 57.6 | — |
| d3-array | 73,728 | Collect | 1 | 0 | 3.3 / 3.9 | 2.8 / 3.4 | 49.1 / 61.5 | 0.0 / 0.0 |
| d3-array | 73,729 | Task | 5 | 5 | 14.8 / 17.6 | 14.5 / 17.3 | 0.0 / 0.0 | — |
| d3-array | 73,729 | Collect | 5 | 5 | 16.5 / 17.9 | 16.2 / 17.6 | 0.0 / 0.0 | 159.2 / 144.3 |
| Ramda | Original | Task | 5 | 0 | 17.8 / 20.0 | 16.2 / 17.4 | 0.0 / 0.0 | — |
| Ramda | Original | Collect | 5 | 0 | 17.8 / 18.5 | 16.1 / 16.9 | 0.0 / 0.0 | 0.0 / 0.0 |
| Ramda | 73,728 | Task | 1 | 0 | 4.1 / 3.4 | 3.5 / 2.8 | 349.2 / 312.3 | — |
| Ramda | 73,728 | Collect | 1 | 0 | 4.5 / 3.7 | 3.1 / 3.2 | 339.3 / 310.0 | 0.0 / 0.0 |
| Ramda | 73,729 | Task | 5 | 5 | 21.2 / 15.2 | 20.9 / 15.0 | 0.0 / 0.0 | — |
| Ramda | 73,729 | Collect | 5 | 5 | 21.5 / 16.7 | 21.1 / 16.5 | 0.0 / 0.0 | 1589.5 / 1049.8 |

## Mixed sizes

The [separate probe](../../scripts/benchmarks/probe-task-paths.mjs)
combines a base tree from one case with four post-edit trees from
the other size of the same library. These constructed sequences are
outside the timings. Each edit and merge result belongs to its own
original case. We verify its nine outcomes and the ordered module
lookup digest. The earlier counts for Individual, Wide and Task had
to match the [previous controls](task-fallback-controls.json).

| Library | Base → other trees | Task exact | Collect exact | Task listings | Collect listings | Calls saved vs Task |
|---|---|---:|---:|---:|---:|---:|
| d3-array | 73,729 → original | 10 | 2 | 1 | 5 | 4 |
| Ramda | 73,729 → original | 90 | 18 | 1 | 5 | 68 |
| d3-array | Original → 73,729 | 8 | 8 | 5 | 5 | 0 |
| Ramda | Original → 73,729 | 72 | 72 | 5 | 5 | 0 |

When a large base preceded four smaller trees, Collect replaced four
groups of exact reads with four literal queries. Its Git call count
matched Wide, which could list the smaller directories. In the reverse
direction the successful base probe never started collection. Blob
reads stayed equal across strategies. These controls say nothing
about how often either transition occurs in real work.

## Verification and limitations

A separate Python calculation verified reference and session digests,
balanced positions and transitions, evidence, candidate names and
payloads, charged time, calls, distributions and paired comparisons.
Both sessions completed without a failed batch. Four previous reports
replayed byte for byte. [Tests](../../tests/contract-task-paths.test.js)
cover both limits, rejecting partial lists, new imports, invalid and
missing entries, unavailable queries, failed exact reads, repeated
merge tree IDs in distinct clones, isolation and altered accounting.

The abrupt change at the buffer boundary leaves an open question.
At exactly 73,728 bytes we still pay for separate path discovery.
The next experiment should compare collecting during the first exact
visit after a complete overflow with the current Two strategy. Include
short sequences, alternating tasks and real changes to import graphs.
Keep the distinction between confirmed overflow and interruption.
The installed Hermes runtime, scheduling and conflict policy are
unchanged.

## Reproduction

Prepare [the public clones](paired-edits.md#reproduce-grading-without-a-model).
Use only trusted, pinned fixtures. Run from the repository root in Bash.
To replay the recorded observations without timing Git, run

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-task-paths.mjs \
  docs/development/task-paths-{forward,reverse}.json | \
  cmp - docs/development/task-paths-results.json
node --test tests/contract-task-fallback.test.js tests/contract-task-paths.test.js
```

To reconstruct the references and repeat both processes, run

```bash
set -euo pipefail
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/bounded-confirmation-cases.mjs \
  "$projects" > "$out/reference.json"
cmp "$out/reference.json" docs/development/bounded-confirmation-reference.json
node --experimental-vm-modules scripts/benchmarks/probe-task-paths.mjs \
  "$projects" > "$out/controls.json"
cmp "$out/controls.json" docs/development/task-paths-controls.json
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-task-paths.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-task-paths.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

New times and session digests will vary. The report hashes each parsed
session serialized with `JSON.stringify` without its trailing newline.
The reference digest covers the complete file including its newline.
