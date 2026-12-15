# Executable contracts after clean Git merges

On 15 December 2026 both libraries showed the same failure. One task
replaced a preallocated range with an empty array that would grow as
values were written. Another used the array length as the loop limit.
Each passed alone. Together the loop ran zero times. Git merged both
pairs cleanly and the [separate interval rule](final-range-evaluation.md)
lowered review priority for both.

**Keep the rule offline.** The previous reduction in reviews was measured
against textual conflicts. Treating separated changes as independent would
have lost two behavioral warnings in this experiment.

## Primary measurement

The [frozen study](merge-contract-protocol.md) used 22 pairs, including
12 in the same file and 10 across a direct import. For each pair,
the two merge directions agreed on the outcome and on each available
merged tree, for a total of 44 Git ort merges.
Two pairs conflicted textually. Among the 20 clean pairs, two left edits
and two right edits already failed alone. Exclude these four from
interaction metrics even if additional checks fail in combination.

On the remaining 16 pairs, seven passed separately and failed together.
Nine passed the selected checks on every tree. The 400 Boolean results
cover original, left, right and both merge directions on the 20 clean
pairs. Mirror directions count once per pair.

| Signal on the 16 eligible pairs | Interactions flagged | Passing pairs flagged | Interactions missed |
|---|---:|---:|---:|
| Textual conflict alone | 0/7 | 0/9 | 7 |
| Final draft priority | 3/7 | 3/9 | 4 |
| Separate interval priority | 1/7 | 1/9 | 6 |
| Separate intervals or revalidation | 3/7 | 3/9 | 4 |

Final draft priority caught the two range failures and Ramda swap,
where the combined implementation mutated its input. Separate intervals
retained only swap. Counting a Nexus `revalidate` recommendation also
caught the Ramda increment and take failures. It still missed the two
range failures, d3-array adjacent pairs and the d3-array minimum after a
comparator change. A `reobserve` recommendation means the analysis was
inconclusive. None of these simulations grants permission to proceed.

**The primary expectation failed on one pair.** The
[original results](merge-contract-results.json) retain `controlsPass: false`.
Both d3-array scan versions returned index 1 on `[9,3,4]`. The changed
provider treated a zero-argument comparator as an accessor. The changed
caller supplied a rest-parameter comparator. Together they compared
each value minus its index, yielding scores `[9,2,2]`. The earliest
minimum happened to be the correct answer.

## Follow-up restricted to the same edits

The [exploratory grid](merge-scan-results.json) tested all 125 triples
over 0 through 4 on the identical scan trees. The combination failed 45
inputs. For example, on `[0,0,0]` it returned 2 instead of 0. No other
tree or matched control failed.

A [separately specified calibration](merge-calibration-protocol.md)
recreated all 22 pairs and added all 81 length-four sequences over
−1, 0 and 1 to both scan cases. It reproduced every byte of the primary
report with the new checks removed. The combination failed 59 inputs in
each direction, with zero failures on either isolated edit, the original
or the matched control. A separate index calculation reproduced both
failure sets.

The [calibrated results](merge-calibration-results.json) met all 22
expected classifications. They contain eight interactions and eight
compatible pairs. Final draft priority flagged three interactions,
separate intervals one and the broader signal three. This calibration
uses the same changes after inspecting the miss. Keep the primary totals
unchanged. Neither sample estimates the population frequency of failures.

## Validation and boundaries

The harness runs the real Nexus conflict handler on isolated linked
checkouts. It fixes both priorities before merging. The contract loader
reads regular JavaScript blobs from the recorded Git trees, verifies
their object IDs and follows relative imports. Each tree gets a fresh
VM context. Only the pinned libraries and reviewed fixture expressions
are in scope. VM contexts cannot safely contain untrusted code. A missing
module, thrown error, non-Boolean check, failing original or disagreement
between directions invalidates the run. No model or hosted provider is
involved in these deterministic checks.

After review, a rerun used neutral task names and included both textual
controls in the same-file subtotal. All other fields matched the initial
report. The regression test reconstructs its original digest. The prior
68-pair final interval report also reproduced byte for byte. The study
changes no endpoint, production policy, scheduling decision or grant.

Next compare targeted contract selection with reviewing every shared file
or direct import. Use fresh paired changes, account for unavailable
contracts and measure how many checks each strategy requests. Preserve
serialization and treat missing checks as unknown.

## Reproduce

Use Linux with Node 22.22.2, Git 2.43.0 and local copies of
[d3-array and Ramda](paired-edits.md#reproduce-grading-without-a-model).
The primary CLI returns 1 for the recorded expectation mismatch. Require
both that exit code and exact output. The other two commands must succeed.

```bash
set -eu
npm ci
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
run() { node --experimental-vm-modules "scripts/benchmarks/$1.mjs" "$projects"; }
status=0
run check-merge-contracts > "$out/primary.json" || status=$?
test "$status" = 1
cmp "$out/primary.json" docs/development/merge-contract-results.json
run check-merge-scan > "$out/grid.json"
cmp "$out/grid.json" docs/development/merge-scan-results.json
run verify-merge-contracts > "$out/calibrated.json"
cmp "$out/calibrated.json" docs/development/merge-calibration-results.json
node --test tests/merge-contracts.test.js
```
