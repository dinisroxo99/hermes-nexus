# Timing verified contract selection

Freeze [eight pairs](../../scripts/benchmarks/timing-cases.json) and this
protocol before timing. Use the same two public revisions as the
[fallback study](fallback-evaluation.md). Both suites in each library
are new to the merge contract studies. Each suite has eleven checks,
including one 32,768-element input. Preserve slow results and failed
controls. Do not select or drop runs based on elapsed time.

## Run design

Run two independent Node processes serially on one host. Use a fresh
disposable repository for each project in each process. Reverse project
order in the second process. A batch is all four pairs of one project,
with two tasks per pair. Require real clean Git ort merges in both
directions, a passing original and all expected classifications.

Compare four arms on exactly the same Git trees and named checks.

- Full runs every check in the affected suite.
- Intact selects checks reaching either changed line from a verified
  original coverage record.
- Partial removes one trace from the second suite. That suite must fall
  back in full. The first must keep its intact selection.
- Stale substitutes a different revision in both records. Both must
  fall back in full.

Freeze the selection before either merge. Use an untimed full reference
and one complete warm-up round in every arm. Recompute the same selection
on the immutable receipts during every timed batch. Check agreement with
the pre-merge decision and compare each result with the reference outside
the timed work. A wrong subset, missing result, wrong tree, lost failure
or changed verdict disqualifies a recommendation.

## Timing and interpretation

Use a monotonic clock. Measure a fresh coverage profile and trusted index
separately on eight iterations per project. Include the same baseline
contract evaluation, inspector setup, reads and teardown each time.
Keep project provisioning out of that interval. Record the first setup
sample and the whole distribution. Do not run competing benchmarks.

In each process run eight paired rounds. Use a balanced four-arm order
with each arm in every position and every ordered transition represented
once within four rounds. Repeat with the order of rounds reversed.
Include routing, optional coverage decisions, Git object reads, fresh
VM creation and all five trees in the batch cost. Exclude fixture
construction, task observation, actual merging, correctness comparisons
and report formatting from all arms. Retain all measured durations.

Report median and nearest-rank p95 for each project, arm and process,
paired wins and median paired savings. Charge the first measured setup
once to report the cumulative difference versus full after one, four
and eight batches. Record the earliest observed batch count after which
the cumulative saving remains positive through batch eight. Also show a
warm profile with no setup charge. A repeatable advantage requires a
correct arm to win at least six of eight paired rounds and recover its
setup cost by batch eight in each process on the same project. Do not
extrapolate beyond the measured horizon or enable a runtime policy.
