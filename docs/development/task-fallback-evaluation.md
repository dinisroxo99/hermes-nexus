# Should a task stop trying directory listings after a full buffer?

**Stopping saved 20 Git calls per five tasks when every tree was
73,729 bytes.** Rejected listings fell from 25 to five. Task beat
Wide in 15 of 16 paired rounds on d3-array, saving 9.0–9.8%. On Ramda
it won 10 of 16, below the required threshold in both processes.

The remaining cost matters. At that size Task still took 6.1–9.4%
longer than Individual on d3-array. On Ramda it lost all 16 rounds to
Two, taking 44.2–58.1% longer. In a separate mixed-size control,
skipping four usable listings increased Ramda's exact lookups from
18 to 90. Keep the strategy offline.

All 1,920 timed batches matched the pinned references across 86,400
contract checks. These are repeated measurements on two libraries.
The [mixed controls](#when-the-next-tree-fits) count operations
separately and do not enter the timing comparison.

[Protocol](task-fallback-protocol.md) · [Frozen cases](bounded-confirmation-reference.json) ·
[Report](task-fallback-results.json) · [Forward](task-fallback-forward.json) ·
[Reverse](task-fallback-reverse.json) · [Mixed controls](task-fallback-controls.json) ·
[Measurement](../../scripts/benchmarks/measure-task-fallback.mjs) ·
[Replay checks](../../scripts/benchmarks/check-task-fallback.mjs)

## What changes during one task

The [72 KiB study](bounded-confirmation-evaluation.md) found that one
byte beyond the transport budget caused all five visits to reject a
directory listing. We kept the same four visits after the base. Both
edits and both actual merge results still execute all nine contracts
in separate VMs. The change concerns only optional Git listings.

- **Individual** makes an exact query for each requested module.
- **Two** discovers up to two lists of original paths under a shared
  2,048-byte budget including their identities.
- **Wide** probes the base with a 73,728-byte limit and attempts a
  listing on the other visits even if the probe exhausted the buffer.
- **Task** uses the same probe. When that call reports `ENOBUFS`,
  the reader uses exact queries for all five visits and counts each
  skipped listing once, regardless of the number of modules requested.

The [reader](../../scripts/benchmarks/contract-tree-reader.mjs)
belongs to one task. The next task probes again, even on the same
base. An ordinary Git error, malformed data or a buffer failure on
a later visit cannot suppress the rest of the task. Neither adaptive
strategy admits data beyond 512 entries or 65,536 bytes. Only a
complete validated overflow can switch the sequence to Two.

## Timing

We replayed the same five alternating edit pairs on each original
commit and two copies with unrelated padding. The two padded
directories in each project have identical entry counts and differ
in length by one byte. Exact references fix the contract results,
ordered module evidence, graphs, edits and tree IDs. The oracle strips
the known padding subtree in memory and checks the original tree hash.
No module bytes, VM state or verdicts cross task boundaries.

Two consecutive processes ran the six cases in opposite order on
Ubuntu WSL x64 with Node 22.22.2 and Git 2.43.0. After an untimed
reference and one warm-up per strategy, eight paired rounds placed
each strategy in each position twice. Each ordered pair of adjacent
strategies occurred twice. Times cover five tasks, including probes,
failed attempts, decisions, validation, discovery, reads and execution.
Fixture setup, merge construction, reference grading and reporting
were outside the timer.

Values show forward / reverse in milliseconds. Nearest-rank p95 is
the largest of eight observations in a process.

| Library | Bytes | Individual median | p95 | Two median | p95 | Wide median | p95 | Task median | p95 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 363.1 / 521.6 | 396.7 / 575.3 | 349.6 / 508.3 | 372.1 / 525.6 | 294.8 / 437.8 | 335.8 / 509.0 | 298.3 / 411.2 | 356.3 / 460.9 |
| d3-array | 73,728 | 386.6 / 475.7 | 567.4 / 551.6 | 373.3 / 445.3 | 438.1 / 555.2 | 371.4 / 453.4 | 403.7 / 517.0 | 386.4 / 438.3 | 430.1 / 492.5 |
| d3-array | 73,729 | 415.1 / 431.3 | 436.5 / 473.8 | 402.9 / 417.7 | 458.8 / 463.0 | 469.9 / 518.9 | 555.5 / 612.9 | 436.7 / 451.7 | 480.4 / 677.6 |
| Ramda | Original | 2510.7 / 4116.7 | 2851.4 / 4397.6 | 1595.0 / 2967.8 | 1876.2 / 3298.5 | 1322.2 / 2560.9 | 1585.1 / 2813.2 | 1235.6 / 2532.1 | 1484.8 / 2755.0 |
| Ramda | 73,728 | 3399.8 / 3191.4 | 3657.5 / 3600.1 | 2220.8 / 2211.9 | 2528.9 / 2371.1 | 2249.4 / 2205.3 | 2790.6 / 2524.5 | 2200.9 / 2112.4 | 2565.4 / 2495.6 |
| Ramda | 73,729 | 4398.8 / 2426.0 | 4858.2 / 2682.8 | 3161.2 / 1554.0 | 3521.0 / 1707.0 | 4474.8 / 2589.1 | 5205.2 / 2958.8 | 4396.8 / 2388.8 | 5089.3 / 2700.0 |

## Paired savings

The primary comparison is Task versus Wide at 73,729 bytes.
Differences are comparator time minus Task time within the same round.
Percentages divide cumulative savings by cumulative comparator time.
A case passes against one comparator only if all controls hold and
each process has at least seven strict wins in eight rounds with
positive total savings. The processes had different absolute times,
so the table keeps both results.

| Library | Bytes | Comparator | Task wins | Median saving (ms) | Total saving (ms) | Total saving (%) | Pass |
|---|---|---|---:|---:|---:|---:|---|
| d3-array | Original | Wide | 5 / 5 | +6.3 / +22.5 | −1.4 / +179.6 | −0.1% / +5.1% | No |
| d3-array | Original | Individual | 7 / 8 | +63.3 / +101.2 | +508.5 / +886.3 | +17.4% / +20.9% | Yes |
| d3-array | Original | Two | 7 / 8 | +52.3 / +70.0 | +389.3 / +655.1 | +13.9% / +16.3% | Yes |
| d3-array | 73,728 | Wide | 2 / 6 | −15.0 / +3.7 | −119.4 / +58.4 | −4.0% / +1.6% | No |
| d3-array | 73,728 | Individual | 5 / 7 | +8.6 / +15.1 | +171.9 / +234.0 | +5.3% / +6.1% | No |
| d3-array | 73,728 | Two | 3 / 3 | −4.0 / −6.1 | −53.9 / +119.1 | −1.8% / +3.2% | No |
| d3-array | 73,729 | Wide | 8 / 7 | +28.0 / +59.4 | +346.5 / +418.5 | +9.0% / +9.8% | Yes |
| d3-array | 73,729 | Individual | 2 / 2 | −31.9 / −28.5 | −203.3 / −328.4 | −6.1% / −9.4% | No |
| d3-array | 73,729 | Two | 2 / 1 | −26.0 / −29.1 | −212.0 / −428.0 | −6.4% / −12.6% | No |
| Ramda | Original | Wide | 6 / 4 | +61.6 / +4.2 | +476.2 / +58.4 | +4.5% / +0.3% | No |
| Ramda | Original | Individual | 8 / 8 | +1277.9 / +1610.7 | +10501.3 / +12793.7 | +50.8% / +38.7% | Yes |
| Ramda | Original | Two | 8 / 8 | +344.8 / +371.1 | +2741.1 / +3121.6 | +21.2% / +13.3% | Yes |
| Ramda | 73,728 | Wide | 4 / 5 | +20.9 / +15.4 | +266.1 / −44.2 | +1.5% / −0.3% | No |
| Ramda | 73,728 | Individual | 8 / 8 | +1118.2 / +1053.1 | +9097.1 / +8381.5 | +33.6% / +32.5% | Yes |
| Ramda | 73,728 | Two | 5 / 4 | +16.7 / −10.3 | +152.1 / −90.4 | +0.8% / −0.5% | No |
| Ramda | 73,729 | Wide | 4 / 6 | −4.9 / +144.6 | +95.8 / +1031.3 | +0.3% / +5.0% | No |
| Ramda | 73,729 | Individual | 1 / 5 | −138.4 / +39.5 | −880.7 / +45.5 | −2.5% / +0.2% | No |
| Ramda | 73,729 | Two | 0 / 0 | −1390.4 / −921.3 | −11113.6 / −7195.5 | −44.2% / −58.1% | No |

## Work per sequence

The first four counts cover every Git call, including discovery and
revision checks. The remaining columns count rejected listings,
optional listings skipped by Task and exact module queries made by Task
during contract execution. Counts were constant across all rounds
and both processes.

| Library | Bytes | Individual | Two | Wide | Task | Wide rejected | Task rejected | Task skipped | Task exact |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 120 | 113 | 92 | 92 | 0 | 0 | 0 | 0 |
| d3-array | 73,728 | 120 | 113 | 114 | 114 | 1 | 1 | 0 | 3 |
| d3-array | 73,729 | 120 | 113 | 145 | 125 | 25 | 5 | 20 | 53 |
| Ramda | Original | 829 | 454 | 358 | 358 | 0 | 0 | 0 | 0 |
| Ramda | 73,728 | 829 | 454 | 455 | 455 | 1 | 1 | 0 | 6 |
| Ramda | 73,729 | 829 | 454 | 854 | 834 | 25 | 5 | 20 | 496 |

On original directories both readers used the first listing directly.
At 73,728 bytes both received a complete response, validated the
overflow and switched to path lists. Exact queries handled new imports
on the fifth task. At 73,729 bytes each Task reader recorded one
interrupted probe and four skipped visits. It made exactly as many
individual module queries as Individual, plus five base probes per
sequence. No interrupted probe established a lasting decision.

The next table counts base probes only. Complete bytes exclude partial
responses. Probe I/O is included in decision time. Discovery covers
path preparation and validation. The last three columns report median
milliseconds per five tasks.

| Library | Bytes | Strategy | Base probes | Interrupted | Complete bytes | Decision | Of which probe I/O | Discovery |
|---|---|---|---:|---:|---:|---:|---:|---:|
| d3-array | Original | Wide | 5 | 0 | 20720 | 12.2 / 19.0 | 11.6 / 18.4 | 0.0 / 0.0 |
| d3-array | Original | Task | 5 | 0 | 20720 | 12.6 / 17.7 | 12.1 / 17.1 | 0.0 / 0.0 |
| d3-array | 73,728 | Wide | 1 | 0 | 73728 | 3.4 / 3.9 | 3.0 / 3.5 | 44.5 / 56.6 |
| d3-array | 73,728 | Task | 1 | 0 | 73728 | 2.9 / 4.4 | 2.4 / 4.0 | 46.7 / 56.8 |
| d3-array | 73,729 | Wide | 5 | 5 | 0 | 14.3 / 19.3 | 14.1 / 19.0 | 0.0 / 0.0 |
| d3-array | 73,729 | Task | 5 | 5 | 0 | 14.0 / 16.4 | 13.8 / 16.1 | 0.0 / 0.0 |
| Ramda | Original | Wide | 5 | 0 | 131840 | 17.0 / 19.6 | 15.4 / 18.2 | 0.0 / 0.0 |
| Ramda | Original | Task | 5 | 0 | 131840 | 17.0 / 18.8 | 15.3 / 17.4 | 0.0 / 0.0 |
| Ramda | 73,728 | Wide | 1 | 0 | 73728 | 3.8 / 4.0 | 3.1 / 3.4 | 339.4 / 303.0 |
| Ramda | 73,728 | Task | 1 | 0 | 73728 | 3.8 / 4.0 | 3.3 / 3.4 | 332.9 / 321.1 |
| Ramda | 73,729 | Wide | 5 | 5 | 0 | 18.8 / 15.4 | 18.5 / 15.1 | 0.0 / 0.0 |
| Ramda | 73,729 | Task | 5 | 5 | 0 | 18.5 / 15.8 | 18.2 / 15.5 | 0.0 / 0.0 |

## When the next tree fits

The [separate probe](../../scripts/benchmarks/probe-task-fallback.mjs)
combines the base from one frozen case with four post-edit trees from
the other size of the same library. These are constructed visit
sequences. The two edits and both merge results belong to the second
case, with its own original parent. We select the third task in each
sequence and check each tree against its own nine frozen outcomes.
The module lookup digest matches Individual in every sequence.

| Library | Base → other four trees | Wide listings | Task listings | Wide exact | Task exact | Change in total Git calls |
|---|---|---:|---:|---:|---:|---:|
| d3-array | 73,729 → original | 5 | 1 | 2 | 10 | +4 |
| Ramda | 73,729 → original | 5 | 1 | 18 | 90 | +68 |
| d3-array | Original → 73,729 | 5 | 5 | 8 | 8 | 0 |
| Ramda | Original → 73,729 | 5 | 5 | 72 | 72 | 0 |

For a large base followed by four smaller trees, Task saves four
listings but adds eight individual lookups on d3-array and 72 on
Ramda. Blob reads stayed equal. In the opposite direction the base
probe succeeds and both strategies still attempt each later listing.
These counts illustrate the risk of predicting later tree sizes from
one base. They give no estimate of the frequency of these transitions
in production.

## Verification and next experiment

A separate Python calculation verified reference and session digests,
balanced positions and transitions, evidence, calls, skipped visits,
transport state, charged time, distributions and paired comparisons.
Both sessions completed without a failed batch. The three prior reports
replayed byte for byte. [Tests](../../tests/contract-task-fallback.test.js)
cover repeated interruptions, exact read errors, recovery on the same
base, revision changes, malformed replies, transient failures, a later
tree exceeding the buffer, and altered accounting.

Next, measure collecting a bounded list of module names during the
exact base reads already paid for. Resolve those names separately in
each later tree. Charge collection, validation, literal Git calls
and exact fallback for new imports. Drop every hint at task end and
check both uniform and mixed sizes. This offline experiment changes
no installed Hermes configuration, conflict decisions or scheduling.

## Reproduction

Prepare [the public clones](paired-edits.md#reproduce-grading-without-a-model).
Use only trusted, pinned fixtures. Run from the repository root in Bash.
To replay the recorded observations without timing Git, run

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-task-fallback.mjs \
  docs/development/task-fallback-{forward,reverse}.json | \
  cmp - docs/development/task-fallback-results.json
node --test tests/contract-bounded-confirmation.test.js tests/contract-task-fallback.test.js
```

To reconstruct the references and repeat both processes, run

```bash
set -euo pipefail
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/bounded-confirmation-cases.mjs \
  "$projects" > "$out/reference.json"
cmp "$out/reference.json" docs/development/bounded-confirmation-reference.json
node --experimental-vm-modules scripts/benchmarks/probe-task-fallback.mjs \
  "$projects" > "$out/controls.json"
cmp "$out/controls.json" docs/development/task-fallback-controls.json
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-task-fallback.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-task-fallback.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

New times and session digests will vary. The report hashes each parsed
session serialized with `JSON.stringify` without its trailing newline.
The reference digest covers the complete file including its newline.
