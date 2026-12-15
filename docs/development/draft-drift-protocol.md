# Draft drift evaluation protocol

Freeze the [24 new pairs](../../scripts/benchmarks/draft-drift-cases.json)
and this decision before measuring any task or merge. The UTF-8 manifest
with LF endings has SHA-256 `dcb1d89fde682857176031954231d190cc18aa3af1a1fa8dc792763e5d51e4c6`.
The [previous report](edit-range-results.json) at `2e20bef` has SHA-256
`76e3b110e4329ef975fc8af554391224d0fd157002b7c99357cae6c2765c36a5`.
Replay its 20 most recent cases including the two undisclosed writes.
Preserve the other 48 records and keep the two measured groups separate.
Use the same pinned public d3-array and Ramda revisions. The new group
uses 14 files absent from all three earlier groups.

## Observations

Compare these four review decisions against the same final Git merge.

1. Nexus requests serialization or emits shared-path advice.
2. The [earlier range simulation](edit-range-evaluation.md) lowers the
   priority of eligible advisories using only the initial proposals.
3. Inspect the first pair of isolated draft commits once.
4. Inspect the exact draft commits about to enter the Git merge.

At each inspection independently compare both single-parent commits to
their own parents. Bind to the expected base revisions, explicit path
sets and exact proposed Git blob identities. Only retain a priority
reduction if both drafts still match. Restore the original alert when
evidence changes, is stale or is missing. In addition request a review
for a newly observed shared path absent from one or both declarations
when both observations are usable and share a pinned base. Preserve all
serialization recommendations. Use no case labels, hidden manifest edits
or Git merge outcomes to make this decision. No automatic action follows.

Record the initial predictions before task commits exist. For a late
change use two isolated single-parent versions of the draft. The last
version supplies the commits for both merge directions. Make all review
decisions before merging either way. Check both task orders and retain Git
exit status, merge state and unmerged index validation as in the
[Git oracle](task-conflict-protocol.md). Never count directions as
independent pairs. Preserve HTTP failures and missing evidence.

## New controls and decision

For each project use unchanged distant, identical and competing edits,
an omitted conflicting file and an omitted clean shared file, an edit
moving from a separated proposal into a collision, an initially identical
draft that later diverges, a harmless revision, a different actual parent,
one unavailable draft, an unrelated path substitution and a late
undeclared collision. The unavailable draft remains unavailable at both
checks. Withhold its evidence even though Git can merge its commit.

Require recovery of both previously missed conflicts. For the new group
require at least one additional detection over the initial range simulation
and at least one over the single inspection. For each group and direction
require no lost range detections, unchanged serialization and at most
one extra clean review per recovered conflict relative to the initial
range simulation. Report any regressions relative to the original path
alerts separately. Require all control conditions and directional checks
to pass. A failure prevents recommending further integration. Keep the
study offline, preserve the original artifacts and report the limitations
without tuning the manifest or trade-off rule after seeing outcomes.
