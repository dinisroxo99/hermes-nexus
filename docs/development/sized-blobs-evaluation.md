# Sizing Git blob groups from live tree listings

**At 132 KiB of padding per file, Sized avoided all batch overflows
and beat Batch in 32 of 32 paired rounds.** Across both processes
it saved 17.9–19.2% on d3-array and 54.3–57.6% on Ramda. Per task,
Git invocations fell from 24 to 18 and from 56 to 17 respectively.
Both primary comparisons passed.

The benefit depended on the workload. Where fixed groups already fit,
Sized showed no repeatable advantage over Batch. On d3-array at 132 KiB
it also missed the threshold against individual reads. On Ramda at that
size it discarded 293,722 bytes per task from valid replies, more than
twice the 143,735 bytes discarded by groups of four.

All 17,280 timed contract outcomes matched, including 2,304 negative
results. Separately, 18 trials with faulty metadata matched all 810
outcomes. The study leaves the installed Hermes plugin unchanged.

[Protocol](sized-blobs-protocol.md) · [Frozen cases](shrinking-graphs-reference.json) ·
[Report](sized-blobs-results.json) · [Forward](sized-blobs-forward.json) ·
[Reverse](sized-blobs-reverse.json) · [Fault controls](sized-blobs-controls.json) ·
[Runner](../../scripts/benchmarks/measure-sized-blobs.mjs) ·
[Replay](../../scripts/benchmarks/check-sized-blobs.mjs)

## What changes during a visit

The [earlier study](shrinking-graphs-evaluation.md) showed that
limiting a group to four objects could still exceed 256 KiB. We kept
its two edit pairs, original path lists and three sizes. The d3-array
edit removes an import in leastIndex and reduces demand from three
modules to two. The Ramda edit replaces the sum import in mean and
reduces demand from 18 modules to four. Each other branch deliberately
breaks a contract. Both actual Git merge directions produce the same
clean tree. The dropped modules stay in Git.

- **Single** reads objects individually.
- **Four** and **Batch** group up to four and 24 objects respectively.
- **Sized** requests lengths with `git ls-tree -lz` on every visit.
  It uses the same five listing calls per task as the other readers.

The [planner](../../scripts/benchmarks/contract-sized-blobs.mjs)
checks the full literal listing before projecting it to the ordinary
module entries. It excludes already delivered objects within this
clone and task. In Git order, it fills each group until the next object
would exceed 24 members or 262,144 reply bytes. Each record costs its
payload length, 48 fixed bytes and the decimal digits of the length.
The charge includes the SHA-1 ID, type, spaces and both line feeds.
Singletons use the existing bounded individual read. Only a group
with a demanded member is requested. Pending content has its own
256 KiB cap.

The [transport](../../scripts/benchmarks/contract-batch-blobs.mjs)
validates every returned ID, type, delimiter, payload length, text
and digest. For Sized it also checks each payload against the tree
listing before releasing any group member. The reader retries demanded
members individually after rejection. A missing or malformed listing
forces exact path resolution and individual reads. Unused prefetched
objects expire at the end of the visit. Each task has a new reader
and each visit has a fresh VM.

## Timings and comparisons

We ran two consecutive processes in opposite case order under WSL on
Linux x64 with Git 2.43.0 and Node 22.22.2. Each case had one warm-up
per strategy followed by eight paired rounds. Each strategy occupied
every position twice, and each ordered adjacent pair occurred twice.
Each task runs nine checks on the base, both edits and both merges.
Each size is the number of KiB of inert comments added to each of two
original modules. Zero uses the original revision without padding.

Times include all execution reads, subprocess startup, listing metadata,
group selection, validation, retries, contract checks and disposal.
They exclude fixture creation, original path discovery, Git merge
construction, reference grading and report generation. Operating
system caches were left alone. No model was needed for these Git and
VM checks.

Times show forward / reverse in milliseconds. Nearest-rank p95 is
the largest of eight samples in a process.

| Library | KiB | Single median | p95 | Four median | p95 | Batch median | p95 | Sized median | p95 |
|---|---|---|---|---|---|---|---|---|---|
| d3-array | 0 | 61.8 / 72.3 | 76.1 / 87.0 | 54.9 / 59.6 | 61.1 / 76.6 | 52.1 / 61.5 | 56.0 / 77.0 | 51.1 / 61.3 | 59.3 / 81.2 |
| d3-array | 96 | 81.7 / 79.5 | 92.5 / 85.8 | 65.2 / 68.6 | 70.1 / 85.8 | 59.9 / 66.6 | 69.5 / 76.0 | 65.7 / 67.3 | 81.8 / 89.6 |
| d3-array | 132 | 79.3 / 79.7 | 97.1 / 81.5 | 95.5 / 95.8 | 117.8 / 115.2 | 91.9 / 94.9 | 105.5 / 108.6 | 76.7 / 76.2 | 84.7 / 84.3 |
| Ramda | 0 | 146.4 / 165.1 | 161.4 / 180.5 | 84.9 / 106.7 | 93.3 / 121.7 | 60.9 / 75.3 | 64.4 / 102.2 | 60.3 / 72.6 | 66.7 / 79.0 |
| Ramda | 96 | 157.9 / 160.3 | 171.0 / 184.9 | 100.2 / 93.8 | 142.7 / 126.9 | 71.6 / 69.9 | 96.9 / 99.9 | 70.9 / 72.5 | 82.6 / 91.0 |
| Ramda | 132 | 167.3 / 156.0 | 181.0 / 211.3 | 103.1 / 94.3 | 113.8 / 110.2 | 183.0 / 169.2 | 205.5 / 215.2 | 84.0 / 71.5 | 95.0 / 79.9 |

Savings subtract Sized from the comparator. Percentages divide the
cumulative saving by the comparator's total. Each comparison requires
all controls, at least seven strict wins and positive cumulative savings
in **each** process for that case. The primary rows compare Sized
against Batch at 132 KiB.

| Library | KiB | Comparator | Wins / 8 | Median paired saving | Cumulative saving | Saved | Pass |
|---|---|---|---|---|---|---|---|
| d3-array | 0 | Batch | 5 / 6 | +0.8 / +1.2 | +1.2 / −1.3 | +0.3% / −0.3% | No |
| d3-array | 0 | Four | 6 / 3 | +1.4 / −1.2 | +21.4 / +8.3 | +4.9% / +1.6% | No |
| d3-array | 0 | Single | 8 / 7 | +13.8 / +11.5 | +109.1 / +84.2 | +20.9% / +14.3% | Yes |
| d3-array | 96 | Batch | 1 / 4 | −3.6 / +0.1 | −52.4 / −11.5 | −10.9% / −2.1% | No |
| d3-array | 96 | Four | 3 / 6 | −1.2 / +2.2 | −31.7 / +18.4 | −6.3% / +3.2% | No |
| d3-array | 96 | Single | 7 / 7 | +9.1 / +13.7 | +112.7 / +83.5 | +17.5% / +13.0% | Yes |
| d3-array | 132 | Batch | 8 / 8 | +16.2 / +17.9 | +133.2 / +145.6 | +17.9% / +19.2% | Yes |
| d3-array | 132 | Four | 8 / 8 | +18.9 / +21.6 | +163.9 / +183.0 | +21.2% / +23.0% | Yes |
| d3-array | 132 | Single | 6 / 5 | +3.0 / +0.3 | +49.5 / +4.5 | +7.5% / +0.7% | No |
| Ramda | 0 | Batch | 5 / 6 | +3.0 / +4.2 | −1.3 / +43.5 | −0.3% / +7.0% | No |
| Ramda | 0 | Four | 8 / 8 | +25.5 / +38.4 | +198.5 / +295.9 | +29.0% / +34.0% | Yes |
| Ramda | 0 | Single | 8 / 8 | +86.5 / +91.1 | +695.0 / +743.1 | +58.8% / +56.4% | Yes |
| Ramda | 96 | Batch | 3 / 3 | −1.9 / −2.0 | +18.9 / −15.6 | +3.1% / −2.7% | No |
| Ramda | 96 | Four | 8 / 8 | +32.1 / +19.9 | +253.6 / +178.9 | +30.4% / +22.8% | Yes |
| Ramda | 96 | Single | 8 / 8 | +83.9 / +89.5 | +674.0 / +710.1 | +53.7% / +54.0% | Yes |
| Ramda | 132 | Batch | 8 / 8 | +102.1 / +92.4 | +811.8 / +791.2 | +54.3% / +57.6% | Yes |
| Ramda | 132 | Four | 8 / 8 | +18.8 / +18.3 | +153.3 / +175.7 | +18.3% / +23.2% | Yes |
| Ramda | 132 | Single | 8 / 8 | +83.9 / +82.2 | +651.2 / +709.5 | +48.8% / +55.0% | Yes |

## Listing overhead

The size field added eight bytes per path on these revisions, or 120
bytes per d3-array task and 720 bytes per Ramda task. Listing time
includes Git execution, parsing in the transport and planning. It is
already included in total time. The table shows the time spent on all
five listings. We did not isolate the cost of producing the new field.
The final two columns give the number of splits due to size and the
largest planned batch response in bytes. Every actual Sized batch
matched its planned byte count.

| Library | KiB | Batch list bytes | Sized list bytes | Batch median | p95 | Sized median | p95 | Splits | Largest reply |
|---|---|---|---|---|---|---|---|---|---|
| d3-array | 0 | 1050 | 1170 | 12.6 / 16.4 | 12.9 / 20.0 | 12.0 / 17.2 | 14.9 / 19.9 | 0 | 1401 |
| d3-array | 96 | 1050 | 1170 | 12.5 / 16.2 | 14.3 / 18.8 | 13.4 / 15.8 | 18.5 / 21.9 | 0 | 198013 |
| d3-array | 132 | 1050 | 1170 | 13.7 / 14.6 | 16.1 / 17.7 | 13.7 / 15.1 | 16.3 / 16.2 | 4 | 135939 |
| Ramda | 0 | 6980 | 7700 | 15.0 / 16.2 | 15.9 / 34.7 | 15.3 / 15.9 | 17.0 / 18.6 | 0 | 14906 |
| Ramda | 96 | 6980 | 7700 | 15.6 / 14.0 | 19.4 / 21.1 | 16.0 / 15.3 | 18.4 / 19.9 | 0 | 211518 |
| Ramda | 132 | 6980 | 7700 | 15.1 / 13.1 | 16.9 / 16.5 | 16.5 / 14.4 | 17.3 / 16.5 | 4 | 149598 |

## Physical calls and bytes

The counts are per task. Total calls include five tree listings,
three tree resolutions, two merge index checks and the blob processes.
Retries are included in individual reads. Unused bytes count unconsumed
content from valid batches. Input counts the IDs and delimiters on
batch stdin. Accepted output includes framing and unused data.
Individual output is raw source. The last column alone sums captured
stdout from rejected processes across each set of eight rounds. A
rejected response can still incur substantial I/O.

| Library | KiB | Strategy | Git calls | Batches | Individual | Rejected | Retries | Unused bytes | Input | Accepted output | Individual output | Rejected output / 8 rounds |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| d3-array | 0 | Single | 20 | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 4592 | 0 |
| d3-array | 0 | Four | 15 | 4 | 1 | 0 | 0 | 254 | 451 | 4868 | 539 | 0 |
| d3-array | 0 | Batch | 15 | 4 | 1 | 0 | 0 | 254 | 451 | 4868 | 539 | 0 |
| d3-array | 0 | Sized | 15 | 4 | 1 | 0 | 0 | 254 | 451 | 4868 | 539 | 0 |
| d3-array | 96 | Single | 20 | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 594416 | 0 |
| d3-array | 96 | Four | 15 | 4 | 1 | 0 | 0 | 196862 | 451 | 791316 | 539 | 0 |
| d3-array | 96 | Batch | 15 | 4 | 1 | 0 | 0 | 196862 | 451 | 791316 | 539 | 0 |
| d3-array | 96 | Sized | 15 | 4 | 1 | 0 | 0 | 196862 | 451 | 791316 | 539 | 0 |
| d3-array | 132 | Single | 20 | 0 | 10 | 0 | 0 | 0 | 0 | 0 | 815600 | 0 |
| d3-array | 132 | Four | 24 | 4 | 10 | 4 | 9 | 0 | 451 | 0 | 815600 | 8685210 / 8685208 |
| d3-array | 132 | Batch | 24 | 4 | 10 | 4 | 9 | 0 | 451 | 0 | 815600 | 8675853 / 8680531 |
| d3-array | 132 | Sized | 18 | 3 | 5 | 0 | 0 | 135295 | 246 | 407673 | 543537 | 0 |
| Ramda | 0 | Single | 52 | 0 | 42 | 0 | 0 | 0 | 0 | 0 | 30955 | 0 |
| Ramda | 0 | Four | 25 | 14 | 1 | 0 | 0 | 8567 | 2091 | 41606 | 530 | 0 |
| Ramda | 0 | Batch | 15 | 4 | 1 | 0 | 0 | 24242 | 2829 | 58206 | 530 | 0 |
| Ramda | 0 | Sized | 15 | 4 | 1 | 0 | 0 | 24242 | 2829 | 58206 | 530 | 0 |
| Ramda | 96 | Single | 52 | 0 | 42 | 0 | 0 | 0 | 0 | 0 | 424171 | 0 |
| Ramda | 96 | Four | 25 | 14 | 1 | 0 | 0 | 106871 | 2091 | 533136 | 530 | 0 |
| Ramda | 96 | Batch | 15 | 4 | 1 | 0 | 0 | 417458 | 2829 | 844654 | 530 | 0 |
| Ramda | 96 | Sized | 15 | 4 | 1 | 0 | 0 | 417458 | 2829 | 844654 | 530 | 0 |
| Ramda | 132 | Single | 52 | 0 | 42 | 0 | 0 | 0 | 0 | 0 | 571627 | 0 |
| Ramda | 132 | Four | 25 | 14 | 1 | 0 | 0 | 143735 | 2091 | 717461 | 530 | 0 |
| Ramda | 132 | Batch | 56 | 4 | 42 | 4 | 41 | 0 | 2829 | 0 | 571627 | 9084917 / 9093966 |
| Ramda | 132 | Sized | 17 | 4 | 3 | 0 | 0 | 293722 | 2665 | 596974 | 271722 | 0 |

Batch triggered 128 real buffer failures and Four triggered 64.
Together they required 944 individual retries. No Sized process
exhausted the output buffer. At 132 KiB it requested groups of two
on d3-array. On Ramda it requested groups of 17 or 14 and read
singletons separately.

## Verification and limits

The independent reference records object IDs and lengths on every
tree, demand order and all contract results. Replay starts with the
maximum count and shortens each prefix until its framed reply fits.
It checks the actual ordered request and module digests, byte counts,
call totals, errors, unused payload and timing evidence. A separate
calculation reproduced all 384 measured tasks and paired comparisons.

The [fault probe](../../scripts/benchmarks/probe-sized-blobs.mjs)
omitted one listing record, replaced sizes with invalid text or
inflated sizes by one byte. It ran each fault on all six cases while
preserving real object replies and contracts. Incomplete and malformed
listings triggered 360 exact path lookups. The inflated lengths caused
23 group rejections and no rejected content was served.
[Regression tests](../../tests/contract-sized-blobs.test.js) also
exercise the exact reply limit, a one-byte excess, duplicate records,
inconsistent lengths, the pending-content cap and clone isolation.

The results cover two repeated edit pairs on one local environment
with trusted, pinned repositories. Sizes help avoid output overflow.
They do not identify which imports a future edit will use. A large
unused object can dominate the traffic even in a valid reply.

Next, compare Sized with a variant that reads large objects individually
only on demand while grouping small objects. Include both shrinking and
unchanged graphs to quantify the cost when every large object is needed.
Keep the experiment offline.

## Reproduction

Run in Bash from the repository root with Node 22.22.2 and Git 2.43.0
on Linux x64. To replay the saved sessions without timing Git, run

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-sized-blobs.mjs \
  docs/development/sized-blobs-{forward,reverse}.json | \
  cmp - docs/development/sized-blobs-results.json
node --test tests/contract-shrinking-graphs.test.js tests/contract-sized-blobs.test.js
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
node --experimental-vm-modules scripts/benchmarks/probe-sized-blobs.mjs \
  "$projects" | cmp - docs/development/sized-blobs-controls.json
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-sized-blobs.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-sized-blobs.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

Times and captured output may vary. Each session digest covers the
parsed structure reserialized with `JSON.stringify`. The reference and
control digests include the final newline of each respective file.
