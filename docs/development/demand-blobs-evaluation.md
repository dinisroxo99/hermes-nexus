# Reading large Git objects on demand

**Demand cut pipe traffic by 14.3% on d3-array and 30.9% on Ramda
in the two primary cases. It took more time in both processes.**
Each task needed two extra Git calls compared with Sized. Keep the
reader experimental. The installed Hermes plugin is unchanged.

| Project with 132 KiB added to each file | Unused payload, Sized → Demand | Pipe bytes saved | Change in total time, forward / reverse |
|---|---:|---:|---:|
| d3-array | 135,295 → 0 | 135,856 | +1.3% / +11.2% |
| Ramda | 293,722 → 22,520 | 271,582 | +1.3% / +4.4% |

Both cases passed the two traffic criteria. Demand won 5 of 16
timing comparisons on each project. No case met the repeatable
timing threshold against Sized. With all imports retained at 132 KiB,
Demand added three calls on each project, saving only 561 and 285
pipe bytes respectively. No reader discarded payload on those controls.

[Protocol](demand-blobs-protocol.md) · [Results](demand-blobs-results.json) ·
[Forward](demand-blobs-forward.json) · [Reverse](demand-blobs-reverse.json) ·
[Runner](../../scripts/benchmarks/measure-demand-blobs.mjs) ·
[Replay](../../scripts/benchmarks/check-demand-blobs.mjs) ·
[Tests](../../tests/contract-demand-blobs.test.js)

## What was measured

The [six original cases](shrinking-graphs-reference.json) remove an
import in leastIndex or mean. Six [matched controls](demand-blobs-reference.json)
keep the same dependency under a local alias. The base tree, path list,
other branch, deliberate regression and expected results match within
each pair. The edited trees differ. The cases use pinned public clones,
with 0, 96 or 132 KiB of inert comments added to each of two files.
The original path lists contain three d3-array modules and 18 Ramda
modules. Removing the import leaves two and four respectively.

Single reads missing objects individually. Sized packs up to 24 objects
within a 256 KiB framed reply. Fence and Demand use the same bounds
and read objects with at least 65,536 payload bytes individually on
first demand. Fence closes the current group at each such object.
Demand keeps packing small objects across the gap. None of the
strategies knows which imports the edited code will use.

The [reader](../../scripts/benchmarks/contract-batch-blobs.mjs) retains
listing positions even for noncontiguous groups. Only demanded and
verified bytes enter a clone's store for the current task. Unconsumed
payload expires at each visit. The pending payload limit is 256 KiB,
independent of the framed reply limit. A blocked group uses individual
reads for the remainder of the visit. A rejected reply requires exact
recovery. There were no blocked groups, rejected replies or retries
in the timed cases.

All 34,560 timed results matched the exact reader, including 4,608
expected negatives. Each of 768 measured tasks ran nine checks on
each of five visits in fresh VMs covering the base, each edit and both
actual Git merge directions. Both merges produced the same clean tree.
Every run checked the ordered module evidence and verdicts. Replay
independently predicted each physical request from the frozen traces.
A separate Python calculation checked the request digests, pipe bytes,
calls, timings and comparisons. This deterministic study used no model
to generate edits or grade results.

## Traffic and calls

Cells give Git calls / unused payload bytes / total pipe bytes per task,
identical across both processes. The last three columns compare Demand
with Sized. A case marked **kept** retains the import. The number in the
case name is the added KiB per padded file.

| Case | Single | Sized | Fence | Demand | Unused saved | Pipe saved | Extra calls |
|---|---:|---:|---:|---:|---:|---:|---:|
| d3-array-0 | 20/0/5847 | 15/254/7233 | 15/254/7233 | 15/254/7233 | 0 | 0 | 0 |
| d3-array-0 kept | 21/0/5904 | 15/0/6852 | 15/0/6852 | 15/0/6852 | 0 | 0 | 0 |
| d3-array-96 | 20/0/595671 | 15/196862/793681 | 20/0/595791 | 20/0/595791 | 196862 | 197890 | 5 |
| d3-array-96 kept | 21/0/694032 | 15/0/694992 | 21/0/694152 | 21/0/694152 | 0 | 840 | 6 |
| d3-array-132 | 20/0/816855 | 18/135295/952831 | 20/0/816975 | 20/0/816975 | 135295 | 135856 | 2 |
| d3-array-132 kept | 21/0/952080 | 18/0/952761 | 21/0/952200 | 21/0/952200 | 0 | 561 | 3 |
| ramda-0 | 52/0/38140 | 15/24242/69470 | 15/24242/69470 | 15/24242/69470 | 0 | 0 | 0 |
| ramda-0 kept | 66/0/50181 | 15/0/55884 | 15/0/55884 | 15/0/55884 | 0 | 0 | 0 |
| ramda-96 | 52/0/431356 | 15/417458/855918 | 19/22520/460228 | 19/22520/460228 | 394938 | 395690 | 4 |
| ramda-96 kept | 66/0/640005 | 15/0/645720 | 21/0/645156 | 21/0/645156 | 0 | 564 | 6 |
| ramda-132 | 52/0/578812 | 17/293722/879266 | 19/22520/607684 | 19/22520/607684 | 271202 | 271582 | 2 |
| ramda-132 kept | 66/0/861189 | 18/0/866625 | 21/0/866340 | 21/0/866340 | 0 | 285 | 3 |

Pipe bytes include batch stdin, framed batch stdout, individual payloads,
all five tree listings and five 41-byte tree IDs with line feeds. They
exclude argv, stderr and process overhead. Long listings add 120 bytes
per d3-array task and 720 per Ramda task compared with Single. The clock
includes checking trees, listing, planning, Git reads, verification,
recovery and executing contracts. It excludes fixture setup, original
path discovery, reference grading and reporting.

## Timing

Two consecutive processes visited the cases in opposite orders. Each
case had one warm-up per arm and eight measured rounds per process in
balanced order. Cells show median / nearest-rank p95 in milliseconds,
forward then reverse. With eight samples the p95 is the maximum.

| Case | Single | Sized | Fence | Demand |
|---|---:|---:|---:|---:|
| d3-array-0 | 59.12/70.15 · 92.33/103.70 | 54.97/65.18 · 77.61/89.64 | 53.90/67.72 · 75.08/87.97 | 49.06/70.45 · 74.68/91.13 |
| d3-array-0 kept | 62.25/76.57 · 91.30/207.26 | 51.05/53.51 · 79.38/88.06 | 49.07/57.16 · 77.33/79.02 | 48.29/52.33 · 71.97/81.63 |
| d3-array-96 | 72.56/89.89 · 109.28/120.30 | 59.63/75.41 · 93.44/95.17 | 69.24/73.52 · 110.01/116.42 | 71.15/97.22 · 108.29/126.81 |
| d3-array-96 kept | 96.85/116.08 · 108.61/125.01 | 85.56/100.16 · 90.81/101.34 | 100.68/115.72 · 108.97/122.25 | 98.76/103.69 · 115.65/137.42 |
| d3-array-132 | 74.79/80.74 · 114.67/172.63 | 75.06/105.68 · 108.84/121.27 | 80.52/82.63 · 113.16/119.14 | 79.92/85.10 · 111.59/178.93 |
| d3-array-132 kept | 118.04/125.74 · 107.18/123.58 | 107.96/125.28 · 99.27/113.02 | 110.90/125.37 · 98.51/129.78 | 117.28/146.08 · 108.29/132.28 |
| ramda-0 | 158.52/187.24 · 202.93/240.62 | 64.68/81.60 · 103.73/148.09 | 65.98/80.06 · 101.65/124.51 | 64.86/83.52 · 103.26/118.36 |
| ramda-0 kept | 208.36/235.07 · 283.30/314.74 | 84.44/137.07 · 128.36/138.06 | 85.42/118.80 · 123.87/147.70 | 82.09/89.12 · 124.27/143.90 |
| ramda-96 | 176.93/239.89 · 202.63/220.70 | 83.31/102.27 · 103.65/113.14 | 96.53/116.51 · 111.94/142.33 | 90.64/97.62 · 113.28/129.73 |
| ramda-96 kept | 280.52/319.16 · 253.18/282.93 | 139.17/154.03 · 114.06/136.14 | 158.04/199.65 · 129.61/187.17 | 165.33/198.84 · 134.14/157.94 |
| ramda-132 | 215.36/241.08 · 190.09/200.05 | 115.77/161.34 · 99.52/132.74 | 123.94/136.16 · 100.43/111.57 | 118.02/131.95 · 103.05/134.79 |
| ramda-132 kept | 379.76/456.81 · 221.93/234.73 | 195.40/245.81 · 106.09/126.20 | 203.74/253.06 · 107.22/137.16 | 205.81/239.36 · 108.08/136.78 |

### Paired results

Each cell compares Demand with the named reader. It gives strict wins
out of eight / median paired saving in ms / cumulative saving in ms /
cumulative saving as a percentage of the comparator time. A negative
saving means Demand was slower. Forward precedes reverse. A repeatable
win requires at least seven strict wins and positive cumulative savings
in **each** process for that case.

| Case | vs Single | vs Sized | vs Fence |
|---|---:|---:|---:|
| d3-array-0 | 7/9.04/67.91/14.1% · 8/13.30/114.95/15.7% | 5/3.81/27.98/6.3% · 5/1.86/13.49/2.1% | 5/0.95/22.87/5.2% · 4/-1.53/-13.72/-2.3% |
| d3-array-0 kept | 8/13.44/121.20/23.7% · 8/20.42/270.78/31.5% | 4/0.65/7.42/1.9% · 7/5.03/45.22/7.1% | 6/1.50/12.76/3.2% · 5/3.44/17.35/2.9% |
| d3-array-96 | 4/0.07/7.04/1.2% · 3/-0.62/-1.05/-0.1% | 1/-11.79/-97.94/-19.8% · 0/-17.71/-141.15/-19.1% | 3/-3.29/-42.64/-7.7% · 6/1.30/-1.06/-0.1% |
| d3-array-96 kept | 4/-0.24/12.41/1.5% · 3/-5.05/-33.37/-3.7% | 0/-12.03/-96.87/-13.9% · 0/-26.63/-202.08/-27.6% | 5/1.67/12.75/1.6% · 4/-1.10/-41.98/-4.7% |
| d3-array-132 | 3/-4.32/-33.10/-5.5% · 2/-3.61/-16.65/-1.8% | 2/-4.79/-8.27/-1.3% · 3/-4.87/-97.02/-11.2% | 3/-1.26/-1.82/-0.3% · 2/-5.07/-77.70/-8.8% |
| d3-array-132 kept | 4/0.15/-13.88/-1.5% · 4/-0.35/-17.89/-2.1% | 1/-6.60/-92.91/-10.8% · 2/-11.98/-96.75/-12.5% | 2/-5.19/-58.98/-6.6% · 4/-0.58/-39.44/-4.7% |
| ramda-0 | 8/90.48/760.14/58.5% · 8/101.24/865.62/50.9% | 4/-0.22/-10.37/-2.0% · 3/-0.58/31.19/3.6% | 4/-0.56/0.90/0.2% · 4/-0.54/8.17/1.0% |
| ramda-0 kept | 8/127.55/1032.09/61.0% · 8/158.10/1277.34/56.0% | 5/1.72/64.14/8.9% · 4/2.97/21.79/2.1% | 6/2.50/49.85/7.0% · 3/-1.33/0.66/0.1% |
| ramda-96 | 8/90.71/768.23/51.3% · 8/85.83/716.19/43.9% | 1/-10.03/-61.18/-9.2% · 2/-12.13/-98.23/-12.0% | 7/5.41/51.45/6.6% · 4/0.49/15.57/1.7% |
| ramda-96 kept | 8/115.67/915.05/40.3% · 8/113.43/938.70/46.5% | 1/-27.48/-248.81/-22.5% · 1/-23.40/-164.68/-18.0% | 2/-5.91/-57.02/-4.4% · 3/-1.75/14.38/1.3% |
| ramda-132 | 8/99.56/796.72/45.5% · 8/79.78/645.04/42.8% | 1/-5.44/-12.48/-1.3% · 4/-0.58/-36.21/-4.4% | 4/0.75/24.35/2.5% · 4/0.22/-59.92/-7.5% |
| ramda-132 kept | 8/174.67/1435.11/46.2% · 8/106.90/856.90/48.4% | 4/-5.30/-19.96/-1.2% · 2/-10.08/-70.51/-8.4% | 5/5.08/16.67/1.0% · 4/-2.20/-19.33/-2.2% |

Demand met the timing threshold against Single in all six Ramda cases
and the two unpadded d3-array cases. Where both large files were at
the ends of the listing, Fence and Demand issued identical requests.
Their observed timing differences cannot establish a benefit from
packing across gaps.

## Additional diagnostic and failed replay

After timing, a [separate probe](../../scripts/benchmarks/probe-demand-blobs.mjs)
moved the 132 KiB comments from add and sum to the internal Ramda
modules `_createReduce` and `_xwrap`. These occupy positions 4 and 14 of
18. The two large files now separate three runs of small files. The
[observations](demand-blobs-gaps.json) are excluded from all timing
comparisons. All 270 contract outcomes matched in the six verified
executions.

| Imports | Reader | Git calls | Blocked groups | Unused payload bytes |
|---|---|---:|---:|---:|
| Removed | Sized | 43 | 3 | 276906 |
| Removed | Fence | 24 | 0 | 11122 |
| Removed | Demand | 19 | 0 | 21734 |
| Kept | Sized | 54 | 3 | 0 |
| Kept | Fence | 27 | 0 | 0 |
| Kept | Demand | 21 | 0 | 0 |

The first Sized replay on the shrinking diagnostic failed. The checker
predicted request digest
`ccb9d96991fa8c09a5ef1f00d4c6daa0c0da17dedee1233ccbd289b01ef388f6`.
The actual digest was
`0cd1dc298b81638b32f79948076fc83a2a5a224a48ac47063439b03b4dd80f80`.
It missed three groups that fit individually while their combined
pending payload would exceed the cap. The corrected checker reconstructs
unconsumed members from the independent demand order and accounts for
individual reads after a block. The repeated observation matched the
original actual digest. Both timing sessions and nine earlier reports
replayed without changes.

## Limits and next step

These are two edit pairs on one Linux host. The padding changes byte
volume without adding real parsing work beyond comments. The cutoff
is a fixed experimental choice. The diagnostic suggests that listing
position and concurrent pending payload can change call counts
materially. Next, time matched cases with the large files at the ends
and in the interior, including both import patterns. Measure blocking,
discarded bytes and extra calls independently before changing policy.

## Reproduction

Use Bash, Node 22.22.2 and Git 2.43.0 on Linux x64. From the repository
root, replay the saved sessions without timing Git.

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-demand-blobs.mjs \
  docs/development/demand-blobs-{forward,reverse}.json | \
  cmp - docs/development/demand-blobs-results.json
node --test tests/contract-{shrinking-graphs,sized-blobs,demand-blobs}.test.js
```

For new measurements prepare the [pinned public clones](paired-edits.md#reproduce-grading-without-a-model).
Run only trusted fixtures. A fresh VM separates module state between
visits and does not sandbox arbitrary code.

```bash
set -euo pipefail
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/shrinking-graph-cases.mjs \
  "$projects" | cmp - docs/development/shrinking-graphs-reference.json
node --experimental-vm-modules scripts/benchmarks/demand-blob-cases.mjs \
  "$projects" | cmp - docs/development/demand-blobs-reference.json
node --experimental-vm-modules scripts/benchmarks/probe-demand-blobs.mjs \
  "$projects" | cmp - docs/development/demand-blobs-gaps.json
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-demand-blobs.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-demand-blobs.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

The corpus digest hashes the concatenated lowercase SHA-256 hex strings
of the original and retained reference files in that order. Session
digests hash the parsed structures serialized with `JSON.stringify`.
New timings and their session digests will vary.
