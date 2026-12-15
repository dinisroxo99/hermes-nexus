# Final blob range evaluation protocol

Freeze the [24 new pairs](../../scripts/benchmarks/final-range-cases.json)
and this rule before observing any predictions or merge outcomes.
SHA-256 of the UTF-8 manifest with LF endings is
`c60cf378b8b582ae5603b57c7926a15586da243f2b13cc19f9e730c2cc4e5528`.
The [previous report](draft-drift-results.json) at `20f593d` has SHA-256
`4b9be4ca0ebcb41fd891962d261f0d72ce2e2bfa1c16f32757af118ff928546c`.
Repeat both previous groups, retaining all 44 observations. Keep the 20
original and 24 draft-drift cases separate from the 24 fresh cases. The
fresh set uses eight other files at the same two public revisions.

## Decision and timing

Use the prior final inspection as the control. Test only whether existing
reviews can be deprioritized before merging. Treat a reduction as silence
for measuring missed textual conflicts. Retain every serialization
recommendation. Keep the original decision if there is no review, no new
or revised shared work, no common expected parent, incomplete evidence
or an unsupported input. Require both exact commits, their parents, raw
file changes and the actual revision of each checkout to match the final
inspection. Verify them again after reading the blobs. Never use titles,
case identifiers, labels, expected intervals or merge outcomes to make
the decision.

Compare all actual shared paths, including undisclosed ones. Read the
original and final blobs by object ID. Accept bounded UTF-8 text with
line terminators preserved. Identical whole-file results qualify. For
other edits use a longest common subsequence of whole lines. Keep priority
if any optimal matching can align the unchanged lines differently.

Compare two rules on the same verified data. One uses a single enclosing
base interval per side. The other compares every changed interval across
the two sides. Use half-open coordinates with insertions at a single gap.
Require at least one unchanged base line between intervals. Touching or
overlapping intervals retain priority. Every shared file must qualify.

## Cases and acceptance

Each project contributes an interleaved two-hunk change, a collision
in one hunk, adjacent lines, a nearby and a distant insertion, a nearby
and a distant deletion, ambiguous repeated text, identical bytes, two
insertions at one boundary, a declared edit that moves and a declared
collision. Ten cases per project add a previously undeclared path after
the first inspection. The earlier groups include stale and unavailable
observations and a harmless revision to a known shared path.

Apply the [draft checks](draft-drift-protocol.md) and [Git oracle](task-conflict-protocol.md)
in both directions. Count each pair once. Report false alarms, missed
conflicts, correct alerts, correct silences, precision and recall for
each policy, project and group. Compare each candidate directly to
the final inspection. Require no lost detections, new alerts or changed
serialization decisions in any group, all controls valid, agreement in
both directions and fewer clean reviews in both the prior draft-drift
group and the fresh group. Require a further reduction over the enclosing
interval on the fresh group for recommending the multi-hunk rule. No
improvement is required on the original 20. Retain failures and keep
all production behavior, grants and scheduling unchanged.
