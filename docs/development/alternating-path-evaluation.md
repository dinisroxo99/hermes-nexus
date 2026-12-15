# What changes when tasks alternate between two module graphs?

**Two slots beat one in both libraries under the same 2,048-byte
limit.** In Ramda they also beat individual queries in all 12 paired
rounds, saving 41.3% and 40.4% across the two processes. On d3-array,
the savings over individual queries were 6.3% and 5.2%, with only
four wins in the first process. That misses the predefined threshold.

Keep this offline. The two graphs fit together in both projects and
each sequence revisits exactly two entry sets. We have yet to compare
this policy with recursive listing on the same sequences.

[Protocol](alternating-path-protocol.md) · [Measured data](alternating-path-results.json) ·
[Prior grouped tasks](path-reuse-evaluation.md) · [Verifier](../../scripts/benchmarks/check-alternating-paths.mjs)

## Workload

We took the five distinct edit pairs in each public library from the
[previous study](path-reuse-results.json). The original commits, edits,
contract suites and both actual merge directions stayed fixed. The
[runner](../../scripts/benchmarks/measure-alternating-paths.mjs)
alternated two sets of module entries.

| Task | d3-array | Ramda | One slot | Two slots |
|---|---|---|---|---|
| 1 | sets-a | center-a | Discover A | Discover A |
| 2 | grid-a | keys-a | Replace A with B | Discover B |
| 3 | sets-b | center-b | Replace B with A | Reuse A |
| 4 | grid-b | keys-b | Replace A with B | Reuse B |
| 5 | sets-b-import | center-b-import | Replace B with A | Reuse A |

Individual queries each module directly. Both other strategies start
empty and use the same [bounded reader](../../scripts/benchmarks/contract-path-slot.mjs).
Each key binds the original clone, project, commit, tree and ordered
entry paths. A hit still requires two Git queries to check HEAD and the
commit tree. Each requested tree supplies its own listing. A new task
gets a new byte reader and each tree visit gets a fresh VM. No source
bytes, modules, indexes or verdicts cross task boundaries.

The new identity import in task 5 triggered three exact queries on
d3-array and six on Ramda, including its internal dependency. The
verifier checks both processes against the pinned graphs, commits,
merged trees, outcomes and ordered module evidence of the original
experiment. All 360 measured batches matched. Each ran nine checks
on five trees, giving 16,200 contract outcomes. A separate Python
calculation checked the raw samples, retained bytes, Git calls,
discovery reads, import fallback and paired statistics.

## Storage and eviction

The shared budget covers serialized keys and path arrays in UTF-8.
It excludes JavaScript object overhead and transient allocations.
The sizes depend on the encoded clone path. Only its length is stored
in the report. One slot evicted four times per sequence with no hits.
Two slots evicted nothing and served three hits per sequence.

| Library | A paths | B paths | A bytes | B bytes | Peak with one | Peak with two |
|---|---:|---:|---:|---:|---:|---:|
| d3-array | 2 | 2 | 204 | 194 | 204 | 398 |
| Ramda | 18 | 22 | 647 | 772 | 772 | 1,419 |

The [untimed controls](../../tests/helpers/probe-alternating-paths.mjs)
cover a multibyte project name, exact fit, a one-byte shortage, a third
entry after a hit, independent clones, changed project, new commits
with and without a changed tree and mutation of a returned path array.
At one byte below the combined size the older entry is evicted. If a
single graph exceeds the budget, existing entries survive and the task
uses individual reads. A stale HEAD or incorrect tree rejects the run.

## Git calls per sequence

These counts include revision checks, index tree writes, exact lookups,
listings and blob reads for discovery and execution.

| Library | Strategy | Task 1 | Task 2 | Task 3 | Task 4 | Task 5 | Total |
|---|---|---:|---:|---:|---:|---:|---:|
| d3-array | Individual | 23 | 23 | 23 | 23 | 28 | 120 |
| d3-array | One | 24 | 24 | 24 | 24 | 29 | 125 |
| d3-array | Two | 24 | 24 | 20 | 20 | 25 | 113 |
| Ramda | Individual | 151 | 183 | 151 | 183 | 161 | 829 |
| Ramda | One | 104 | 124 | 104 | 124 | 114 | 570 |
| Ramda | Two | 104 | 124 | 68 | 80 | 78 | 454 |

## Timing

Two consecutive Node processes ran the projects in opposite order on
Ubuntu WSL x64, Node 22.22.2 and Git 2.43.0. After an untimed full
reference and one warm-up per strategy, the six permutations of the
three strategies gave six paired rounds per project in each process.
Timing includes lookup, discovery, validation, storage and contract
execution. It excludes fixture setup, merges, comparisons to the
reference and report formatting.

Each cell shows first / second process in milliseconds. Task columns
are medians of cumulative time through that task. The nearest-rank p95
for the whole sequence is the maximum of six totals. The final column
shows median path preparation time already included in the totals.

| Library | Strategy | 1 | 2 | 3 | 4 | 5 | p95 for 5 | Path preparation |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| d3-array | Individual | 64.3 / 70.0 | 125.6 / 137.0 | 190.3 / 201.0 | 256.0 / 267.9 | 328.3 / 349.8 | 364.6 / 411.4 | 0.0 / 0.0 |
| d3-array | One | 67.8 / 71.7 | 134.4 / 143.8 | 200.8 / 212.3 | 266.9 / 281.7 | 348.7 / 362.3 | 376.0 / 414.2 | 68.0 / 74.9 |
| d3-array | Two | 64.6 / 68.7 | 129.2 / 137.7 | 187.2 / 198.4 | 245.0 / 261.4 | 312.9 / 335.4 | 327.9 / 376.4 | 39.1 / 42.3 |
| Ramda | Individual | 390.2 / 415.1 | 910.5 / 875.2 | 1326.5 / 1298.3 | 1770.6 / 1789.6 | 2174.1 / 2216.5 | 2360.2 / 2277.2 | 0.0 / 0.0 |
| Ramda | One | 292.0 / 301.4 | 623.6 / 627.9 | 914.5 / 917.2 | 1228.7 / 1249.6 | 1532.2 / 1603.0 | 1832.1 / 1800.3 | 494.5 / 504.7 |
| Ramda | Two | 284.4 / 294.2 | 620.0 / 639.2 | 826.6 / 845.7 | 1053.6 / 1076.1 | 1275.5 / 1308.3 | 1407.1 / 1419.3 | 211.9 / 219.6 |

Positive savings favor Two. Percentages divide the total difference by
the comparator's total. The rule requires all controls, five or more
strict wins and positive total savings in each process per comparator.

| Library | Comparator | Wins | Median paired saving (ms) | Total saved (ms) | Saved |
|---|---|---:|---:|---:|---:|
| d3-array | Individual | 4 / 5 | +25.6 / +10.6 | +127.2 / +112.9 | +6.3% / +5.2% |
| d3-array | One | 6 / 5 | +37.8 / +26.0 | +215.4 / +195.1 | +10.3% / +8.7% |
| Ramda | Individual | 6 / 6 | +883.6 / +892.5 | +5377.1 / +5372.8 | +41.3% / +40.4% |
| Ramda | One | 6 / 6 | +260.0 / +267.2 | +1771.7 / +1820.3 | +18.8% / +18.7% |

## Reproduction

Prepare [the public clones](paired-edits.md#reproduce-grading-without-a-model).
Only use trusted, pinned fixtures. Run from the repository root in Bash.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-alternating-paths.mjs "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-alternating-paths.mjs "$out/forward.json" "$out/reverse.json" > "$out/report.json"
node --test tests/contract-alternating-paths.test.js tests/contract-path-reuse.test.js
```

The tests replay stored observations and build disposable boundary
fixtures without network access. Timing results will vary. Neither
concurrency nor replacement of a clone at the same path was studied.
The next comparison should include bounded recursive listing on both
the original directories and oversized copies, with every probe charged.
