# Git batch costs when an edit drops an import

**Trim halved unused payload wherever Batch stayed within its output
limit. It did not meet the timing threshold against Batch in any of
the six cases.** On Ramda with 96 KiB added to each of two modules,
discarded content fell from 417,458 to 208,729 bytes per task. Both
strategies still made 15 Git calls.

When the larger batches exceeded the limit, Trim reduced rejected
processes from four to three per task. In that case both strategies
lost time against individual reads on both projects. Groups of four
avoided overflow on Ramda and saved 38.3–42.4% over individual reads.
On d3-array both large objects fell into the same group of three, so
a four-object cap offered no protection.

All 17,280 contract results matched, including 2,304 negative results.
The study captured 288 real output buffer failures and 1,712 individual
retries. Keep the experiment offline.

[Protocol](shrinking-graphs-protocol.md) · [Exact reference](shrinking-graphs-reference.json) ·
[Report](shrinking-graphs-results.json) · [Forward](shrinking-graphs-forward.json) ·
[Reverse](shrinking-graphs-reverse.json) ·
[Fixtures](../../scripts/benchmarks/shrinking-graph-cases.mjs) ·
[Runner](../../scripts/benchmarks/measure-shrinking-graphs.mjs) ·
[Replay](../../scripts/benchmarks/check-shrinking-graphs.mjs)

## Why these edits

The [earlier study](batch-blobs-evaluation.md) requested every object
fetched in a batch. Here both sides of each pair edit real modules in
separate clones. One edit removes an import while leaving its target
in Git. The other deliberately breaks a contract. Both actual Git
merge directions produce the same clean tree.

- On **d3-array**, leastIndex inlines the original ascending function.
  This drops the graph from three modules to two. The other edit changes
  the default minIndex result from −1 to 0. Empty input, invalid values
  and an empty accessor call catch the change.
- On **Ramda**, mean replaces the sum import with a local reduction for
  the array cases under test. The graph drops from 18 modules to four.
  The other edit takes only one middle value in median. The even-length
  check catches it. The reduction is a fixture with limited coverage,
  without a claim of equivalence for all Ramda inputs.

Each task uses the unmodified base or adds an inert comment of exactly
96 or 132 KiB to each of two files. These are ascending and minIndex
in d3-array, add and sum in Ramda. The larger sizes stress transport
without changing the original graph. Every individual blob fits
256 KiB. Each pair runs nine checks on the base, each edit and both
merges. Every visit gets a fresh VM.

## Four readers

All strategies receive the same list of original paths from exact
discovery. This isolates the cost of serving a known list. Earlier
measurements which include path discovery or five alternating tasks
have a different scope.

- **Single** asks Git for one uncached blob at a time.
- **Four** and **Batch** group up to 4 and 24 objects respectively.
  The first requested member triggers a group. Each listing excludes
  objects already delivered from this clone during this task.
- **Trim** starts with Batch. If a visit leaves objects unused or
  rejects a group, later visits to that clone use individual reads.
  Other clones keep their own policy. The task owns all state.

The [reader](../../scripts/benchmarks/contract-batch-blobs.mjs) validates
the whole response before returning any content. It discards unused
objects when the visit ends. Only requested and verified content can
enter the existing per-clone cache. A rejected group supplies no
objects. Every requested member falls back to its own Git process.

## Timing

Two consecutive processes visited the six cases in opposite orders
on Linux x64 under WSL. Each case had one warm-up per strategy and
eight paired rounds. Every strategy occupied each position twice and
every adjacent ordered pair occurred twice. Each sample starts with
fresh reader state. We did not flush OS caches. This deterministic
evaluation required no model.

The timer includes all five visits, Git process startup, group
selection, object checks, recovery, VM execution and final disposal.
Fixture construction, merges, original path discovery, independent
reference checks and reporting are outside the timer. Times show
forward / reverse in milliseconds. Nearest-rank p95 is the largest
of eight observations in a process. KiB is padding per modified
base file, including the comment delimiters.

| Library | KiB | Single median | p95 | Four median | p95 | Batch median | p95 | Trim median | p95 |
|---|---|---|---|---|---|---|---|---|---|
| d3-array | 0 | 65.4 / 78.2 | 80.6 / 93.2 | 51.0 / 64.5 | 70.3 / 78.4 | 50.9 / 64.5 | 60.5 / 72.7 | 52.2 / 67.7 | 62.2 / 75.7 |
| d3-array | 96 | 70.5 / 83.5 | 77.4 / 113.8 | 58.8 / 70.2 | 65.1 / 88.8 | 59.0 / 69.1 | 83.0 / 99.5 | 60.2 / 66.9 | 73.6 / 85.3 |
| d3-array | 132 | 74.9 / 87.6 | 96.7 / 97.2 | 96.1 / 102.3 | 125.9 / 140.1 | 85.6 / 97.0 | 131.0 / 120.5 | 83.3 / 88.2 | 97.8 / 98.8 |
| Ramda | 0 | 156.7 / 171.7 | 194.2 / 204.3 | 91.6 / 94.9 | 100.4 / 105.0 | 61.9 / 73.9 | 76.1 / 83.7 | 63.2 / 71.4 | 82.5 / 118.3 |
| Ramda | 96 | 159.7 / 167.1 | 168.2 / 179.8 | 99.4 / 93.1 | 127.3 / 109.9 | 72.3 / 71.7 | 81.7 / 85.5 | 69.4 / 67.9 | 80.7 / 79.7 |
| Ramda | 132 | 178.0 / 161.5 | 205.5 / 201.0 | 110.9 / 96.5 | 122.8 / 108.8 | 199.7 / 185.6 | 233.6 / 220.3 | 185.5 / 172.1 | 214.8 / 184.6 |

Savings subtract the first strategy from the second in each row.
Percentages divide cumulative savings by the second strategy's
cumulative time. Passing requires valid controls, seven or more strict
wins and positive cumulative savings in each process. The primary
comparison is Trim versus Batch.

| Library | KiB | Comparison | Wins / 8 | Median paired saving | Cumulative saving | Saved | Pass |
|---|---|---|---|---|---|---|---|
| d3-array | 0 | Trim vs Batch | 6 / 3 | +2.2 / −2.6 | +2.2 / −18.7 | +0.5% / −3.6% | No |
| d3-array | 0 | Four vs Single | 7 / 8 | +12.8 / +13.9 | +104.4 / +101.7 | +19.8% / +15.9% | Yes |
| d3-array | 0 | Batch vs Single | 8 / 7 | +11.1 / +11.4 | +107.5 / +120.3 | +20.3% / +18.8% | Yes |
| d3-array | 0 | Trim vs Single | 8 / 8 | +12.7 / +11.0 | +109.7 / +101.6 | +20.8% / +15.9% | Yes |
| d3-array | 96 | Trim vs Batch | 4 / 5 | +0.6 / +5.7 | +16.6 / +41.5 | +3.3% / +7.1% | No |
| d3-array | 96 | Four vs Single | 8 / 7 | +11.1 / +12.8 | +92.4 / +129.4 | +16.5% / +18.2% | Yes |
| d3-array | 96 | Batch vs Single | 6 / 8 | +10.7 / +12.5 | +53.1 / +125.0 | +9.5% / +17.5% | No |
| d3-array | 96 | Trim vs Single | 7 / 8 | +9.4 / +16.7 | +69.7 / +166.5 | +12.4% / +23.4% | Yes |
| d3-array | 132 | Trim vs Batch | 6 / 7 | +3.1 / +5.9 | +46.0 / +67.8 | +6.3% / +8.7% | No |
| d3-array | 132 | Four vs Single | 0 / 1 | −21.8 / −11.8 | −158.3 / −142.2 | −25.8% / −20.6% | No |
| d3-array | 132 | Batch vs Single | 0 / 1 | −13.4 / −9.8 | −118.0 / −90.5 | −19.2% / −13.1% | No |
| d3-array | 132 | Trim vs Single | 0 / 4 | −8.9 / −0.8 | −71.9 / −22.6 | −11.7% / −3.3% | No |
| Ramda | 0 | Trim vs Batch | 3 / 6 | −2.0 / +2.5 | −4.6 / −17.6 | −0.9% / −3.0% | No |
| Ramda | 0 | Four vs Single | 8 / 8 | +61.6 / +77.6 | +526.0 / +628.3 | +41.7% / +45.3% | Yes |
| Ramda | 0 | Batch vs Single | 8 / 8 | +92.4 / +97.3 | +749.0 / +791.6 | +59.3% / +57.0% | Yes |
| Ramda | 0 | Trim vs Single | 8 / 8 | +93.4 / +96.9 | +744.4 / +774.0 | +59.0% / +55.8% | Yes |
| Ramda | 96 | Trim vs Batch | 5 / 7 | +3.8 / +2.3 | +14.7 / +28.7 | +2.5% / +4.9% | No |
| Ramda | 96 | Four vs Single | 8 / 8 | +53.7 / +72.6 | +446.8 / +566.4 | +35.4% / +43.0% | Yes |
| Ramda | 96 | Batch vs Single | 8 / 8 | +85.6 / +93.6 | +683.9 / +730.6 | +54.1% / +55.4% | Yes |
| Ramda | 96 | Trim vs Single | 8 / 8 | +87.1 / +92.5 | +698.7 / +759.3 | +55.3% / +57.6% | Yes |
| Ramda | 132 | Trim vs Batch | 6 / 7 | +14.1 / +17.3 | +99.2 / +159.4 | +6.1% / +10.6% | No |
| Ramda | 132 | Four vs Single | 8 / 8 | +66.8 / +71.8 | +545.9 / +561.5 | +38.3% / +42.4% | Yes |
| Ramda | 132 | Batch vs Single | 0 / 0 | −16.9 / −22.6 | −189.6 / −183.1 | −13.3% / −13.8% | No |
| Ramda | 132 | Trim vs Single | 2 / 3 | −10.9 / −7.3 | −90.4 / −23.6 | −6.3% / −1.8% | No |

## Physical calls and bytes

The following counts are constant per task across both processes.
Ten Git calls cover the five literal listings, three tree resolutions
and two merge index checks. Blob calls include rejected batches and
all individual reads. Retries are a subset of individual reads.

Unused counts objects in valid replies discarded before use. The
last four columns measure bytes. Unused payload excludes framing.
Batch input counts newline-delimited IDs. Accepted output includes
all framing, used content and unused payload from successful batches.
Individual output counts raw content. Rejected stdout appears below.

| Library | KiB | Strategy | Git calls | Batches | Individual | Rejected | Retries | Unused | Unused bytes | Batch input | Accepted output | Individual output |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| d3-array | 0 | Single | 20 | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 4592 |
| d3-array | 0 | Four | 15 | 4 | 1 | 0 | 0 | 2 | 254 | 451 | 4868 | 539 |
| d3-array | 0 | Batch | 15 | 4 | 1 | 0 | 0 | 2 | 254 | 451 | 4868 | 539 |
| d3-array | 0 | Trim | 15 | 3 | 2 | 0 | 0 | 1 | 127 | 369 | 4058 | 1120 |
| d3-array | 96 | Single | 20 | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 594416 |
| d3-array | 96 | Four | 15 | 4 | 1 | 0 | 0 | 2 | 196862 | 451 | 791316 | 539 |
| d3-array | 96 | Batch | 15 | 4 | 1 | 0 | 0 | 2 | 196862 | 451 | 791316 | 539 |
| d3-array | 96 | Trim | 15 | 3 | 2 | 0 | 0 | 1 | 98431 | 369 | 593894 | 99424 |
| d3-array | 132 | Single | 20 | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 0 | 815600 |
| d3-array | 132 | Four | 24 | 4 | 10 | 4 | 9 | 0 | 0 | 451 | 0 | 815600 |
| d3-array | 132 | Batch | 24 | 4 | 10 | 4 | 9 | 0 | 0 | 451 | 0 | 815600 |
| d3-array | 132 | Trim | 23 | 3 | 10 | 3 | 8 | 0 | 0 | 369 | 0 | 815600 |
| Ramda | 0 | Single | 52 | 0 | 42 | 0 | 0 | 0 | 0 | 0 | 0 | 30955 |
| Ramda | 0 | Four | 25 | 14 | 1 | 0 | 0 | 10 | 8567 | 2091 | 41606 | 530 |
| Ramda | 0 | Batch | 15 | 4 | 1 | 0 | 0 | 28 | 24242 | 2829 | 58206 | 530 |
| Ramda | 0 | Trim | 15 | 3 | 2 | 0 | 0 | 14 | 12121 | 2214 | 44576 | 1269 |
| Ramda | 96 | Single | 52 | 0 | 42 | 0 | 0 | 0 | 0 | 0 | 0 | 424171 |
| Ramda | 96 | Four | 25 | 14 | 1 | 0 | 0 | 10 | 106871 | 2091 | 533136 | 530 |
| Ramda | 96 | Batch | 15 | 4 | 1 | 0 | 0 | 28 | 417458 | 2829 | 844654 | 530 |
| Ramda | 96 | Trim | 15 | 3 | 2 | 0 | 0 | 14 | 208729 | 2214 | 634412 | 1269 |
| Ramda | 132 | Single | 52 | 0 | 42 | 0 | 0 | 0 | 0 | 0 | 0 | 571627 |
| Ramda | 132 | Four | 25 | 14 | 1 | 0 | 0 | 10 | 143735 | 2091 | 717461 | 530 |
| Ramda | 132 | Batch | 56 | 4 | 42 | 4 | 41 | 0 | 0 | 2829 | 0 | 571627 |
| Ramda | 132 | Trim | 55 | 3 | 42 | 3 | 40 | 0 | 0 | 2214 | 0 | 571627 |

### Real buffer failures

In the 132 KiB cases, the Node Git subprocess wrapper raised
`ENOBUFS` when stdout exceeded its 262,144-byte limit. Git can
produce a complete response before the wrapper reports the error.
We rejected the entire response even in that case. No truncation
was injected. These measurements cover the output captured by the
wrapper, without inferring how much data Git wrote to the pipe.

Full bytes sum the expected sizes of rejected replies per task from
the independently observed object lengths and Git framing. Minimum
and maximum show the range of captured rejected bytes per task.
The last column sums captured rejected bytes over eight tasks in
each process. Zero unused bytes for a rejected group does not imply
zero wasted traffic.

| Library | Strategy | Full bytes | Captured min | Captured max | Captured sum |
|---|---|---|---|---|---|
| d3-array | Four | 1086236 | 1081557 / 1081557 | 1086236 / 1086236 | 8675853 / 8666495 |
| d3-array | Batch | 1086236 | 1086235 / 1081556 | 1086236 / 1086236 | 8689887 / 8680529 |
| d3-array | Trim | 815084 | 810406 / 810405 | 815084 / 815084 | 6515994 / 6515992 |
| Ramda | Batch | 1139574 | 1130524 / 1121474 | 1139574 / 1139574 | 9080392 / 9084917 |
| Ramda | Trim | 855602 | 851077 / 846552 | 855602 / 855602 | 6831241 / 6831241 |

## Verification and limits

The untimed reference records ordered exact module demand, lengths
and object IDs for every original path in each visited tree. The
runner checks the tree IDs and outcomes against the frozen reference.
Replay reconstructs the physical request sequence, verifies the
ordered request and module digests, and checks delivery, unused
objects, failures, retries and captured byte totals. A separate
calculation reproduced all 384 samples and paired comparisons.
[Tests](../../tests/contract-shrinking-graphs.test.js) cover clone
and task boundaries, recovery after a real overflow, altered evidence
and missing costs. Replay requires evidence of the oversized stdout
observed with the pinned Node version.

This is a repeated local comparison on two edit pairs with synthetic
padding. Trim can only avoid waste after it observes a costly visit.
Neither project establishes a general threshold for grouping. No
installed Hermes plugin, conflict score, scheduler or grant changed.

The next study should compare a byte limit for grouping with fixed
group counts. Obtain sizes from Git during each visit and charge
the extra metadata and parsing. Include framing in the budget,
preserve the current buffer limit and verify exact fallback if
metadata is unavailable or inconsistent.

## Reproduction

Run in Bash from the repository root with Node 22.22.2 and Git 2.43.0
on Linux x64. To replay the saved sessions without timing Git, run

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-shrinking-graphs.mjs \
  docs/development/shrinking-graphs-{forward,reverse}.json | \
  cmp - docs/development/shrinking-graphs-results.json
node --test tests/contract-batch-blobs.test.js tests/contract-shrinking-graphs.test.js
```

To reconstruct the reference and repeat the measurements, prepare the
[pinned public clones](paired-edits.md#reproduce-grading-without-a-model).
Use only trusted fixtures. A fresh VM separates state between visits
and does not sandbox arbitrary code.

```bash
set -euo pipefail
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/shrinking-graph-cases.mjs \
  "$projects" > "$out/reference.json"
cmp "$out/reference.json" docs/development/shrinking-graphs-reference.json
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-shrinking-graphs.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-shrinking-graphs.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

Times and captured output may vary. Each session digest covers the
parsed structure reserialized with `JSON.stringify`. The reference
digest covers the entire file including its final newline.
