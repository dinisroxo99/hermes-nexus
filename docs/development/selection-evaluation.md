# Selecting executable contracts for a pair of changes

On 15 December 2026 the rule that kept a check if it reached **either**
changed line requested 96 of 120 checks on d3-array and Ramda. It retained
all six observed interactions and all six isolated regressions. Requiring
a check to reach **both** lines lost one of each in the same suite.

Keep both selectors offline. The first met the [frozen criteria](selection-protocol.md)
on this small controlled sample. The second showed why past coverage can
be misleading when an edit changes which branch runs.

## What was measured

The [20 task pairs](../../scripts/benchmarks/selection-cases.json) used
ten files outside the [previous contract study](merge-contract-evaluation.md).
The harness verified shared paths or a direct import and recorded the
Nexus recommendation on the original revision. The two request orders
agreed. Git ort ran in both directions for each pair. The two directions
agreed on all 20 outcomes and every available merged tree ID.

Two pairs conflicted textually and had no combined run. The remaining
18 included six interactions, six changes that failed on the right
alone, and six compatible pairs. Reviewing every shared file or direct
import would send all 18 to review, including the six compatible pairs.
A structural review makes no prediction about which check will fail.

| Checks requested per pair | Total requests | Executions including profiling | Interactions found | Isolated failures found | Compatible pairs flagged |
|---|---:|---:|---:|---:|---:|
| Entire matching suite | 120 | 600 | 6/6 | 6/6 | 0/6 |
| At least one changed line | 96 | 520 | 6/6 | 6/6 | 0/6 |
| Both changed lines | 57 | 325 | 5/6 | 5/6 | 0/6 |

A request is one named Boolean check on one clean task pair. The harness
executes each request on five trees, including both merge directions. Each
selection policy also pays for one coverage pass on the original revision,
20 checks per library. With that cost included, the first policy saved 80
of 600 executions (13.3%). The raw request reduction was 20%. Counts
exclude Git, VM setup, profiler overhead and the separate validation
runs. They cannot establish a wall-clock speedup.

| Library | Full requests | Either line | Both lines | Interactions found with both lines |
|---|---:|---:|---:|---:|
| d3-array | 60 | 48 | 18 | 2/3 |
| Ramda | 60 | 48 | 39 | 3/3 |

## Why the stricter rule missed two failures

In d3-array, the original `deviation([1, null, 3])` reached the caller
and the ordinary path through `variance`. It skipped the provider's
accessor branch. One change supplied an identity accessor by default.
The other converted accessor results to numbers before filtering missing
values. Together they treated `null` as zero. Neither change failed the
same suite alone.

Only the explicit callback check had reached both changed lines on the
original tree. Keeping just that check also missed a separate caller
regression that returned zero for empty and singleton inputs. The wider
selection retained all three boundary checks.

## Evidence and limits

The [recorded report](selection-results.json) includes the two pinned
revisions, original blob IDs, one-based coverage per check, final change
points, selections, merge trees and outcomes. A local V8 inspector session
records block counters after each original check. Counters reset after
module initialization and between checks. The innermost matching range
at the first non-whitespace character of a replaced line is a coverage
proxy. It does not show which subexpression on that line was evaluated.

Each task replaces one line in a regular JavaScript file. A catalogue
entry must match the exact paths and base blobs on the recorded revision.
The loader confirms the direct import for two-file suites. Both selections
are fixed before Git merges. No test expectation or outcome goes into
selection. Each subset runs independently on the same Git objects and
must agree with the corresponding full results. A failure on either
isolated edit takes precedence over a failure after combining edits.

With the catalogue withheld, both selectors returned unknown and requested
zero checks for all 20 pairs. An unsupported change, ambiguous suite or
lack of coverage on either side also requires an unknown result. A broken
validation run or failed original invalidates the experiment. No outcome
can authorize dispatch or suppress a serialization recommendation.

The report reproduced byte for byte. An independent Python tally agreed
on the selected sets, results and costs. The prior calibration reproduced
the entire original report, including its missed scan expectation. The
exploratory grid also reproduced unchanged. This work used deterministic
local execution without a model or hosted provider. Only the pinned
fixtures and reviewed expressions are trusted. VM contexts isolate state
and cannot contain arbitrary untrusted code.

The suites and changes are controlled. Some edits share a provider or
caller. All isolated regressions were on the right. The results describe
only the selected contracts. Next test the wider rule on fresh edits
that insert lines, move code or change control flow across multiple files.
Include partial and stale coverage and compare conservative fallback
costs with the full suite before considering a runtime policy.

## Reproduce

Use Linux with Node 22.22.2, Git 2.43.0 and local copies of
[d3-array and Ramda](paired-edits.md#reproduce-grading-without-a-model).
The runner uses disposable Git copies and requires no listening inspector
port. Use the same Node build because V8 block boundaries may change.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/check-merge-selection.mjs "$projects" > "$out/selection.json"
cmp "$out/selection.json" docs/development/selection-results.json
node --test --test-concurrency=2 tests/merge-selection.test.js tests/merge-contracts.test.js
```
