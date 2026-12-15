# Bounded queries for the original module paths

Freeze this protocol before collecting timings. Repeat the
[listing limit study](limit-evaluation.md) on d3-array sets-b and Ramda
center-b. Run all nine checks together on each of the five Git trees,
with a fresh VM per tree and verified per-clone blob reuse per batch.

Use the following six conditions in each library.

1. Fit exactly 512 entries.
2. Exceed the entry limit by one.
3. Exceed 65,536 bytes by one.
4. Use the byte overflow and add an identity import in the caller edit.
   Keep the original regressions. Pin the changed caller blobs to
   `5033028ff0af022cc1a0b6b7af5ccb5e3a84adf7` for d3-array and
   `b06e7e60f40cf7539f5737f9eac8834ba16651cc` for Ramda.
5. Use the byte overflow and withhold the caller from the candidate list.
6. Use the byte overflow and supply candidates marked with the unpadded
   parent revision. Reject the entire stale list.

## Comparisons

Individual uses exact per-path Git queries. Recursive uses one bounded
listing per tree with individual fallback. Explicit discovers module
paths by loading the original graph in a separate VM using individual
reads. No edited tree, request outcome or cached byte from discovery
may enter the candidate set or warm up execution. Only original paths
are hints. Bind them to the project, base revision and base tree.
Query each requested tree independently with literal Git path arguments.
Cap the set at 96 paths and 16 KiB of path arguments. Keep the existing
listing limits, regular-file checks, source hashes and exact fallback
for malformed responses, stale candidates and uncovered imports.

Include fresh discovery in every Explicit batch. Measure it separately
and report the time excluding discovery as a secondary comparison.
Preserve all runs. Check original parent, listing shapes, edits, both
actual merge directions, all outcomes and ordered per-module evidence
against individual queries. Record query counts and individual fallback.
Require positive evidence of new modules on the edited trees.

Use two consecutive processes with reversed case order. Each case has a
fresh disposable copy, unsplit reference, warm-up per strategy and all six
permutations as paired rounds. Exclude fixture setup, actual merging,
correctness comparisons and formatting. Compare Explicit to each other
strategy on the same rounds. Report median and nearest-rank p95, paired
wins, median paired savings and cumulative savings. Require all controls,
five of six strict wins and positive total savings in each process for
a repeatable advantage per case and comparator. Keep the study offline.
