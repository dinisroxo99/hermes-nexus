# What happens when a Git listing is too large?

The [bounded lookup](tree-evaluation.md) was faster than individual
queries in **48 of 48 paired rounds at the limits** and **10 of 48 just
above them**. Remembering an overflow halved failed listings on a second
visit and beat retrying in 36 of 48 rounds. Above the limits neither
listing strategy consistently beat individual queries in any of the four
cases. Keep the change in the offline benchmark.

## What changed

We repeated [sets-b and center-b](../../scripts/benchmarks/blob-cases.json)
from the earlier study in disposable copies. We added unrelated text
files in four separate commits per library. Each commit directly descends
from its pinned original. The [fixture](../../scripts/benchmarks/measure-contract-limits.mjs)
checks the changed paths and measures the exact NUL-delimited listing on
the base, both isolated edits and both merged trees outside the timer.

- **Individual** queries Git for each module path.
- **Listed** attempts a bounded recursive listing on each visit. On
  overflow it falls back to individual queries for the entire visit.
- **Once** remembers at most five overflows within a batch. It requires
  the same clone, exact tree ID and source directory to skip a retry.
  It still queries every requested path individually after an overflow.
  A transient Git error, malformed record or missing path alone cannot
  suppress the next visit.

Each batch visits the five trees twice. The first group executes four
checks and the second executes the other five. Each visit uses its own
VM and module graph. Each batch starts with empty lookup state and the
same verified blob reuse policy. All 45 results per batch matched the
unsplit reference and the original unpadded results. The d3-array edit
broke NaN equality on its own. The Ramda edits broke odd-length medians
only when combined. Git merged both directions cleanly in all cases.

## Work per batch

Exactly 512 entries or 65,536 bytes fit. The next entry or byte forced
individual fallback. Entry controls stayed below the byte cap. Byte
controls used 298 entries on d3-array and 509 on Ramda. The two merge
directions used different clones even when the tree IDs agreed.

| Condition | Individual path queries | Listed attempts + path queries | Once attempts + path queries |
| --- | ---: | ---: | ---: |
| d3-array at either limit | 20 | 10 + 0 | 10 + 0 |
| d3-array over either limit | 20 | 10 + 20 | 5 + 20 |
| Ramda at either limit | 180 | 10 + 0 | 10 + 0 |
| Ramda over either limit | 180 | 10 + 180 | 5 + 180 |

The ordered digest of each requested clone, tree, path and returned
entry agreed across strategies, rounds and processes within each case.
Physical blob reads stayed at eight per d3-array batch and 56 per Ramda
batch. The two groups together used six revision checks and four index
writes. All elapsed times below are milliseconds, process 1 / process 2.

## Median batch time

| Library | Listing | Individual | Listed | Once |
| --- | --- | ---: | ---: | ---: |
| d3-array | 512 entries | 121.6 / 136.2 | 100.1 / 113.8 | 103.6 / 115.1 |
| d3-array | 513 entries | 118.4 / 130.9 | 144.4 / 154.3 | 127.9 / 144.7 |
| d3-array | 65536 bytes | 115.8 / 112.1 | 100.8 / 97.6 | 104.9 / 97.4 |
| d3-array | 65537 bytes | 122.3 / 116.1 | 161.7 / 132.9 | 146.7 / 123.1 |
| Ramda | 512 entries | 634.7 / 933.2 | 240.7 / 416.3 | 249.8 / 440.5 |
| Ramda | 513 entries | 744.1 / 805.0 | 885.6 / 898.1 | 786.2 / 798.1 |
| Ramda | 65536 bytes | 870.5 / 784.8 | 384.9 / 303.3 | 367.4 / 293.5 |
| Ramda | 65537 bytes | 883.3 / 730.4 | 951.7 / 699.9 | 914.6 / 705.6 |

## Savings in matched rounds

Positive savings mean the first strategy was faster. The median uses
paired differences. Cumulative savings cover all six rounds, with the
second strategy as the percentage denominator. The [protocol](limit-protocol.md)
requires five wins and positive total savings in each process.

Above the limits, Once met this rule against Listed for the byte overflow
on d3-array and the entry overflow on Ramda. The other cases illustrate
why saved calls alone are insufficient. At 513 entries on d3-array,
Once saved time overall but won only four rounds in the second process.
At 65,537 bytes on Ramda it cost an extra 30.7 ms in that process.

| Library | Listing | Comparison | Wins out of 6 | Median saving | Total saving | Percent saved |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| d3-array | 512 entries | Listed vs Individual | 6 / 6 | +18.6 / +23.5 | +130.0 / +151.0 | +17.7% / +18.4% |
| d3-array | 512 entries | Once vs Individual | 6 / 6 | +16.4 / +24.4 | +104.7 / +134.1 | +14.2% / +16.4% |
| d3-array | 512 entries | Once vs Listed | 1 / 2 | −4.4 / −4.8 | −25.3 / −16.9 | −4.2% / −2.5% |
| d3-array | 513 entries | Listed vs Individual | 0 / 1 | −28.0 / −22.9 | −164.7 / −118.3 | −23.2% / −14.5% |
| d3-array | 513 entries | Once vs Individual | 0 / 1 | −10.6 / −12.3 | −92.5 / −80.4 | −13.0% / −9.9% |
| d3-array | 513 entries | Once vs Listed | 5 / 4 | +15.5 / +7.5 | +72.2 / +37.9 | +8.2% / +4.1% |
| d3-array | 65536 bytes | Listed vs Individual | 6 / 6 | +19.8 / +12.0 | +145.3 / +89.7 | +19.2% / +13.0% |
| d3-array | 65536 bytes | Once vs Individual | 5 / 5 | +14.9 / +16.7 | +105.6 / +67.6 | +13.9% / +9.8% |
| d3-array | 65536 bytes | Once vs Listed | 2 / 3 | −3.2 / +1.5 | −39.7 / −22.1 | −6.5% / −3.7% |
| d3-array | 65537 bytes | Listed vs Individual | 0 / 1 | −37.7 / −20.1 | −266.1 / −77.1 | −35.7% / −10.3% |
| d3-array | 65537 bytes | Once vs Individual | 0 / 2 | −25.3 / −5.2 | −200.3 / +1.0 | −26.9% / +0.1% |
| d3-array | 65537 bytes | Once vs Listed | 5 / 6 | +13.5 / +14.5 | +65.7 / +78.1 | +6.5% / +9.5% |
| Ramda | 512 entries | Listed vs Individual | 6 / 6 | +393.4 / +513.3 | +2565.8 / +3101.2 | +63.7% / +54.7% |
| Ramda | 512 entries | Once vs Individual | 6 / 6 | +384.0 / +512.5 | +2541.2 / +3066.6 | +63.0% / +54.1% |
| Ramda | 512 entries | Once vs Listed | 3 / 3 | −3.7 / −9.4 | −24.6 / −34.6 | −1.7% / −1.3% |
| Ramda | 513 entries | Listed vs Individual | 0 / 0 | −74.8 / −111.7 | −651.1 / −683.7 | −14.6% / −14.1% |
| Ramda | 513 entries | Once vs Individual | 3 / 3 | +5.1 / +2.4 | −123.8 / −28.2 | −2.8% / −0.6% |
| Ramda | 513 entries | Once vs Listed | 5 / 6 | +107.8 / +81.4 | +527.3 / +655.5 | +10.3% / +11.8% |
| Ramda | 65536 bytes | Listed vs Individual | 6 / 6 | +480.5 / +482.3 | +2905.4 / +2830.6 | +55.4% / +61.8% |
| Ramda | 65536 bytes | Once vs Individual | 6 / 6 | +507.5 / +495.8 | +3057.9 / +2835.2 | +58.3% / +61.9% |
| Ramda | 65536 bytes | Once vs Listed | 4 / 3 | +32.3 / −0.9 | +152.5 / +4.6 | +6.5% / +0.3% |
| Ramda | 65537 bytes | Listed vs Individual | 3 / 5 | −37.3 / +4.4 | −295.4 / +185.8 | −5.5% / +4.1% |
| Ramda | 65537 bytes | Once vs Individual | 2 / 4 | −42.9 / +26.0 | −191.1 / +155.1 | −3.5% / +3.5% |
| Ramda | 65537 bytes | Once vs Listed | 3 / 2 | −5.4 / −1.4 | +104.2 / −30.7 | +1.8% / −0.7% |

## Median time in Git tree commands

This includes listing attempts and exact path lookups. Listing decoding,
source validation, reader setup, VM construction and execution count
toward batch time. The entry overflow requires parsing a complete list.
The byte overflow reaches the Git subprocess output bound.

| Library | Listing | Individual | Listed | Once |
| --- | --- | ---: | ---: | ---: |
| d3-array | 512 entries | 48.9 / 54.1 | 27.1 / 28.5 | 27.5 / 28.1 |
| d3-array | 513 entries | 47.5 / 51.4 | 70.4 / 77.0 | 57.2 / 66.1 |
| d3-array | 65536 bytes | 45.0 / 45.4 | 26.2 / 25.0 | 26.5 / 25.5 |
| d3-array | 65537 bytes | 47.7 / 47.9 | 78.9 / 70.5 | 66.0 / 58.4 |
| Ramda | 512 entries | 414.8 / 496.9 | 26.5 / 30.9 | 27.0 / 29.9 |
| Ramda | 513 entries | 452.5 / 460.0 | 544.8 / 517.1 | 475.9 / 462.6 |
| Ramda | 65536 bytes | 497.2 / 480.1 | 29.7 / 28.8 | 29.7 / 28.1 |
| Ramda | 65537 bytes | 467.6 / 464.9 | 521.8 / 455.6 | 487.2 / 464.8 |

## Batch p95

With six observations, nearest-rank p95 is the slowest batch.

| Library | Listing | Individual | Listed | Once |
| --- | --- | ---: | ---: | ---: |
| d3-array | 512 entries | 143.8 / 146.4 | 112.9 / 116.2 | 114.5 / 123.8 |
| d3-array | 513 entries | 122.9 / 159.9 | 153.8 / 167.9 | 162.8 / 177.6 |
| d3-array | 65536 bytes | 154.1 / 127.0 | 117.0 / 114.2 | 137.0 / 132.9 |
| d3-array | 65537 bytes | 138.3 / 168.1 | 212.3 / 152.7 | 220.4 / 137.3 |
| Ramda | 512 entries | 871.6 / 1033.0 | 277.8 / 507.0 | 271.5 / 502.8 |
| Ramda | 513 entries | 836.7 / 881.2 | 921.0 / 1087.3 | 837.3 / 857.3 |
| Ramda | 65536 bytes | 952.9 / 845.2 | 480.7 / 312.8 | 386.4 / 319.3 |
| Ramda | 65537 bytes | 967.1 / 837.8 | 1053.8 / 836.1 | 1030.5 / 880.7 |

## Reproduce

Use the [local public copies](paired-edits.md#reproduce-grading-without-a-model).
These measurements used Ubuntu on WSL x86-64, Node 22.22.2 and Git 2.43.0.
The two processes ran serially, reversing the order of the eight cases.
Each case used an unsplit reference, a warm-up per strategy and the six
permutations of execution order. Fixture construction, merging, reference
comparisons and report formatting were outside the timers.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-contract-limits.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-contract-limits.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-limits.test.js tests/contract-trees.test.js tests/contract-blobs.test.js
```

The [report](limit-results.json) preserves 288 batches in nanoseconds.
An independent Python calculation reproduced the counts, timings,
paired savings and individual failures. The previous tree report replayed
byte for byte. After collection, independent review prompted a fix to
preserve elapsed time, counters and completed groups on a mid-run
exception. A real Git fixture interrupts the second group and verifies
that the session cannot qualify. The original timings remain unchanged.

Fresh times will vary. These are controlled size changes
on a single host with two edit pairs. No evidence here supports sharing
hints across batches or deploying the reader in a live checkout.
