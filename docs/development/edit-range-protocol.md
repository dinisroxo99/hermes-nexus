# Proposed edit range evaluation protocol

Freeze the [new cases](../../scripts/benchmarks/edit-range-cases.json) and
this rule before collecting their predictions or Git outcomes. SHA-256
of the manifest in UTF-8 with LF line endings is
`2b40b27ad30074144bcf1dc8c62609fa42f3ae2beafa590cd765fba388ad50be`.
The [previous report](shared-path-results.json) at `351f679` has SHA-256
`c4a5380734b63544ba192ee2a030e33ab7daa821b67925483597b8910b8f51db`.
Keep its 32 original and 16 follow-up cases separate from the 20 fresh
pairs. The latter use 14 other files at the same two public revisions.
Some tasks recur within each group.

## Inputs and comparison

Measure the opportunity **after both proposed edits are available**.
This is a deterministic offline comparison of complete file replacements.
It cannot estimate the quality or availability of plans at assignment time.
Generate proposals from the frozen edits before creating task commits.
Do not pass case identifiers, category labels, merge outcomes, titles or
expected conflict paths to the range comparator.

First record the current Nexus HTTP policy, counting serialization or an
unverified shared-path advisory. Repeat the two older groups and require
the recorded predictions and Git results to match the previous report.
Compare to a proposed review order that deprioritizes only an advisory
for which **every** declared shared file has either an identical proposed
result or separated edits. Keep all serialization recommendations, actual
findings, grants and revalidation requirements. A lower priority counts as
silence for scoring missed textual conflicts. Count every pair including
those without alerts. No live behavior changes.

Require complete declared coverage, a shared repository and base commit,
matching proposal revisions and matching original text from that base.
For each file compare exact full results first. Otherwise take a single
conservative span between the common prefix and suffix of whole lines
for each edit. Require at least one unchanged base line between spans.
Treat touching lines and overlapping spans as candidates for review.
Do not lower priority for insertion-only or deletion-only changes based
on distance. Fall back to the existing policy on absent, stale, malformed,
over-budget or incomplete data, incompatible parents or a missing shared
path. Do not recover hidden paths from the Git oracle.

## Controls and decision

For each project include adjacent lines, a competing replacement, two
distant edits, and an identical change with another file. Also test a
missing proposal, stale proposal revision, incomplete proposal file set,
a deliberately undeclared competing edit and a real second parent with
an unrelated additional file. In the undeclared case only the second
left edit is disclosed to Nexus and the comparison. The actual change
to the omitted file is still committed and scored. Record the resulting
blind spot even if neither method can find it.

Run both request orders and [both Git merge directions](task-conflict-protocol.md).
Score each direction separately, counting each pair once. Report confusion
counts and precision and recall by group and project. Also count unchanged
serialization alerts, review reductions by reason, fallback cases and
shared misses. Require zero lost detections, unchanged serialization,
no new alerts and at least one fewer false alarm in **each** group in both
directions before recommending a separate opt-in priority experiment.
A failed control or disagreement between directions blocks that recommendation.
Preserve failed measurements. Keep the existing public contract and defaults.
