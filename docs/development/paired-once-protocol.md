# Calibration of a single unconditional invocation

Frozen on 14 December 2026 before running the models. The [Named study](paired-named-results.md)
found three missing and eight duplicate invocations. Compare its original Named grammar with
Once, an alternative caller rule using **the same Named prompt**. Keep the provider grammar,
labels, allowed variables, source files, requests and maximum output identical. Add no context,
tools, examples, feedback or retries. Grade every first attempt and retain interruptions.

## Design

Use [two new development tasks](../../scripts/benchmarks/once-cases.json), one per independent
repository. In d3-array, return twice the sample standard deviation while keeping Scott bin
counts stable. In Ramda, return null from filter on empty native arrays while preserving
reject. Cover mutation during a predicate, currying, falsy dispatch results and transducers.
Custom methods returning null or undefined are outside this second request. Neither task
appeared in prior comparisons. Reserve separate tasks for future evidence measurements.

Run Named then Once for d3-array and Once then Named for Ramda, once per local
Qwen2.5-Coder-Instruct Q4_K_M model, 1.5B and 7B. This gives eight isolated sessions in
four matched pairs. Reuse the pinned Hermes and llama.cpp setup from the [format calibration](paired-format-protocol.md),
six CPU threads, temperature zero, seed 42, 65,536 context, 160 output tokens, a 110-second
run budget and 135-second worker timeout. Use a fresh clone, server and home per attempt.
Runtime interruptions are unscored and missing native counters remain unknown.

## Grammar and independent checks

Once puts the trusted `result` alias first, with an optional unary operator, and removes it
from the remainder of the caller expression, including nested groups and conditional branches.
That operand is evaluated before any short circuit. This intentionally excludes some otherwise
safe expressions. The guarantee applies to complete, valid replacements at the edited call
site. It says nothing about whether an enclosing function reaches that site. Exclude tasks
editing only a call argument. A call to a curried function means a fully supplied invocation.

Apply the same closed AST and exact two-file edit checks to both arms. Reject missing,
duplicate and conditional aliases. A reply leaving either edit unchanged fails before execution.
Grade the [four groups](../../scripts/benchmarks/once-acceptance.mjs) together. The original
caller imports a counted wrapper of the real patched export. Count invocations independently
of returned values. Require all change, provider preservation, caller preservation and dynamic
invocation checks to pass. Run the unmodified upstream Mocha files separately as a compatibility
diagnostic on originals, references and all tested proposals.

Before collecting, verify original, provider-only, caller-only and full reference controls.
The original and caller-only controls must fail every new requirement. Provider-only must pass
the provider checks and break some caller checks. Originals and references must preserve every
call count. Reference edits must pass all groups. Keep all grading assertions and controls out
of prompts.

## Decision rule

Report shape, syntax, unconditional alias retention, testable patches, invocation failures,
caller regressions, first-attempt acceptance and native token deltas by model. Compare only
scored pairs. Require both complete rotations for a decision. A feasibility gain requires
every Once answer to retain exactly one unconditional alias, no failed invocation probes and
strictly more retained calls than Named. Advance Once to a future evidence comparison only
with that gain, at least one paired acceptance win and no paired loss. Otherwise keep Named.
Never change production defaults from this small development sample.
