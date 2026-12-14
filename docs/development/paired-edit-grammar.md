# Follow-up with constrained expression generation

This is a separate exploratory cohort, specified after seeing the original responses and before running
the follow-up. The [first protocol](paired-edit-protocol.md) remains the primary analysis. Its 16
completed sessions yielded 15 invalid submissions and one regression. Eight invalid submissions
wrapped unchanged code in a patch-shaped message. The other seven supplied function arguments.

Reuse all four frozen tasks and the same four-arm order once. Keep the model, engine, local server
configuration apart from the grammar, source files, exact prompts, context projections, budgets,
acceptance tests, controls and scoring rules. Make two coordinated changes for every arm.

1. Disable tools in Hermes and verify the effective tool set is empty. The prompt already contains
   all source text in the edit grant.
2. Require the local server to sample from [an expression grammar](../../scripts/benchmarks/edit-expression.gbnf).
   Substitute only the identifiers available at the requested anchor. The grammar supplies no reference
   solution or case-specific operators. It limits whitespace and syntax more than the scoring grammar.
   Keep the same independent AST validator and allow unchanged answers to fail as before.

Record this cohort under distinct session IDs and a new output directory. Compare every prompt
and evidence digest across corresponding rows. Report acceptance, regressions, missing trials and
native usage within each cohort. Never pool them or use the second run to replace the first.
Any difference between cohorts confounds tool availability and decoding. It cannot identify an
effect of either change alone.
