# Calibration after the scan mismatch

Freeze this follow-up before running it. The [primary protocol](merge-contract-protocol.md)
had one unmet expectation in 22 pairs. Keep its failure, measurements and
exit status intact. The exploratory grid of 125 nonnegative triples exposed
a tie-breaking problem in the merged scan implementation.

Recreate all 22 pairs and all previous checks from scratch. Add the same
81 inputs on each tree of both scan cases. Use every ordered list of
length four with values from {-1, 0, 1}. Expect the first index attaining
the minimum. This covers ties and negative values and shares no input
with the grid. It is a calibration on the same edits, with no claim of
generalization to new tasks.

Require exact reproduction of the primary report when the additional
results are removed. Compare tree IDs, predictions, merges and all
previous check results. Require every original expected classification
under the expanded contract, identical results in both merge directions
and a passing original, left, right and matched scan control. Publish a
separate summary with all failing inputs by tree. A mismatch fails this
validation. Keep both review policies offline regardless of the outcome.
