# Cross-module contract study

Frozen before collecting answers on 14 December 2026. Test the same four new fork requests
on the two pinned libraries from the [prior comparison](paired-behavior-results.md).
Each [case](../../scripts/benchmarks/cross-cases.json) names a provider and a direct caller.
The task requires a new result from the provider while the caller preserves its public behavior.

## Inputs and comparison

One rotation of four arms per task per model. Keep Qwen2.5-Coder-Instruct 1.5B and 7B
Q4_K_M results separate. Reuse the pinned Hermes and llama.cpp CPU configuration, six threads,
seed 42, temperature zero, 65,536 context, 160 generated tokens, 110-second run budget,
135-second worker timeout and an empty tool inventory. Use a fresh server, session home and
detached clone per attempt. No retries for failed answers. Each arm appears once in each position.

All arms receive the same request, two source files, exact expression spans and permitted variables.
Give every arm the same 192-token ceiling for additional evidence measured with the matched
llama.cpp tokenizer. Never pad prompts. Record actual lengths. The ceiling applies to the evidence
string alone. Native counters measure complete sessions. A failed budget check blocks dispatch.

- Baseline supplies no additional evidence.
- Full renders the direct import as JSON with both source digests, provider and coverage.
- Compact summarizes the same direct import and coverage in one line.
- Adaptive adds operator-declared examples to the Compact line. Label the previous and requested
  output separately and include one provider behavior and one caller behavior to preserve.

This Full projection targets the dependency under test. Comparisons with earlier studies are
descriptive only. Compare Adaptive to Compact to isolate adding the labeled examples, subject
to the resulting difference in consumed tokens. Examples are public before inference. The
[grading checks](../../scripts/benchmarks/cross-acceptance.mjs) and reference edits stay out of all prompts.

## Verification

A proposal contains exactly two expression lines in provider, caller order. Use the existing
closed AST policy for each. Only trusted, case-specific aliases can expand to calls or member access.
A result alias must be evaluated exactly once. Reject invalid or unchanged edits before writing a
patch. Apply both together and verify the revision, index, changed paths and bytes before and
after testing. Grade both endpoints in a shared module graph. No writes by the model.

Run four controls on every task. Original sources must fail the requested change and pass
preservation. Changing just the provider must pass provider checks and break a caller check.
Changing just the caller must leave the new requirement unsatisfied. Both reference edits
must pass all checks. Run the unmodified upstream Mocha files separately as a compatibility diagnostic.

Primary outcome is first-attempt acceptance per arm. All new, provider preservation and caller
checks must pass. Failure of preserved behavior is a regression. Report caller failures separately.
Invalid or unchanged submissions fail the task with no regression observation. Keep unavailable or
incomplete trials unscored. Report tested patches, matched wins/losses, native token deltas and
the input digests. A single rotation cannot establish general engineering performance.
