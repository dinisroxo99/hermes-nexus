# When should a Git reader switch to path lists?

**On the original directories, Switch beat Two in 31 of 32 paired
rounds. At the two overflow boundaries it beat Recursive in all 64.**
On each original directory it used the same number of Git calls as
Recursive. Above the limits it paid for one extra call per five tasks
compared with starting directly with Two.

Switch saved 16.8–21.6% over Recursive on padded d3-array and 32.7–39.8%
on padded Ramda. It showed no repeatable gain over the strategy it
selected in either condition. Against Individual, Switch met the
predeclared threshold in five of six cases. On d3-array with 65,537
bytes, Switch won only five of eight rounds in the first process,
despite saving time overall in both. The 513-entry d3-array comparison
passed in the repeat but had missed the threshold in the initial pair.

All 1,920 timed batches in the corrected pair preserved the reference
outcomes across 86,400 contract checks. These are repeated measurements
of the same tasks. The tables use only the two processes with direct
probe counters. The [initial pair](#superseded-measurements) remains
available separately. Keep the experiment offline. A larger byte
overflow can still force individual lookups on every visit.

[Protocol](overflow-switch-protocol.md) · [Results](overflow-switch-observed-results.json) ·
[Forward observations](overflow-switch-observed-forward.json) · [Reverse observations](overflow-switch-observed-reverse.json) ·
[Measurement](../../scripts/benchmarks/measure-overflow-switch.mjs) ·
[Replay checks](../../scripts/benchmarks/check-overflow-switch.mjs)

## How the decision works

The [previous comparison](tree-policy-evaluation.md) found opposite
rankings for directories that fit and those that overflowed. We repeated
its six cases with the same five alternating pairs of edits to each
library. The two padded copies add unrelated files to cross exactly one
limit. The [switch](../../scripts/benchmarks/contract-overflow-switch.mjs)
gets no directory size or case label.

1. At the start of a task, try a recursive Git listing of the base
   directory unless this sequence already confirmed an overflow.
   Use a valid response for the first visit. The four remaining visits
   each read their own tree.
2. Reject a complete, validated listing with more than 512 entries or
   65,536 bytes. Charge the first attempt and immediately use Two for
   this task and subsequent tasks on the same base. Retain up to two
   lists of original module names under a shared 2,048-byte limit
   including their identities. Verify the revision and tree before
   reuse. Resolve those names in each visited tree. Look up any new
   imports individually.
3. Discard both the decision and the lists when the clone, project,
   base revision, base tree or directory changes. No edited tree can
   set the decision. A new five-task sequence starts empty.

The probe permits **one extra byte** to detect the boundary. All records
must pass framing, type, object ID and path validation. A truncated,
malformed or failed listing triggers individual queries on this visit
and a fresh attempt next task. A response larger than 65,537 bytes can
exhaust the transport buffer and remains inconclusive. The measured
byte case covers exactly 65,537 bytes.

The fixed comparators are Individual (one Git lookup per module),
Recursive (one listing per visit with individual fallback) and Two
(path lists from the first task). All strategies use fresh readers
per task. Each of five visits runs nine contracts in a fresh VM on
the base, the two edits and both real Git merge results. The checker
compares tree IDs, outcomes, discovered paths and ordered lookup
digests with the previous study.

## Timing

Two consecutive Node processes ran the six cases in opposite order on
Ubuntu WSL x64 with Node 22.22.2 and Git 2.43.0. Each case had an
untimed reference and one warm-up per strategy. In eight paired rounds
each strategy occupied each position twice and followed each other
strategy twice. Times include strategy selection, unsuccessful attempts,
discovery, validation, reads and execution. They exclude fixture setup,
merge construction, comparisons against the reference and reporting.

Pairs of numbers show forward / reverse processes. Times cover one
sequence of five tasks in milliseconds. Nearest-rank p95 is the
slowest of eight observations in each process.

| Project | Directory | Individual median | p95 | Recursive median | p95 | Two median | p95 | Switch median | p95 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 330.3 / 469.1 | 362.6 / 560.2 | 290.6 / 385.7 | 351.2 / 488.6 | 342.0 / 448.2 | 380.8 / 486.1 | 286.4 / 394.6 | 337.1 / 481.6 |
| d3-array | 513 entries | 361.1 / 467.6 | 402.2 / 538.2 | 452.8 / 521.5 | 486.7 / 634.3 | 354.2 / 426.4 | 378.1 / 477.8 | 344.5 / 421.7 | 400.1 / 526.5 |
| d3-array | 65,537 bytes | 391.2 / 424.4 | 463.4 / 556.6 | 455.9 / 515.0 | 541.1 / 547.6 | 373.2 / 415.9 | 445.9 / 493.3 | 389.4 / 396.8 | 439.3 / 515.3 |
| Ramda | Original | 2419.4 / 3938.9 | 2688.7 / 4134.0 | 1256.0 / 2382.6 | 1406.7 / 2743.6 | 1445.2 / 2720.7 | 1757.3 / 3218.9 | 1191.3 / 2300.4 | 1538.8 / 2700.2 |
| Ramda | 513 entries | 3041.8 / 2973.6 | 3533.5 / 3343.7 | 3287.8 / 3102.9 | 3592.8 / 3453.3 | 2108.3 / 1991.0 | 2396.7 / 2244.4 | 2065.5 / 2151.1 | 2337.7 / 2401.1 |
| Ramda | 65,537 bytes | 4063.7 / 2352.9 | 4456.0 / 2564.9 | 4241.9 / 2359.5 | 4625.0 / 2527.6 | 2922.7 / 1349.5 | 3298.9 / 1757.4 | 2775.5 / 1386.3 | 3116.4 / 1755.9 |

## Paired results

Savings equal comparator time minus Switch time. The percentage uses
the sum of comparator times in the same eight rounds. A comparison
passes only with all controls, at least seven strict wins out of eight
and positive cumulative savings in **each** process. Absolute times
differed substantially between processes. The table keeps both
observations and uses only comparisons within the same round.

| Project | Directory | Comparator | Switch wins | Median saving (ms) | Total saving (ms) | Total saving (%) | Pass |
|---|---|---|---:|---:|---:|---:|---|
| d3-array | Original | Individual | 8 / 7 | +43.7 / +64.7 | +334.8 / +548.9 | +12.6% / +14.3% | Yes |
| d3-array | Original | Recursive | 4 / 4 | +2.7 / −0.6 | +30.8 / −92.5 | +1.3% / −2.9% | No |
| d3-array | Original | Two | 8 / 7 | +47.9 / +55.7 | +373.2 / +334.5 | +13.8% / +9.3% | Yes |
| d3-array | 513 entries | Individual | 7 / 8 | +14.8 / +21.9 | +113.5 / +335.4 | +3.9% / +8.8% | Yes |
| d3-array | 513 entries | Recursive | 8 / 8 | +88.6 / +97.0 | +772.6 / +781.4 | +21.6% / +18.3% | Yes |
| d3-array | 513 entries | Two | 5 / 4 | +10.5 / −0.5 | +27.4 / −15.0 | +1.0% / −0.4% | No |
| d3-array | 65,537 bytes | Individual | 5 / 7 | +1.8 / +26.5 | +93.6 / +239.2 | +2.9% / +6.8% | No |
| d3-array | 65,537 bytes | Recursive | 8 / 8 | +71.1 / +104.4 | +633.1 / +780.8 | +16.8% / +19.1% | Yes |
| d3-array | 65,537 bytes | Two | 4 / 6 | −6.2 / +5.1 | −33.4 / +87.0 | −1.1% / +2.6% | No |
| Ramda | Original | Individual | 8 / 8 | +1193.1 / +1581.4 | +9598.1 / +12300.9 | +49.8% / +39.8% | Yes |
| Ramda | Original | Recursive | 5 / 6 | +33.0 / +75.3 | +75.1 / +538.8 | +0.8% / +2.8% | No |
| Ramda | Original | Two | 8 / 8 | +240.5 / +457.0 | +2064.9 / +3541.4 | +17.6% / +16.0% | Yes |
| Ramda | 513 entries | Individual | 8 / 8 | +1020.3 / +938.0 | +8397.4 / +7476.3 | +33.7% / +30.7% | Yes |
| Ramda | 513 entries | Recursive | 8 / 8 | +1234.9 / +1021.6 | +9446.9 / +8179.8 | +36.4% / +32.7% | Yes |
| Ramda | 513 entries | Two | 6 / 1 | +41.0 / −108.9 | +289.0 / −729.3 | +1.7% / −4.5% | No |
| Ramda | 65,537 bytes | Individual | 8 / 8 | +1289.7 / +949.6 | +10154.2 / +7551.8 | +31.1% / +39.9% | Yes |
| Ramda | 65,537 bytes | Recursive | 8 / 8 | +1485.0 / +921.8 | +11787.0 / +7513.4 | +34.4% / +39.8% | Yes |
| Ramda | 65,537 bytes | Two | 5 / 6 | +28.0 / +17.8 | +761.9 / −35.9 | +3.3% / −0.3% | No |

## Git work per sequence

The first four counts include all Git calls, including path discovery
and revision checks. The final three columns isolate Switch's listing
attempts, rejected listings and exact module queries during contract
execution. Every round in both processes had the same counts.

| Project | Directory | Individual | Recursive | Two | Switch | Attempts | Rejected | Exact |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 120 | 92 | 113 | 92 | 25 | 0 | 0 |
| d3-array | 513 entries | 120 | 145 | 113 | 114 | 26 | 1 | 3 |
| d3-array | 65,537 bytes | 120 | 145 | 113 | 114 | 26 | 1 | 3 |
| Ramda | Original | 829 | 358 | 454 | 358 | 25 | 0 | 0 |
| Ramda | 513 entries | 829 | 854 | 454 | 455 | 26 | 1 | 6 |
| Ramda | 65,537 bytes | 829 | 854 | 454 | 455 | 26 | 1 | 6 |

On the original copies the five successful base probes are part of
the 25 listings. With padding, Switch rejected one base listing and
made 25 literal path queries. Two initial discoveries supplied three
later hits. On the fifth task the new import needed individual
queries on the right edit and both merges. Ramda also needed a
dependency of that import on the same three visits.

The decision time includes probe I/O. Both are already counted in
total time. The discovery column includes path list preparation and
hit validation. All three columns show median milliseconds per sequence.

| Project | Directory | Decision | Of which probe I/O | Discovery |
|---|---|---:|---:|---:|
| d3-array | Original | 11.8 / 18.4 | 11.2 / 17.8 | 0.0 / 0.0 |
| d3-array | 513 entries | 2.8 / 3.7 | 2.3 / 3.2 | 42.6 / 55.8 |
| d3-array | 65,537 bytes | 3.3 / 3.9 | 2.5 / 3.1 | 48.2 / 51.7 |
| Ramda | Original | 16.6 / 18.7 | 14.8 / 17.2 | 0.0 / 0.0 |
| Ramda | 513 entries | 3.5 / 3.1 | 3.0 / 2.7 | 297.8 / 305.8 |
| Ramda | 65,537 bytes | 3.8 / 3.2 | 3.3 / 2.5 | 389.4 / 222.7 |

## Validation and limits

A separate Python calculation verified the session digests, case
order, position transitions, tree and lookup references, Git calls,
charged work, timing distributions and paired comparisons. Replaying
the earlier directory sessions also reproduced their report byte for
byte. The new JSON report hashes each parsed session serialized with
`JSON.stringify` without its trailing newline.

Outside timing, [a disposable repository](../../tests/helpers/probe-overflow-switch.mjs)
moved between a small directory, 513 entries, a new revision with
the same tree and a return to a previous base. A 401-entry listing
larger than the probe buffer triggered individual reads twice and no
persistent switch. A stateful module detected any reuse of an earlier
VM. [Further controls](../../tests/contract-overflow-switch.test.js)
cover clone, project and prefix changes, exact boundaries, malformed
late records, transient failures and altered accounting.

### Superseded measurements

The [initial forward](overflow-switch-forward.json) and
[initial reverse](overflow-switch-reverse.json) sessions recorded the
time and reason for each rejected probe. The [first report](overflow-switch-results.json)
inferred one extra call from the fixture condition because the rejected
reader's counters had been discarded. That pair showed 32 of 32 wins
over Two on original directories and 62 of 64 over Recursive at the
boundaries. It cannot certify the rejected call counts. Its results
are excluded from the tables above.

The second pair used the same protocol with a snapshot of the listing
and overflow counters before reader reuse or disposal. The checker
validates each snapshot and counts the rejected reader's measured
calls and failed attempts separately. It requires the snapshot to be
absent when the policy skips the probe. Tests reject the original
records, missing probes, duplicate charges and altered counters.
All observations remain available, including comparisons that missed
the threshold.

Two initial mock tests failed because their fixtures omitted the root
used by the lookup digest. Supplying the root fixed the tests. The
fixture correction did not change the timed code. None of the four
processes reported a failed batch.

The next test should cover byte overflows well beyond the single
detection byte. Compare bounded confirmation with the current fallback,
including its cost on small graphs. Keep incomplete responses and
transient failures inconclusive.

## Reproduction

Prepare [the public clones](paired-edits.md#reproduce-grading-without-a-model).
Use only trusted, pinned fixtures. Run from the repository root in Bash.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-overflow-switch.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-overflow-switch.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-overflow-switch.test.js tests/contract-tree-policy.test.js
```

To verify the published observations without repeating timings, run

```bash
node scripts/benchmarks/check-overflow-switch.mjs \
  docs/development/overflow-switch-observed-{forward,reverse}.json | \
  cmp - docs/development/overflow-switch-observed-results.json
```

The tests replay stored observations and build a disposable Git fixture.
New timings will vary. The comparison covers two libraries on local
storage with warm filesystem caches. The directory padding is synthetic.
No timing here measures a live Hermes worker or production service.
