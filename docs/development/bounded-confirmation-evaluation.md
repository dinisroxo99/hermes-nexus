# How far does a larger Git probe help?

**At 73,728 bytes, Wide beat Switch in 31 of 32 paired rounds.**
For five tasks the number of rejected listings fell from 25 to one.
Wide saved 18.0–19.5% on d3-array and 33.2–37.0% on Ramda relative
to Switch. Both projects passed the primary comparison in both processes.

**One byte more removed that advantage.** At 73,729 bytes both readers
rejected all 25 listings. Wide lost all 16 rounds to Individual on
d3-array and all 16 to Two on Ramda. On the original directories Wide
used exactly the same Git calls as Switch, with no repeatable speedup.
The larger buffer moves the failure boundary. Keep this experiment
offline and investigate the cost of retrying within a task.

All 1,920 timed batches matched the references across 86,400 contract
checks. These are repeated measurements of the same edits on two
libraries with synthetic padding.

[Protocol](bounded-confirmation-protocol.md) · [Frozen references](bounded-confirmation-reference.json) ·
[Report](bounded-confirmation-results.json) · [Forward](bounded-confirmation-forward.json) ·
[Reverse](bounded-confirmation-reverse.json) · [Measurement](../../scripts/benchmarks/measure-bounded-confirmation.mjs) ·
[Replay checks](../../scripts/benchmarks/check-bounded-confirmation.mjs)

## Why these cases

The [previous switch](overflow-switch-evaluation.md) could confirm an
overflow at 65,537 bytes. A larger response could exhaust its buffer.
The experiment changes the transport budget for the first base listing
of a task. Wide allows 72 KiB in one Git call. The extra bytes can only
confirm overflow. The reader still admits at most 512 entries and
65,536 bytes.

We used the [same five alternating edits](alternating-path-evaluation.md)
on each library's original commit and two separately padded copies.
Longer unrelated filenames isolate the byte limit. One filename grows
by one byte between the two padded directories. The two projects
exercise different amounts of work per listing.

| Library | Original entries / bytes | Padded entries | Padded sizes (bytes) | Original modules per task |
|---|---:|---:|---:|---:|
| d3-array | 61 / 4,144 | 286 | 73,728 and 73,729 | 2 |
| Ramda | 358 / 26,368 | 511 | 73,728 and 73,729 | 18 or 22 |

The [fixture generator](../../scripts/benchmarks/bounded-confirmation-cases.mjs)
prepared independent clones for the single edit pair and the full
sequence before timing. Exact reads supplied the ordered lookup digests.
For every padded visit the oracle verified the Git tree hashes, removed
only the known padding subtree in memory and reproduced the original
tree ID. The checker verifies the pinned reference digest, tree IDs,
edits, module graphs, contract outcomes and ordered lookups.

## Four strategies

- **Individual** queries Git for each module.
- **Two** discovers original paths and retains up to two lists under
  one 2,048-byte limit including their identities.
- **Switch** probes with a 65,537-byte buffer.
- **Wide** probes with a 73,728-byte buffer.

Both adaptive readers reuse an acceptable first listing for the base
visit. A complete, validated oversized reply switches to Two immediately
for the rest of the sequence on that base. A failed, incomplete or
malformed reply forces exact lookups on that visit and leaves the next
task free to probe again. The decision and lists are discarded when
the clone, project, revision, base tree or directory changes. Exact
queries cover new imports absent from candidate lists.

Each task gets a fresh reader. All five visits use independent VMs
and all nine contracts on the original, the two edits and both real
merge results. No source bytes or verdicts cross task boundaries.
This is an offline Git experiment. It does not invoke a model or
change the installed plugin, scheduling or production settings.

## Timing

Two consecutive Node processes ran the six cases in opposite order on
Ubuntu WSL x64 with Node 22.22.2 and Git 2.43.0. Each case had an
untimed reference and one warm-up per strategy. In eight paired rounds
each strategy occupied each position twice and followed each other
strategy twice. Times cover five tasks, including the first probe,
unsuccessful calls, discovery, validation, reads and execution. They
exclude fixture construction, real merges, reference grading and
reporting. Values show forward / reverse in milliseconds. Nearest-rank
p95 is the slowest of eight observations in each process.

| Library | Bytes | Individual median | p95 | Two median | p95 | Switch median | p95 | Wide median | p95 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 344.6 / 538.4 | 383.1 / 616.0 | 322.4 / 511.8 | 369.2 / 549.7 | 294.4 / 447.7 | 324.9 / 488.4 | 297.2 / 424.2 | 374.4 / 512.1 |
| d3-array | 73,728 | 384.3 / 486.1 | 457.2 / 562.9 | 361.8 / 475.5 | 407.6 / 484.6 | 437.0 / 587.6 | 481.1 / 643.0 | 351.0 / 461.7 | 441.1 / 499.3 |
| d3-array | 73,729 | 383.8 / 445.4 | 416.4 / 519.2 | 402.2 / 429.3 | 473.0 / 471.6 | 488.7 / 531.5 | 540.3 / 564.4 | 463.9 / 578.1 | 501.8 / 741.1 |
| Ramda | Original | 2399.7 / 4042.2 | 2656.7 / 4409.4 | 1433.5 / 3010.7 | 1833.9 / 3208.7 | 1271.3 / 2541.7 | 1384.8 / 2967.7 | 1261.5 / 2577.2 | 1389.2 / 2900.0 |
| Ramda | 73,728 | 3365.3 / 3314.8 | 3875.7 / 3505.6 | 2434.9 / 2242.2 | 2579.3 / 2593.8 | 3709.3 / 3480.0 | 4289.8 / 3652.6 | 2207.8 / 2293.7 | 2662.0 / 2405.0 |
| Ramda | 73,729 | 4595.3 / 2533.4 | 4811.6 / 2984.4 | 3152.8 / 1610.8 | 3525.4 / 1985.4 | 4536.9 / 2552.4 | 5022.5 / 3222.3 | 4535.5 / 2683.7 | 5131.9 / 3001.6 |

## Paired savings

Each difference is comparator time minus Wide time in the same round.
The percentage divides cumulative savings by cumulative comparator
time. A comparison passes only when all checks hold and Wide wins at
least seven of eight rounds with positive total savings in each
process. Times varied between processes, so the two remain separate.
A positive percentage below 0.05% rounds to +0.0%.

| Library | Bytes | Comparator | Wide wins | Median saving (ms) | Total saving (ms) | Total saving (%) | Pass |
|---|---|---|---:|---:|---:|---:|---|
| d3-array | Original | Switch | 4 / 5 | +5.7 / +39.1 | −58.1 / +121.2 | −2.4% / +3.4% | No |
| d3-array | Original | Individual | 7 / 8 | +56.8 / +102.3 | +365.6 / +912.3 | +13.1% / +21.0% | Yes |
| d3-array | Original | Two | 5 / 7 | +24.6 / +97.4 | +197.4 / +670.1 | +7.5% / +16.3% | No |
| d3-array | 73,728 | Switch | 7 / 8 | +81.2 / +125.9 | +637.8 / +910.9 | +18.0% / +19.5% | Yes |
| d3-array | 73,728 | Individual | 7 / 5 | +33.7 / +12.9 | +274.8 / +277.8 | +8.7% / +6.9% | No |
| d3-array | 73,728 | Two | 7 / 5 | +5.0 / +13.0 | +57.6 / +34.2 | +2.0% / +0.9% | No |
| d3-array | 73,729 | Switch | 6 / 1 | +10.5 / −44.0 | +128.2 / −546.9 | +3.3% / −12.8% | No |
| d3-array | 73,729 | Individual | 0 / 0 | −79.2 / −113.0 | −673.1 / −1195.9 | −21.8% / −33.0% | No |
| d3-array | 73,729 | Two | 1 / 0 | −71.2 / −143.8 | −489.5 / −1341.4 | −15.0% / −38.6% | No |
| Ramda | Original | Switch | 6 / 2 | +39.7 / −48.3 | +301.1 / −274.3 | +3.0% / −1.3% | No |
| Ramda | Original | Individual | 8 / 8 | +1232.4 / +1513.3 | +9537.8 / +12135.3 | +49.5% / +37.0% | Yes |
| Ramda | Original | Two | 8 / 8 | +237.2 / +356.6 | +2209.1 / +2971.8 | +18.5% / +12.6% | Yes |
| Ramda | 73,728 | Switch | 8 / 8 | +1175.5 / +1136.6 | +10584.2 / +9124.2 | +37.0% / +33.2% | Yes |
| Ramda | 73,728 | Individual | 8 / 8 | +1153.3 / +1053.5 | +8938.0 / +8340.0 | +33.1% / +31.2% | Yes |
| Ramda | 73,728 | Two | 2 / 4 | −75.6 / −30.1 | +24.0 / −273.1 | +0.1% / −1.5% | No |
| Ramda | 73,729 | Switch | 5 / 3 | +57.3 / −17.1 | +254.5 / +6.6 | +0.7% / +0.0% | No |
| Ramda | 73,729 | Individual | 5 / 3 | +37.3 / −210.6 | −111.4 / −966.8 | −0.3% / −4.7% | No |
| Ramda | 73,729 | Two | 0 / 0 | −1368.8 / −1092.3 | −11251.6 / −8765.3 | −44.6% / −69.6% | No |

## Git work per sequence

The first four counts cover every Git call, including discovery and
revision checks. The final three columns isolate rejected listings
and Wide's exact module lookups during contract execution. Counts were
constant across all rounds and both processes.

| Library | Bytes | Individual | Two | Switch | Wide | Switch rejected | Wide rejected | Wide exact |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 120 | 113 | 92 | 92 | 0 | 0 | 0 |
| d3-array | 73,728 | 120 | 113 | 145 | 114 | 25 | 1 | 3 |
| d3-array | 73,729 | 120 | 113 | 145 | 145 | 25 | 25 | 53 |
| Ramda | Original | 829 | 454 | 358 | 358 | 0 | 0 | 0 |
| Ramda | 73,728 | 829 | 454 | 854 | 455 | 25 | 1 | 6 |
| Ramda | 73,729 | 829 | 454 | 854 | 854 | 25 | 25 | 496 |

At 73,728 bytes Wide paid for one rejected listing, then made 25
literal path queries. Two initial discoveries supplied three later
hits. New imports on the fifth task caused the three or six remaining
exact lookups. Compared with Two, Wide always paid for one additional
Git call and showed no repeatable improvement in this condition.

At 73,729 bytes one base attempt per task exhausted the buffer and
four subsequent visits also failed to obtain a usable listing.
Individual therefore saved 25 calls per sequence on both libraries.
At this size Wide took 21.8–33.0% longer than Individual on d3-array
and 44.6–69.6% longer than Two on Ramda.

## What the probes returned

The reader records the transport budget, length of each complete
response or failure category, and listing and overflow counters
before discarding or reusing the reader. Complete bytes sum only
successfully returned base responses. Zero means no complete reply.
The harness does not measure bytes transferred before interruption.
Decision time includes probe I/O. Discovery includes path preparation
and hit validation. All three are median milliseconds per sequence.

| Library | Bytes | Strategy | Base probes | Interrupted | Complete bytes | Decision | Of which probe I/O | Discovery |
|---|---|---|---:|---:|---:|---:|---:|---:|
| d3-array | Original | Switch | 5 | 0 | 20720 | 12.8 / 19.2 | 12.3 / 18.6 | 0.0 / 0.0 |
| d3-array | Original | Wide | 5 | 0 | 20720 | 12.4 / 18.0 | 11.9 / 17.4 | 0.0 / 0.0 |
| d3-array | 73,728 | Switch | 5 | 5 | 0 | 13.4 / 19.2 | 13.2 / 18.9 | 0.0 / 0.0 |
| d3-array | 73,728 | Wide | 1 | 0 | 73728 | 3.0 / 4.4 | 2.3 / 4.0 | 44.0 / 62.6 |
| d3-array | 73,729 | Switch | 5 | 5 | 0 | 14.6 / 17.9 | 14.4 / 17.7 | 0.0 / 0.0 |
| d3-array | 73,729 | Wide | 5 | 5 | 0 | 14.1 / 19.3 | 13.9 / 19.1 | 0.0 / 0.0 |
| Ramda | Original | Switch | 5 | 0 | 131840 | 17.8 / 20.6 | 16.3 / 18.0 | 0.0 / 0.0 |
| Ramda | Original | Wide | 5 | 0 | 131840 | 17.8 / 19.2 | 15.6 / 17.7 | 0.0 / 0.0 |
| Ramda | 73,728 | Switch | 5 | 5 | 0 | 16.9 / 16.4 | 16.6 / 16.1 | 0.0 / 0.0 |
| Ramda | 73,728 | Wide | 1 | 0 | 73728 | 3.8 / 4.2 | 3.3 / 3.6 | 341.1 / 332.3 |
| Ramda | 73,729 | Switch | 5 | 5 | 0 | 20.6 / 16.1 | 20.4 / 15.9 | 0.0 / 0.0 |
| Ramda | 73,729 | Wide | 5 | 5 | 0 | 19.6 / 17.0 | 19.3 / 16.7 | 0.0 / 0.0 |

## Validation and limitations

A separate Python calculation verified reference and session digests,
balanced positions and transitions, evidence, calls, transport status,
charged work, timing distributions and paired comparisons. Both
processes completed without a failed batch. Replaying the previous
two studies reproduced both reports byte for byte.

[Tests](../../tests/contract-bounded-confirmation.test.js) exercise
real Git changes between small, exactly full and oversized directories,
a new revision with an identical tree, smaller byte overflows, late
duplicate paths, traversal, invalid encoding, missing framing, transient
errors, and altered measurements. A partial response cannot establish
a persistent switch. The extra 8 KiB are a limit on returned listing
data. Process memory and peak allocation were not measured.

The next comparison should test skipping the four remaining optional
listings after a base probe exhausts its buffer, using exact reads for
that task and retrying on the next. Include mixed tree sizes and
transient failures. Keep all cross-task decisions dependent on complete,
validated evidence.

## Reproduction

Prepare [the public clones](paired-edits.md#reproduce-grading-without-a-model).
Use only trusted, pinned fixtures. Run from the repository root in Bash.
To replay the recorded observations without timing Git, run

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-bounded-confirmation.mjs \
  docs/development/bounded-confirmation-{forward,reverse}.json | \
  cmp - docs/development/bounded-confirmation-results.json
node --test tests/contract-bounded-confirmation.test.js tests/contract-overflow-switch.test.js
```

To reconstruct the references and repeat both processes, run

```bash
set -euo pipefail
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/bounded-confirmation-cases.mjs \
  "$projects" > "$out/reference.json"
cmp "$out/reference.json" docs/development/bounded-confirmation-reference.json
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-bounded-confirmation.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-bounded-confirmation.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

New times and session digests will vary. The report hashes each parsed
session serialized with `JSON.stringify` without its trailing newline.
The reference digest covers the complete file including its newline.
