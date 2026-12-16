# Reading Git objects in bounded groups

**Ramda saved 45.1–45.6% across five tasks with Batch compared with
Single.** Git invocations fell from 413 to 172. Batch won all 16
paired rounds, including all 16 comparisons on the changed-import task.
On d3-array, calls fell from 108 to 95. Batch won eight rounds in the
first process and five in the second, missing the required seven
per process. The reverse p95 rose from 414.9 to 455.7 ms.

All 28,800 contract outcomes matched the frozen cases, including 2,048
negative results. The reader rejected every one of the 160 deliberately
truncated responses. The measurements cover two padded directories
with confirmed overflow. Keep this study offline.

[Protocol](batch-blobs-protocol.md) · [Frozen cases](bounded-confirmation-reference.json) ·
[Import order](batch-blobs-order.json) · [Report](batch-blobs-results.json) ·
[Forward](batch-blobs-forward.json) · [Reverse](batch-blobs-reverse.json) ·
[Measurement](../../scripts/benchmarks/measure-batch-blobs.mjs) ·
[Replay](../../scripts/benchmarks/check-batch-blobs.mjs)

## What runs

The [previous study](confirmed-paths-evaluation.md) found that reading
blobs consumed about 44% of elapsed time over the last three Ramda tasks.
We kept its Seed path policy and the two 73,728-byte cases. Each first
base probe returns a complete listing beyond the reader's usable limit.
The two initial tasks collect original paths while running the base
contracts. The next three reuse those names after checking the binding.
Every visit resolves the requested paths against its current Git tree.

All arms share [the same instrumentation](../../scripts/benchmarks/contract-batch-blobs.mjs).
Single calls `git cat-file blob` for each uncached object. Four and
Batch split validated literal listings into groups of up to 4 and 24
distinct IDs in Git order. The first request for a member triggers
one `git cat-file --batch` process for that group. The reader excludes
IDs already delivered in the same clone and task. Singletons, the
first base visit on a path miss and uncovered imports use individual
calls. Cut runs Batch and removes the last byte of the first batch
reply per task after measuring its full size.

The reader verifies the ordered SHA-1 IDs, type, decimal size, delimiters,
UTF-8 text without NUL and content digest of every record. It rejects
trailing bytes. No object from a failed response is admitted. Requested
members then use individual reads. The fixture limits the response to
256 KiB and the reader separately bounds pending content to 256 KiB.
These limits exclude temporary copies, metadata and the existing
4 MiB per-task cache. Unconsumed objects expire on a change of visit
or clone or when the task ends. The usual module checks run even on
cache hits. Each visit uses a fresh VM.

## Timing

Two consecutive processes visited the libraries in opposite orders
on Linux x64 under WSL with Git 2.43.0 and Node 22.22.2. Each used
disposable clones, untimed reference and path discovery, one warm-up
per strategy and eight paired rounds. Each strategy occupied every
position twice and each ordered adjacent pair occurred twice. Reader
state starts empty on each sequence. Operating system caches were
left alone. These deterministic Git and VM runs require no model.

Each five-task sequence executes nine contracts on the base, left
edit, right edit and both actual Git merges for every task. The total
includes probing, binding checks, reading, validation, grouping,
fallback and contract execution. It excludes preparing the fixtures,
constructing merges, grading against references and reporting.

Times in milliseconds show forward / reverse. The nearest-rank p95
is the largest of eight samples in each process. Blob time sums
individual and batch subprocess calls, including process startup and
I/O. It excludes parsing and verification, which are in total time.
Individual medians and batch medians need not add to the median sum.

| Library | Strategy | Git calls | Blob calls | Total median | p95 | Blob median | p95 | Individual median | Batch median |
|---|---|---|---|---|---|---|---|---|---|
| d3-array | Single | 108 | 42 | 352.5 / 371.8 | 385.7 / 414.9 | 99.2 / 99.9 | 104.9 / 115.9 | 99.2 / 99.9 | 0.0 / 0.0 |
| d3-array | Four | 95 | 29 | 327.7 / 343.9 | 372.1 / 401.0 | 65.1 / 72.1 | 78.2 / 119.6 | 36.0 / 39.4 | 30.0 / 32.6 |
| d3-array | Batch | 95 | 29 | 318.4 / 350.2 | 346.1 / 455.7 | 66.6 / 73.4 | 72.7 / 82.0 | 36.8 / 39.5 | 29.9 / 32.2 |
| d3-array | Cut | 105 | 39 | 332.8 / 375.7 | 381.7 / 428.2 | 87.1 / 98.7 | 99.3 / 108.8 | 57.5 / 65.0 | 29.6 / 32.0 |
| Ramda | Single | 413 | 308 | 1331.9 / 1373.4 | 1630.1 / 1579.3 | 707.1 / 744.4 | 804.2 / 780.5 | 707.1 / 744.4 | 0.0 / 0.0 |
| Ramda | Four | 229 | 124 | 944.7 / 930.4 | 1095.9 / 1055.7 | 311.2 / 301.9 | 332.7 / 321.4 | 127.0 / 119.7 | 182.4 / 173.1 |
| Ramda | Batch | 172 | 67 | 734.3 / 734.4 | 954.3 / 904.0 | 156.1 / 160.9 | 178.0 / 182.4 | 121.2 / 123.5 | 35.1 / 36.4 |
| Ramda | Cut | 270 | 165 | 1008.8 / 997.3 | 1212.5 / 1220.5 | 390.2 / 379.6 | 427.8 / 428.3 | 354.2 / 346.2 | 35.6 / 34.3 |

Savings subtract the candidate from Single. Percentages divide
cumulative savings by total Single time. Passing requires valid
controls, at least seven strict wins out of eight and positive savings
in each process. The primary comparison is Batch over all five tasks.

| Library | Candidate | Wins / 8 | Median paired saving | Cumulative saving | Saved | Pass |
|---|---|---|---|---|---|---|
| d3-array | Four | 5 / 5 | +16.3 / +25.5 | +204.6 / +182.5 | +7.3% / +6.0% | No |
| d3-array | Batch | 8 / 5 | +18.7 / +25.7 | +232.9 / +145.2 | +8.3% / +4.8% | No |
| d3-array | Cut | 6 / 6 | +18.1 / +10.2 | +130.4 / +11.6 | +4.6% / +0.4% | No |
| Ramda | Four | 8 / 8 | +414.6 / +493.1 | +3395.5 / +3625.0 | +31.2% / +33.1% | Yes |
| Ramda | Batch | 8 / 8 | +598.0 / +654.0 | +4964.1 / +4932.2 | +45.6% / +45.1% | Yes |
| Ramda | Cut | 8 / 8 | +356.0 / +391.5 | +2837.5 / +3083.7 | +26.1% / +28.2% | Yes |

The next periods overlap. Task 5 adds an import, requiring exact tree
lookups on the right edit and both merges. Ramda adds a helper as well.
The [report](batch-blobs-results.json) includes all arms for each period.

| Library | Tasks | Calls Single → Batch | Single median | p95 | Batch median | p95 | Wins / 8 | Median paired saving | Cumulative saving | Saved | Pass |
|---|---|---|---|---|---|---|---|---|---|---|---|
| d3-array | 1–2 | 43 → 39 | 134.5 / 150.4 | 159.9 / 162.8 | 128.1 / 142.4 | 152.4 / 163.9 | 6 / 6 | +8.2 / +4.4 | +68.8 / +54.0 | +6.2% / +4.5% | No |
| d3-array | 3–5 | 65 → 56 | 219.3 / 225.3 | 238.0 / 253.5 | 191.4 / 205.0 | 213.0 / 291.9 | 6 / 5 | +13.1 / +12.4 | +164.1 / +91.2 | +9.7% / +5.0% | No |
| d3-array | 5 | 25 → 22 | 78.3 / 84.4 | 102.7 / 94.0 | 69.2 / 77.3 | 97.5 / 85.3 | 6 / 7 | +5.2 / +9.7 | +49.8 / +67.3 | +7.7% / +9.8% | No |
| Ramda | 1–2 | 187 → 111 | 591.6 / 589.8 | 634.7 / 718.7 | 389.1 / 394.3 | 494.5 / 488.0 | 8 / 8 | +195.0 / +206.4 | +1447.4 / +1559.2 | +31.0% / +32.9% | Yes |
| Ramda | 3–5 | 226 → 61 | 751.7 / 782.4 | 1017.5 / 883.9 | 340.0 / 346.5 | 459.9 / 438.9 | 8 / 8 | +416.1 / +430.0 | +3516.7 / +3373.0 | +56.5% / +54.3% | Yes |
| Ramda | 5 | 78 → 27 | 262.7 / 274.5 | 352.0 / 310.4 | 128.9 / 134.0 | 174.7 / 157.1 | 8 / 8 | +137.7 / +126.7 | +1141.3 / +1072.1 | +52.5% / +50.1% | Yes |

## Calls and transferred bytes

Counts and bytes below are per five tasks and constant across both
processes. The raw `blob.calls` counter is the number of logical
cache misses. Physical blob calls equal individual invocations plus
batch invocations. Total Git calls include binding and tree checks,
listings and the discarded initial probe. Retries are included in
individual calls. Served counts objects supplied by validated batches.

The last five columns are bytes. Input counts newline-delimited IDs
on batch stdin. Output includes batch framing and the full reply before
fault injection. Individual bytes count raw source on stdout. Redundant
payload is source sent again after a rejected batch. Command arguments,
stderr and filesystem traffic are outside these byte counts.

| Library | Strategy | Batches | Individual | Rejected | Retries | Served | Input | Output | Individual bytes | Framing | Redundant |
|---|---|---|---|---|---|---|---|---|---|---|---|
| d3-array | Single | 0 | 42 | 0 | 0 | 0 | 0 | 0 | 28034 | 0 | 0 |
| d3-array | Four | 13 | 16 | 0 | 0 | 26 | 1066 | 19095 | 10270 | 1331 | 0 |
| d3-array | Batch | 13 | 16 | 0 | 0 | 26 | 1066 | 19095 | 10270 | 1331 | 0 |
| d3-array | Cut | 13 | 26 | 5 | 10 | 16 | 1066 | 19095 | 17219 | 1331 | 6949 |
| Ramda | Single | 0 | 308 | 0 | 0 | 0 | 0 | 0 | 230100 | 0 | 0 |
| Ramda | Four | 70 | 54 | 0 | 0 | 254 | 10414 | 203966 | 39163 | 13029 | 0 |
| Ramda | Batch | 13 | 54 | 0 | 0 | 254 | 10414 | 203966 | 39163 | 13029 | 0 |
| Ramda | Cut | 13 | 152 | 5 | 98 | 156 | 10414 | 203966 | 112710 | 13029 | 73547 |

Every measured group member was eventually requested. The unrequested
payload was zero in every arm. A separate [real Git test](../../tests/contract-batch-blobs.test.js)
requested only one of three members and checked that both unused
objects were charged and discarded. On d3-array each graph has just
two names, so Four and Batch issued identical requests. On Ramda the
18- and 22-name graphs fit into one batch per eligible visit.

## Verification and limitations

Both sessions retained all measurements. Replay checks tree identity,
both merge results, original graphs, ordered lookup evidence, contract
outcomes, cache state, request sizes, response framing, retry costs and
time accounting. The independent totals cover 640 measured tasks and
3,200 visits. A negative result means a contract returned false in both
the reference and measured execution.

The first replay failed on the order of Ramda's four-object groups.
It expected requests in listing order. The actual first 18-name
graph requested groups of sizes 4, 4, 2, 4, 4. We traced imports
independently on the original revisions using
[exact lookups](../../scripts/benchmarks/probe-batch-blobs.mjs).
The replay now derives request order from the first import in each
group, checks the pinned trace and rejects permuted groups even if
all byte totals agree. Both original measurement files were unchanged.

This is a local study of repeated edits in two trusted JavaScript
repositories. Cut simulates a damaged reply after Git exits. It
measures recovery from rejection and does not model a slow or stalled
process. These results leave the installed Hermes plugin, conflict
scoring, scheduling and grants unchanged.

The next comparison should remove or replace imports while leaving
the original files present. Measure how much speculative data each
group fetches when edits shrink the graph, including a real oversized
response. Charge discarded bytes and exact retries. Keep clone and
task isolation and independent contract execution.

## Reproduction

Prepare [the public clones](paired-edits.md#reproduce-grading-without-a-model).
Use only trusted, pinned fixtures. Run from the repository root in Bash.
To replay the recorded observations without timing Git, run

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-batch-blobs.mjs \
  docs/development/batch-blobs-{forward,reverse}.json | \
  cmp - docs/development/batch-blobs-results.json
node --test tests/contract-confirmed-paths.test.js tests/contract-batch-blobs.test.js
```

To reconstruct the references and repeat both processes, run

```bash
set -euo pipefail
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/bounded-confirmation-cases.mjs \
  "$projects" > "$out/reference.json"
cmp "$out/reference.json" docs/development/bounded-confirmation-reference.json
node --experimental-vm-modules scripts/benchmarks/probe-batch-blobs.mjs \
  "$projects" | cmp - docs/development/batch-blobs-order.json
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-batch-blobs.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-batch-blobs.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

New times and session digests will vary. The report hashes each parsed
session serialized with `JSON.stringify` without its trailing newline.
Both reference digests cover complete files including their newlines.
