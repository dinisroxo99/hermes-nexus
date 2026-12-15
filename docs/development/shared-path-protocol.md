# Shared path advisory evaluation protocol

Freeze the [16 new pairs](../../scripts/benchmarks/shared-path-holdouts.json)
before testing either implementation. SHA-256 of the UTF-8 manifest with LF
line endings is `f26750c555f2e359690b14035bd8c485a057d73bf6d0b60d92e9ce8c9b3587d4`.
The two pinned revisions are unchanged. No target file in the new pairs
appeared in the [original manifest](../../scripts/benchmarks/conflict-cases.json).

Use the [previous Git oracle](task-conflict-protocol.md) and identical request
settings. Keep the 32 development pairs and 16 new pairs separate. The
development outcomes are known. Compare the previous handler at `22616ac`
with the new version on identical task intents. Preserve the existing
serialization, revalidation, overlap and unknown results. Compare both request
orders and merge directions, counting each pair once. Retain all abstentions.

## Decision rule

The baseline alert is a recommendation to serialize. The combined alert counts
either serialization or the new, explicitly unverified shared-path advisory.
Count a recovered conflict only if the baseline was silent and Git reported
an actual conflict. Count a new false alarm only if the additional alert
corresponds to a clean merge. A warning about a dependency alone never triggers
either policy. Test each cohort independently.

With no operator cost ratio supplied, use one additional clean-merge review
per recovered conflict as the maximum burden. Also require the combined
precision to fall by no more than five percentage points from the baseline.
Require at least one recovered conflict and no lost baseline alerts. A missing
precision denominator makes the comparison inconclusive. Require both cohorts
to pass before describing the trade-off as acceptable. These are exploratory
evaluation thresholds. They do not authorize any scheduling or runtime change.

Report confusion counts, precision, recall and the number of cases without
a signal. Report clean shared-file merges separately. Check that the advice
does not promote a missing, stale or mismatched observation to a verified write.
Do not tune the rule or the manifests after observing the new outcomes.
