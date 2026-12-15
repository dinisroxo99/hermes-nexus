# Contracts on clean merges

Freeze this design before running the study. Use the same two public
revisions and the same conflict handler and Git harness as the
[final interval study](final-range-evaluation.md). Leave that study intact.
The new sampling unit is one pair of controlled edits. The two request
orders and merge directions are consistency checks.

On each library, use two same-file suites and two provider/caller suites.
Each has one intended interaction and one compatible comparison sharing
the left change. For range construction, the first draft on the left
targets another file and the last replaces it. Include a right-side
regression and a textual collision there. For one provider include a
left-side regression. Freeze all edits and Boolean checks together in
[the manifest](../../scripts/benchmarks/merge-contract-cases.json).
The checks cover a limited part of each API, including input preservation,
coercion and edge cases. They are identical on every revision of a suite.

1. Record Nexus observations in both orders and the final draft and
   separate interval priorities before merging. Keep case expectations
   and checks out of the predictions.
2. Run Git ort both ways. Require identical outcomes and identical tree
   IDs on clean merges. A textual conflict has no combined score.
3. For each clean merge run every check on the pinned original, the two
   exact final commits separately and both merged trees. Load only their
   Git blobs. A bad base, an incomplete run, a loader error, an exception
   or disagreement invalidates the comparison. Never infer an interaction
   from an infrastructure failure.
4. Any individual failure takes precedence, even if the merge repairs it.
   An interaction requires two passing sides and a failing combination.
   Record failures by check. Keep textual conflicts and individual failures
   outside the behavioral confusion matrices.
5. Require all 22 expected classifications, matching inputs and outputs in
   both orders, and reproducible results. Compare the two offline policies
   with a text-only policy that gives no warning after
   a clean merge. Also count a broader Nexus signal that
   includes revalidation. A single missed interaction rules out treating
   silence as proof of compatibility. A lost interaction rules out relying
   on separated intervals alone to lower priority for this sample.

These are deliberately selected counterexamples and controls. Do not infer
prevalence, promote a policy, change grants or alter dispatch from the study.
