# When does a directory listing beat two path lists?

**Recursive won 22 of 24 paired rounds on the original directories.
Two won 47 of 48 above the listing limits.** The comparison used the
same five tasks, with the same edits and checks, in each sequence.

On original Ramda, Recursive saved 44.3–52.2% over Individual. When
a listing exceeded a limit, Two saved 35.5–42.8% over Recursive and
31.7–39.7% over Individual on Ramda. On d3-array, Two consistently
beat Recursive above the limits, but its advantage over Individual
changed sign between processes for both overflow conditions.

All 1,080 timed batches preserved the expected outcomes across 48,600
contract checks. An independent calculation reproduced the calls,
listing and discovery times, paired statistics and fallback counts
from the two raw sessions. Keep these strategies offline. The results
motivate testing a switch after the first observed overflow, including
the cost of that failed attempt.

[Protocol](tree-policy-protocol.md) · [Raw samples and summaries](tree-policy-results.json) ·
[Measurement](../../scripts/benchmarks/measure-tree-policy.mjs) ·
[Replay checks](../../scripts/benchmarks/check-tree-policy.mjs)

## Controlled changes

We replayed the [same five alternating tasks](alternating-path-evaluation.md)
on the original public commits and two independently padded copies of
each. The [limit study](limit-evaluation.md) supplies the exact padding,
parent and expected listing dimensions. Both additions contain only
unrelated text files. The two overflow conditions isolate one limit each.

| Project | Original entries / bytes | Entry overflow | Byte overflow |
|---|---:|---:|---:|
| d3-array | 61 / 4,144 | 513 / 44,824 | 298 / 65,537 |
| Ramda | 358 / 26,368 | 513 / 40,318 | 509 / 65,537 |

Before timing, the fixture checks the added paths, commit and directory
dimensions. For each padded tree the oracle reconstructs and verifies
the Git hashes of the root and source directory. It removes only the
known padding subtree from the in-memory representation and hashes the
result again. The resulting tree ID must match the corresponding
original tree. No working tree or index changes during this comparison.

Each task gets a new reader. Each visit to the base, either edit or
either real merge result uses a fresh VM and all nine contracts. Both
processes check the edits, trees, outputs and ordered lookup evidence.
The digest includes tree IDs, so each padded case has its own individual
reference. The unpadded digests must match the earlier study exactly.

## What the timer includes

- **Individual** makes an exact Git query per requested module.
- **Recursive** tries a recursive directory listing on every visit.
  Each attempt costs a Git call, even when the response exceeds 512
  entries or 65,536 bytes. Rejected listings supply no entries.
- **Two** keeps up to two original path lists per five-task sequence.
  The shared 2,048-byte limit includes the serialized clone, project,
  base revision, tree and ordered entry identities. Each visit resolves
  the candidate paths in the requested Git tree. The fifth task adds
  an import. Exact queries cover the missing module on the right and
  both merged trees, plus its internal dependency on Ramda.

Every timed sequence starts empty. Validation, discovery, lookups,
storage and contract execution are charged. Fixture setup, actual merges,
reference comparisons and reporting are excluded. Both processes used
Ubuntu WSL x64, Node 22.22.2 and Git 2.43.0. They ran the six cases in
opposite order. Each case had an untimed full reference, a warm-up for
each strategy and all six strategy permutations as paired rounds.

## Git calls in one five-task sequence

Totals include revision lookups, index tree writes, exact lookups,
listing attempts and blob reads for discovery and execution. Both
listing strategies made 25 attempts. The last two columns count exact
queries during execution alone. Two used them for the new dependency.

| Library | Directory | Individual | Recursive | Two | Rejected recursive listings | Recursive exact | Two exact |
|---|---|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 120 | 92 | 113 | 0 | 0 | 3 |
| d3-array | 513 entries | 120 | 145 | 113 | 25 | 53 | 3 |
| d3-array | 65,537 bytes | 120 | 145 | 113 | 25 | 53 | 3 |
| Ramda | Original | 829 | 358 | 454 | 0 | 0 | 6 |
| Ramda | 513 entries | 829 | 854 | 454 | 25 | 496 | 6 |
| Ramda | 65,537 bytes | 829 | 854 | 454 | 25 | 496 | 6 |

The two retained graphs used 398 bytes on d3-array and 1,419 on Ramda
in the measured clones. This counts serialized keys and path arrays.
It excludes runtime object overhead and transient allocations.

## Sequence timings

Each pair shows the forward / reverse process, in milliseconds.
With six observations, nearest-rank p95 is the maximum. Process times
varied, especially for Ramda, so each comparison uses paired rounds
within one process.

| Library | Directory | Individual median | p95 | Recursive median | p95 | Two median | p95 |
|---|---|---:|---:|---:|---:|---:|---:|
| d3-array | Original | 329.7 / 397.3 | 444.4 / 423.7 | 312.0 / 330.6 | 360.7 / 408.7 | 319.4 / 412.9 | 462.5 / 429.7 |
| d3-array | 513 entries | 385.1 / 370.9 | 472.6 / 428.5 | 415.4 / 463.3 | 511.2 / 577.4 | 348.5 / 381.8 | 398.7 / 431.6 |
| d3-array | 65,537 bytes | 380.7 / 358.6 | 530.5 / 436.3 | 441.1 / 425.1 | 520.8 / 445.8 | 369.5 / 366.0 | 436.0 / 437.2 |
| Ramda | Original | 2247.6 / 3022.9 | 2389.4 / 3404.9 | 1059.0 / 1668.8 | 1155.8 / 1849.5 | 1255.3 / 1990.8 | 1434.6 / 2104.8 |
| Ramda | 513 entries | 2654.0 / 2517.9 | 2901.9 / 2638.4 | 2770.7 / 2579.4 | 2806.6 / 2885.9 | 1640.2 / 1576.6 | 1681.4 / 1686.4 |
| Ramda | 65,537 bytes | 3047.6 / 2098.6 | 3267.0 / 2276.4 | 3210.0 / 2217.6 | 3445.0 / 2338.8 | 2102.4 / 1267.8 | 2205.5 / 1353.2 |

### Listing and discovery costs

Median time per sequence in milliseconds. These components are already
charged in the sequence totals. Listing time covers the Git subprocess
calls including failed attempts. Parsing and verification remain in the
total. Path preparation includes binding checks on hits and fresh graph
discovery on misses. Medians need not add up to the median total.

| Library | Directory | Recursive listing calls | Two path preparation | Two listing calls |
|---|---|---:|---:|---:|
| d3-array | Original | 61.5 / 63.9 | 39.9 / 52.8 | 53.4 / 70.5 |
| d3-array | 513 entries | 60.7 / 68.4 | 44.5 / 47.2 | 58.9 / 65.6 |
| d3-array | 65,537 bytes | 62.1 / 65.9 | 44.1 / 46.6 | 61.6 / 64.9 |
| Ramda | Original | 64.9 / 67.2 | 217.4 / 290.2 | 61.9 / 68.0 |
| Ramda | 513 entries | 69.0 / 65.2 | 252.3 / 240.1 | 65.3 / 65.7 |
| Ramda | 65,537 bytes | 75.5 / 67.0 | 299.2 / 213.1 | 71.2 / 63.5 |

### Paired results

Positive savings favor the first strategy in the comparison. The
percentage uses the sum of the second strategy's times as denominator.
Repeatability requires every control, at least five strict wins out of
six and positive total savings in each process.

| Library | Directory | Comparison | Wins | Median paired saving (ms) | Total saved (ms) | Saved | Repeatable |
|---|---|---|---:|---:|---:|---:|---|
| d3-array | Original | Two vs Individual | 3 / 2 | +7.6 / −10.6 | +47.9 / −39.8 | +2.3% / −1.7% | No |
| d3-array | Original | Two vs Recursive | 2 / 0 | −43.1 / −43.9 | −175.4 / −298.8 | −9.4% / −14.1% | No |
| d3-array | Original | Recursive vs Individual | 5 / 4 | +47.7 / +72.0 | +223.2 / +259.0 | +10.6% / +10.9% | No |
| d3-array | 513 entries | Two vs Individual | 5 / 3 | +35.0 / +5.0 | +234.4 / −33.2 | +9.8% / −1.5% | No |
| d3-array | 513 entries | Two vs Recursive | 6 / 6 | +65.1 / +75.5 | +444.4 / +587.7 | +17.1% / +20.4% | Yes |
| d3-array | 513 entries | Recursive vs Individual | 1 / 0 | −40.0 / −85.3 | −210.0 / −620.8 | −8.8% / −27.4% | No |
| d3-array | 65,537 bytes | Two vs Individual | 4 / 3 | +22.8 / +1.6 | +158.4 / −53.5 | +6.5% / −2.4% | No |
| d3-array | 65,537 bytes | Two vs Recursive | 5 / 6 | +72.9 / +49.0 | +438.3 / +281.8 | +16.1% / +11.0% | Yes |
| d3-array | 65,537 bytes | Recursive vs Individual | 1 / 0 | −59.0 / −62.4 | −279.8 / −335.4 | −11.5% / −15.1% | No |
| Ramda | Original | Two vs Individual | 6 / 6 | +947.3 / +1022.8 | +5739.6 / +6161.3 | +42.9% / +34.0% | Yes |
| Ramda | Original | Two vs Recursive | 0 / 0 | −207.0 / −327.2 | −1246.0 / −1853.0 | −19.5% / −18.4% | No |
| Ramda | Original | Recursive vs Individual | 6 / 6 | +1179.6 / +1365.3 | +6985.6 / +8014.3 | +52.2% / +44.3% | Yes |
| Ramda | 513 entries | Two vs Individual | 6 / 6 | +1045.1 / +909.9 | +6227.8 / +5580.5 | +38.8% / +37.1% | Yes |
| Ramda | 513 entries | Two vs Recursive | 6 / 6 | +1118.1 / +947.1 | +6378.2 / +6114.2 | +39.4% / +39.2% | Yes |
| Ramda | 513 entries | Recursive vs Individual | 3 / 1 | +27.5 / −86.4 | −150.4 / −533.7 | −0.9% / −3.5% | No |
| Ramda | 65,537 bytes | Two vs Individual | 6 / 6 | +979.6 / +864.9 | +5821.3 / +5011.8 | +31.7% / +39.7% | Yes |
| Ramda | 65,537 bytes | Two vs Recursive | 6 / 6 | +1209.1 / +927.1 | +6930.5 / +5688.4 | +35.5% / +42.8% | Yes |
| Ramda | 65,537 bytes | Recursive vs Individual | 1 / 2 | −220.1 / −147.6 | −1109.1 / −676.5 | −6.0% / −5.4% | No |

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
  node --experimental-vm-modules scripts/benchmarks/measure-tree-policy.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-tree-policy.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-tree-policy.test.js tests/contract-alternating-paths.test.js
```

The tests replay stored observations and build a disposable Git fixture.
New timings will vary. The comparison covers two libraries on local
storage with warm filesystem caches. The directory padding is synthetic.
No timing here measures a live Hermes worker or production service.
