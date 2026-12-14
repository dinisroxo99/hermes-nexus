# Held-out two-module comparison with named responses

Frozen on 14 December 2026 before collecting model answers. This study follows the
[format calibration](paired-format-results.md) and uses four [new requests](../../scripts/benchmarks/named-cases.json)
on d3-array v3.2.4 and Ramda v0.30.1. Each request changes one function in a study fork
while keeping its direct consumer compatible. Both modules and exact editable expressions
are given to every arm. None of the eight target or caller files was an edit site in the
previous studies. Some are transitive dependencies of other tasks. Use a fresh clone
per attempt and never combine patches.

## Comparison

Collect one first attempt per task and arm on each local Qwen2.5-Coder-Instruct model,
1.5B and 7B, Q4_K_M. Keep the two cohorts separate. Rotate the four arms so each appears
once in each position per model. Keep the same order across models. Reuse the pinned
[Hermes runtime and evidence projections](paired-cross-protocol.md), six CPU threads,
seed 42, temperature zero, 65,536 context, 160 output tokens, 110-second run budget,
135-second worker timeout, no tools, no retries and a fresh server and home per attempt.

Use the calibrated Named instructions and grammar root throughout. The answer must contain
`provider:` and `caller:` in that order on separate lines. The three tasks with a
`result` alias require exactly one unconditional invocation of the original provider.
For the percentile task only the probability argument in the caller is editable. The
call itself is fixed by the span. Report alias retention separately from the fixed call.

Only the following evidence varies within each task and model.

- Baseline supplies no additional context.
- Full provides the direct static import, both source hashes, provider and coverage in JSON.
- Compact names the import in one line and discloses partial coverage.
- Adaptive adds operator-declared examples of changed and preserved outcomes to Compact.

Apply the same 192-token ceiling to each evidence string using the corresponding tokenizer.
Never pad shorter inputs. Record actual lengths and total usage from the native counters.
The operator examples are public. Keep the grading assertions and reference answers out
of all prompts. The same examples cannot independently prove generalization to other inputs.

## Grading and decision

Verify the source blobs, prompt, evidence, grammar, revision, tool inventory and execution
records. Test the original, provider-only, caller-only and full reference for every task.
Original and caller-only must fail every new requirement. Provider-only must pass the
provider groups and break a caller assertion. Both reference edits must pass all checks.

Use the closed expression policy and exact file grants. Evaluate the provider and caller
in the same graph with [executable checks](../../scripts/benchmarks/named-acceptance.mjs).
A pass requires every new and preserved behavior. Invalid or unchanged proposals fail
without a patch. Unavailable sessions or grading failures remain unscored. Only tested
patches count toward observed regressions. Run both original Mocha files on the original
source, references and tested proposals as separate compatibility diagnostics.

Primary outcome is first-attempt acceptance per arm and model. Report syntax, calls,
executable patches, caller regressions, paired wins and losses and native token deltas.
Compare Adaptive with Compact to measure the observed effect of adding examples and with
Baseline to measure net utility. Treat all results as descriptive. Keep production defaults
unchanged. The new tasks prevent a causal comparison with the earlier response format.
