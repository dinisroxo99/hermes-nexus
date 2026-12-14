# Response format calibration

Frozen before the first calibration session on 14 December 2026. This is a separate
development set following the [two-module comparison](paired-cross-results.md).
No earlier answer is retried or rescored. The two new [tasks](../../scripts/benchmarks/calibration-cases.json)
use the same pinned upstream projects. A zero-row transpose now returns null while zip
keeps its empty array. An empty string now satisfies isNil while isNotNil retains its
previous meaning. The fork intentionally breaks the usual complement for this one value.

## Matched comparison

Use one fresh Hermes session per task, format and model. Keep the two Qwen2.5-Coder-Instruct
Q4_K_M models separate. On each model run d3-array with Lines first, then Named. Reverse
the order on Ramda. Use identical source bytes, requests, replacement spans, variables,
trusted aliases, tool-free settings and no extra evidence. Only the format instructions
and grammar root differ. In both formats the model returns exactly two expressions.

- Lines uses the original numbered instructions and two unlabelled lines.
- Named requires the exact prefixes `provider:` and `caller:` in that order. Strip the two
  prefixes once before running the same AST and patch checks.

Reuse the local [session settings](paired-cross-protocol.md) including six CPU threads,
seed 42, temperature zero, 160 output tokens and no retry. Retain private session counters.
Never send reference edits or grading checks to the model. The same deterministic grammar
body, AST policy and call requirement apply to both formats. The trusted alias `empty` expands
to a fresh array literal. The `result` call must occur exactly once and unconditionally.

## Measures and decision

For each first attempt report the format shape, syntax under the closed expression policy,
required call preservation, changed executable pair, caller regressions and full acceptance.
A failed syntax check makes call preservation unknown. Invalid and unchanged pairs fail
without a patch. An incomplete session or grading error stays unscored. Report total native
tokens and descriptive paired counts. Verify the original, provider-only, caller-only and
complete reference controls. Use the original Mocha tests as a separate diagnostic.

Recommend Named for a future held-out comparison only if it yields more executable pairs
across the four matched comparisons, loses no previously accepted task, and neither model
produces fewer accepted tasks. Otherwise retain Lines pending further calibration.
Any selection requires all eight sessions and complete controls. With no accepted task in
either format, report feasibility only and defer the next evidence comparison until the
chosen format demonstrates executable acceptance on additional development tasks.
Leave production defaults and the historical comparison unchanged.
