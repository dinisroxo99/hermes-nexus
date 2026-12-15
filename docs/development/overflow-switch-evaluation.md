# When should a Git reader switch to path lists?

**On the original directories, Switch beat Two in all 32 paired
rounds. At the two overflow boundaries it beat Recursive in 62 of 64.**
On each original directory it used the same number of Git calls as
Recursive. Above the limits it paid for one extra call per five tasks
compared with starting directly with Two.

Switch saved 13.6–21.8% over Recursive on padded d3-array and 31.9–40.6%
on padded Ramda. It showed no repeatable gain over the strategy it
selected in either condition. Against Individual, Switch met the
predeclared threshold in every Ramda case and only the original
d3-array case. On d3-array with 513 entries it saved 2.6% in the
first process and cost 1.6% more in the second.

All 1,920 timed batches preserved the reference outcomes across 86,400
contract checks. These are repeated measurements of the same tasks.
Keep the experiment offline. The benefit depends on the number of
modules read, and a larger byte overflow can still force individual
lookups on every visit.

[Protocol](overflow-switch-protocol.md) · [Results](overflow-switch-results.json) ·
[Forward observations](overflow-switch-forward.json) · [Reverse observations](overflow-switch-reverse.json) ·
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
| d3-array | Original | 339.7 / 471.5 | 443.3 / 515.1 | 286.7 / 427.7 | 322.4 / 469.1 | 326.7 / 467.2 | 402.1 / 509.8 | 291.9 / 397.9 | 325.1 / 465.9 |
| d3-array | 513 entries | 361.5 / 438.8 | 452.8 / 526.1 | 438.8 / 515.4 | 580.6 / 579.6 | 354.2 / 428.0 | 430.0 / 450.5 | 356.5 / 456.3 | 386.6 / 520.0 |
| d3-array | 65,537 bytes | 383.6 / 425.5 | 487.7 / 482.6 | 442.7 / 488.1 | 501.2 / 539.2 | 370.9 / 385.7 | 406.3 / 426.3 | 371.0 / 398.4 | 482.1 / 454.7 |
| Ramda | Original | 2417.9 / 3795.9 | 2667.5 / 4167.4 | 1226.4 / 2409.2 | 1513.7 / 2541.9 | 1429.2 / 2679.3 | 1648.3 / 3048.3 | 1217.5 / 2333.0 | 1341.6 / 2545.5 |
| Ramda | 513 entries | 3078.3 / 3163.8 | 3462.5 / 3346.3 | 3245.1 / 3046.8 | 3483.7 / 3344.1 | 2184.6 / 1985.8 | 2455.8 / 2474.1 | 2050.5 / 2045.4 | 2610.2 / 2266.1 |
| Ramda | 65,537 bytes | 4090.8 / 2279.7 | 4585.1 / 2504.6 | 4279.6 / 2442.5 | 4543.2 / 2695.2 | 2980.4 / 1473.6 | 3134.2 / 1855.7 | 2934.3 / 1419.8 | 3293.5 / 1774.2 |

## Paired results

Savings equal comparator time minus Switch time. The percentage uses
the sum of comparator times in the same eight rounds. A comparison
passes only with all controls, at least seven strict wins out of eight
and positive cumulative savings in **each** process. Absolute times
differed substantially between processes. The table keeps both
observations and uses only comparisons within the same round.

| Project | Directory | Comparator | Switch wins | Median saving (ms) | Total saving (ms) | Total saving (%) | Pass |
|---|---|---|---:|---:|---:|---:|---|
| d3-array | Original | Individual | 8 / 7 | +50.5 / +71.7 | +530.9 / +558.4 | +18.6% / +14.8% | Yes |
| d3-array | Original | Recursive | 2 / 5 | −3.6 / +22.3 | −15.7 / +182.4 | −0.7% / +5.4% | No |
| d3-array | Original | Two | 8 / 8 | +43.8 / +59.6 | +400.5 / +539.8 | +14.7% / +14.4% | Yes |
| d3-array | 513 entries | Individual | 5 / 3 | +2.8 / −16.6 | +76.8 / −58.5 | +2.6% / −1.6% | No |
| d3-array | 513 entries | Recursive | 8 / 7 | +86.4 / +80.2 | +798.3 / +571.7 | +21.8% / +13.7% | Yes |
| d3-array | 513 entries | Two | 4 / 2 | +1.0 / −21.2 | +94.5 / −191.4 | +3.2% / −5.6% | No |
| d3-array | 65,537 bytes | Individual | 6 / 6 | +11.6 / +20.3 | +62.6 / +218.9 | +2.0% / +6.3% | No |
| d3-array | 65,537 bytes | Recursive | 7 / 8 | +72.4 / +91.8 | +491.2 / +716.4 | +13.6% / +18.1% | Yes |
| d3-array | 65,537 bytes | Two | 4 / 3 | −1.1 / −24.4 | −130.1 / −115.5 | −4.4% / −3.7% | No |
| Ramda | Original | Individual | 8 / 8 | +1251.9 / +1498.2 | +9883.8 / +11879.3 | +50.7% / +38.9% | Yes |
| Ramda | Original | Recursive | 4 / 5 | +29.7 / +11.5 | +282.4 / +181.4 | +2.9% / +1.0% | No |
| Ramda | Original | Two | 8 / 8 | +229.5 / +348.6 | +1891.8 / +2799.2 | +16.4% / +13.1% | Yes |
| Ramda | 513 entries | Individual | 8 / 8 | +999.1 / +1045.4 | +8095.5 / +8256.7 | +32.1% / +33.6% | Yes |
| Ramda | 513 entries | Recursive | 8 / 8 | +1099.9 / +1091.4 | +8662.0 / +8618.1 | +33.6% / +34.6% | Yes |
| Ramda | 513 entries | Two | 5 / 5 | +87.1 / +38.8 | −8.7 / +231.0 | −0.1% / +1.4% | No |
| Ramda | 65,537 bytes | Individual | 8 / 8 | +1209.7 / +869.9 | +9770.2 / +6815.7 | +29.4% / +37.1% | Yes |
| Ramda | 65,537 bytes | Recursive | 8 / 8 | +1380.2 / +1003.9 | +11004.1 / +7878.0 | +31.9% / +40.6% | Yes |
| Ramda | 65,537 bytes | Two | 5 / 5 | +16.8 / +41.9 | +55.8 / +114.3 | +0.2% / +1.0% | No |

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
| d3-array | Original | 11.8 / 18.0 | 11.3 / 16.4 | 0.0 / 0.0 |
| d3-array | 513 entries | 2.7 / 3.6 | 2.3 / 3.1 | 44.6 / 57.3 |
| d3-array | 65,537 bytes | 3.0 / 3.4 | 2.5 / 3.0 | 47.4 / 50.5 |
| Ramda | Original | 17.2 / 18.3 | 15.7 / 16.8 | 0.0 / 0.0 |
| Ramda | 513 entries | 3.5 / 3.5 | 3.0 / 2.9 | 314.6 / 295.3 |
| Ramda | 65,537 bytes | 3.6 / 3.3 | 3.0 / 2.7 | 381.8 / 231.2 |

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

Two initial mock tests failed because their fixtures omitted the root
used by the lookup digest. Supplying the root fixed the tests. The
timed code and observations were unchanged. Neither timed process
reported a failed batch.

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
  docs/development/overflow-switch-{forward,reverse}.json | \
  cmp - docs/development/overflow-switch-results.json
```

The tests replay stored observations and build a disposable Git fixture.
New timings will vary. The comparison covers two libraries on local
storage with warm filesystem caches. The directory padding is synthetic.
No timing here measures a live Hermes worker or production service.
