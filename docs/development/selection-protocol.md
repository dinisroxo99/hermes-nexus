# Selecting merge checks from baseline coverage

Freeze these comparisons and [the new cases](../../scripts/benchmarks/selection-cases.json)
before running them. Keep the prior clean merge measurements intact.
Use the same pinned d3-array and Ramda revisions and 20 new pairs across
six suites on ten distinct files outside the previous contract manifest.
Each suite contains an intended interaction, a compatible comparison
and an isolated regression. Each project adds a textual conflict.

Measure a structural review for every shared file or direct import.
Use all the checks of the matching suite as a behavioral reference.
Compare two selections from V8 block coverage of the original revision.
One keeps checks reaching either changed line. The stricter policy keeps
only checks reaching both. Use the first non-whitespace position of the
one replaced line per side. Require a unique catalogue match, a verified
base, and coverage of both sides in the selected set. Missing evidence
and empty selections are unknown. Separately withhold the matching
catalogue for each pair and require unknown with zero requests.

Record the decisions before merging and independently of the expected
outcomes. Compare both task orders and both Git directions. Use identical
isolated original, left, right and combined trees for every policy.
Run each selected subset and compare every result with the full run.
Exclude textual conflicts from behavioral scores. An isolated failure
takes precedence over a failure in combination. Count all clean pairs
for cost, including isolated failures. Report checks requested per pair,
executions on five trees, baseline profiling cost, missed interactions,
unknowns, isolated regressions and compatible pairs flagged.

A candidate must reduce the total number of requested checks, retain
every reference interaction and isolated regression, introduce no false
interaction, and avoid unknowns when the catalogue is present. A missing
catalogue must never imply compatibility. No statistical prevalence or
production policy change follows from this controlled evaluation.
