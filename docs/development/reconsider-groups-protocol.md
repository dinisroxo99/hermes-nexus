# Reconsidering a group after an individual read

Freeze this comparison before replay. The [import order study](import-order-evaluation.md)
predicted 13 additional reads for one blocked Demand group on the largest
PDF.js graph. Use the same [static orders](import-order-traces.json)
and verify the [original report](import-order-results.json) first.

For Sized, Ends, Fence and Demand compare the original decision to
read a blocked group individually for the rest of the visit with this
opt-in change. When outstanding payload plus the incoming group would
exceed 262,144 bytes, read only the triggering member individually.
Remove it from the candidate group and recalculate both budgets.
Reconsider the remaining members in their original packing order on
the next demand for a member. Repeat as necessary. A singleton stays
individual. A rejected or malformed reply still requires exact reads
for all remaining members. Never retry a failed batch.

Keep 24 objects per group, the 64 KiB large-object threshold, the
independent 256 KiB framed reply and pending payload limits, complete
reply validation and per-visit pending state. No path permissions or
installed plugin behavior change. Use a fresh reader for every trial.
Do not execute upstream code or time the simulated visits.

Preserve each policy's paired results across the four primary orders
per root and separately across the 64 priority orders per root. Count
object reads, extra calls beyond one per original group, distinct
blocked groups, blocked attempts, groups subsequently admitted,
peak pending payload and modeled pipe bytes. Count one long listing,
all batch stdin and all object stdout. Report improvements, ties and
regressions in calls alongside median and nearest-rank p95. Check
the 29-path root separately. Record any increased peak or traffic.
Claim a consistent reduction for a policy only if both sets have
lower totals with no paired regression and every control passes.

Use synthetic buffers of the original lengths with unrelated flat
names. Verify request order, admission and delivery against a separate
reconstruction using the original object metadata. For primary orders
also check both policies for handling blocked groups in disposable
Git repositories with inert synthetic contents. Preserve the baseline
and report any failures. This is a feasibility study on static orders.
