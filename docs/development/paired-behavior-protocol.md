# Adaptive behavior evidence study

Frozen before inference on 14 December 2026. Use four new functions in two previously studied
projects. These are requested changes in disposable forks. The [manifest](../../scripts/benchmarks/behavior-cases.json)
pins the two repositories, exact return expressions, requests and permitted identifiers.
The [executable checks](../../scripts/benchmarks/behavior-acceptance.mjs) and independent reference
expressions stay out of the evidence and model inputs.

## Two separate model cohorts

Run one complete rotation of the four strategies for each model, in the same order. Use the same
Hermes revision, CPU engine, six threads, 65,536 context, 160 output tokens, temperature zero,
seed 42 and the same time limits. Use Qwen2.5-Coder-Instruct Q4_K_M at 1.5B and 7B, with independent
model digests. Both use the previous constrained expression grammar and an empty tool inventory.
Start each session with an isolated home, fresh server and detached copy at the named revision.
Use the same task text, full target file and return-expression anchor for every strategy.
Deliver evidence through the same ephemeral system prompt field. Compare user prompt and evidence
digests across models. Do not retry failed answers, pool the cohorts or choose a model by outcome.

| Arm | Additional evidence |
|---|---|
| Baseline | None |
| Full | Original Context Pack and Impact projection |
| Compact | Original compact rendering of that projection |
| Adaptive | Prior behavior inferred from matching test assertions, including edge cases and available signatures |

Adaptive inputs come from the original project snapshot only. Use up to 768 UTF-8 bytes.
Label all examples as prior behavior. The request overrides incompatible examples.
A test can demonstrate old behavior that the requested change replaces. Record the test path,
line, file digest, selection reason, coverage and omissions separately from rendered evidence.
A missing example cannot establish safety. No reference answer, private check or test execution
result is a model input.

## Outcomes

Apply the [existing grading rules](paired-edit-protocol.md) to a unique return expression.
Require all new checks and all preserved behavior. Track original upstream expectations separately
for these four intentional contract changes. Run the existing Mocha test files as a secondary
comparison. Require the original implementation to fail every new assertion and pass all
preservation and sampled upstream checks. Require reference patches to pass before scoring answers.
Verify the exact edited file, revision and grant before and after executing tests.

Primary outcome is first-attempt acceptance per arm per model. Compare paired wins and losses,
regressions on tested patches, unchanged proposals, missing observations and median total token
differences from baseline. Report timing descriptively. A single rotation per model cannot establish
a general benefit. The experiment controls file discovery and does not evaluate autonomous edits,
unrestricted runtime confinement or the effect of replacing structural evidence in isolation.
