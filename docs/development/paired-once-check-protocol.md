# Supplementary caller grammar check

Fixed on 14 December 2026 after the primary [Once calibration](paired-once-protocol.md)
left one complete pair on each model. Do not retry those sessions, pool these data
with the primary sample or use this check to reverse its decision.

Revisit **both** tasks from the [original format calibration](paired-format-protocol.md).
Use fresh sessions for both Named and Once. Hold the Named prompt, aliases, projects,
model hashes, sampling settings, zero extra evidence, no tools, timeouts and grading
policy fixed as in the primary study. Run Named then Once for transpose and the
reverse order for isNil on each model. These cases are familiar development examples.
The exploratory check measures how the two grammars handle an existing null fallback
and an existing negated call. It cannot establish generalization.

Allow a trusted original call inside a negated anchor. Keep the same leading-operand
Once rule. Use the unchanged [behavior checks](../../scripts/benchmarks/calibration-acceptance.mjs)
and [additional direct invocation counts](../../scripts/benchmarks/once-check.mjs) for both
modules. Require one invocation on each of four probes per caller. Check all four
controls per task and run the original upstream files separately. Retain every first
attempt, report paired differences only on complete pairs and make no default change.
