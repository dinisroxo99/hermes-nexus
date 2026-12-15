# Selecting merge checks when coverage is incomplete

On 15 December 2026 a deleted coverage trace caused a selector that trusted
the remaining traces to miss **five of eight interactions** in d3-array
and Ramda. Clearing the same trace's hit arrays while keeping its name
produced the same misses. Checking the affected suite against a pinned
coverage record recovered all five in both scenarios.

The cost matters. With partial coverage, verification saved only six of
238 requests. If the run also pays for profiling, that saving falls to
two Boolean check executions across the entire sample.

## Design

The [frozen protocol](fallback-protocol.md) specifies 26 new pairs on four
known suites from the [previous study](selection-evaluation.md). On each
project four pairs insert lines, two move an existing statement or switch
case, one replaces lines and five edit two providers on one side and two
direct callers on the other. The last pair inserts different code at a
shared boundary. Some multi-file edits also contain moves or insertions.

The 52 Git ort merges agreed in both directions. Two pairs had textual
conflicts. The other 24 comprised eight interactions, four left-side
failures, six right-side failures and six pairs passing every named check.
Count each pair once. The ten multi-file pairs each affected two suites,
so 34 suite decisions contributed to the behavioral comparison.

| Profile supplied | Requests without integrity check | Interactions found | Verified requests | Interactions found after verification | Verified suite fallbacks |
|---|---:|---:|---:|---:|---:|
| Intact | 216 | 8/8 | 216 | 8/8 | 0 |
| Different revision | 238 | 8/8 | 238 | 8/8 | 34 |
| One named trace missing | 192 | 3/8 | 232 | 8/8 | 24 |
| Same trace present with no hits | 192 | 3/8 | 232 | 8/8 | 24 |

Both policies retained all ten isolated regressions in every scenario,
with zero false interaction alarms. The scenarios replay the same pairs.
Their counts cannot be added as independent observations. All absent
executable controls stayed unknown and requested no checks.

| Project | Full requests | Intact verified | Partial verified | Interactions missed without integrity checks on partial data |
|---|---:|---:|---:|---:|
| d3-array | 119 | 109 | 119 | 3/4 |
| Ramda | 119 | 107 | 113 | 2/4 |

## What failed

In the d3-array insertion pair, one edit replaced null inputs with zero
on the variance accessor path. The other started supplying an identity
accessor when none was requested. Each change passed alone. The combined
tree included a zero in the sample for `deviation([1, null, 3])`. Removing
the `missing` trace hid the only check that caught this interaction.

In Ramda the combined change sent a negative infinity offset from
`takeLast` to `drop`, which now mapped non-finite offsets to the end of
the input. The negative-count check caught the resulting empty list.
Removing it hid this interaction both in a replacement pair and when
a second provider and caller also changed. The corresponding d3-array
replacement and multi-file pair accounted for the other two misses.

## Selection and evidence

- The runner reprofiled all 28 checks at the original revisions and
  compared each suite with the hash-pinned predecessor report. It used
  Git receipts from the final commits to compute affected lines before
  merging. Both input orders had to produce the same plan.
- A unique alignment maps a replacement or deletion to its original
  lines. An insertion uses the neighboring original lines on both sides.
  A move combines its original position and destination. Unsupported
  boundaries or ambiguous alignments require the whole affected suite.
- Both policies check the project, revision, tree and original blobs.
  The verified policy additionally compares the SHA-256 digest of each
  supplied coverage record with its independently retained reference.
  That reference must already be trusted. A digest alone cannot validate
  an incorrect original trace. This is a local replay, with no live
  cache, service or new permissions.
- Partial controls damage one suite per pair using the preselected name
  in the [manifest](../../scripts/benchmarks/fallback-cases.json). The
  remaining suite in a multi-file pair keeps its own selection. The
  different-revision control changes the revision binding to an actual
  draft commit. It simulates a mismatch without measuring an older build.
- The [report](fallback-results.json) preserves changed lines, decisions,
  exact Git trees, the independently executed subsets and all reference
  results. Each distinct subset was compared with its full counterpart
  on the original, both isolated edits and both merged trees. An isolated
  failure in any suite takes precedence over a combined failure elsewhere.

The full baseline used 238 requests on five trees, or 1,190 executions.
Intact verification used 216 requests (9.2% fewer), or 1,080 executions.
With the 28 original profiling checks charged once, the total was 1,108
(6.9% fewer). Partial verification used 1,160 plus 28. A known revision
mismatch forces all 1,190 even before any profiling charge. These counts
do not measure wall time, process setup or Git work.

An independent Python tally reproduced the selected sets, costs and
misses. The previous report reproduced byte for byte. The experiment
is deterministic and uses local Git and V8 without a model provider.
The results concern these controlled edits on known suites. Keep the
selector offline. Next measure elapsed time and profiling amortization
on new suites with repeated task batches, including cases where running
all checks costs less than selection.

## Reproduce

Use the same Linux, Node 22.22.2, Git 2.43.0 and local public copies
as in the [coverage experiment](selection-evaluation.md#reproduce).
The harness runs trusted fixtures in disposable Git repositories.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/check-coverage-fallback.mjs "$projects" > "$out/fallback.json"
cmp "$out/fallback.json" docs/development/fallback-results.json
node --test --test-concurrency=2 tests/coverage-fallback.test.js tests/merge-selection.test.js tests/merge-contracts.test.js
```
