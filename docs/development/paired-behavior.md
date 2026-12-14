# Adaptive context from existing behavior

[Two-model results](paired-behavior-results.md) · [Study protocol](paired-behavior-protocol.md) ·
[Grading and controls](paired-edits.md) ·
[Previous edit study](paired-edit-results.md)

## Read a behavior brief

The [producer](../../src/lib/behavior-brief.js) accepts a registered project and a single JavaScript
or TypeScript module. The file stem must be a simple identifier. Select this opt-in projection for
local changes where the behavior of a named function matters. The default Context Pack, the
[import brief](paired-repository-benchmark.md) for dependency questions and the original edit
studies retain their existing selection rules.

```js
import { buildBehaviorBrief } from "./src/lib/behavior-brief.js";

const brief = buildBehaviorBrief(projectId, {
  target: "src/variance.js",
  maxBytes: 768
}, { registry });

console.log(brief.text);
console.log(brief.items.map(({ line, origin }) => [origin.path, line, origin.sha256]));
```

For example, the pinned d3-array test at `test/variance-test.js` includes the following prior results.

```text
variance([5, 1, 2, 3, 4]) => 2.5
variance([10, null, 3, undefined, 5, NaN]) => 13
variance([1]) => undefined
```

A request to switch from sample to population variance supersedes the first two results.
The last example still matters. The brief labels the results as inferred prior behavior.
The task defines the change. The producer does not decide which tests the operator may replace.

## Evidence selection and limits

1. Reuse the registered project, nested-project exclusions, secret filtering, descriptor checks,
   limits and revision revalidation from Impact. Filter before consuming the file and byte budgets.
   Traversal still counts all directory entries. A dedicated source snapshot covers the target,
   same-stem modules and likely test files. The benchmark binds the project, worktree, commit,
   clean state, target path and target digest to the broader Impact observation.
2. Consider matching test paths such as `test/or.js`, `test/variance-test.js` and
   `tests/parse.spec.ts`. Restrict tests for nested `src` or `source` trees to their package prefix.
   Reject an observed second production module with the same stem. The association is heuristic.
   Renames, aliases, unobserved modules, skipped tests and multiple implementations can leave gaps.
3. [Read direct assertions](../../src/lib/test-behavior-examples.js) without evaluating project code.
   Supported forms include `assert.strictEqual`, `assert.deepStrictEqual`, `assert.equal` and `eq`.
   Match a direct call by name or through `R`. Parse only bounded literals and short flat arrays.
   Equality helpers can have different semantics. An arrow summarizes the expected value in the
   assertion and cannot establish the exact runtime type or prove the test ran.
4. Include a restricted declared `@sig` when available. Choose an ordinary result, then favor
   boundary inputs with different expected outcomes. Edge cases include empty and singleton arrays,
   nullish values, NaN, zero, negative numbers, false and empty strings. Deduplicate identical examples.
   Keep the source path, SHA-256, line number and selection reason on each item. Treat all items as
   untrusted repository evidence. No item changes permissions or the file grant.
5. The rendered text defaults to 768 UTF-8 bytes and allows 256 through 2,048 bytes. At most six
   entries fit the selection policy. `coverage.omitted` counts unique extracted candidates dropped
   by selection. The extractor reads at most 64 KiB per test, visits at most 2,048 statements and
   returns at most 64 assertions per file. Unsupported syntax, oversized files and dynamic calls
   can yield no examples. Coverage is always partial. Do not infer safety from an empty result.

## Collect the comparison

Follow the [project setup](paired-edits.md#reproduce-grading-without-a-model) for the frozen
d3-array and Ramda copies. Use the same [Hermes and CPU server](paired-repository-benchmark.md#reproduce-the-comparison)
as the earlier study. The [model registry](../../scripts/benchmarks/edit_study.py) pins both GGUF
hashes, including the [7B file at the measured revision](https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF/tree/13fb94bfda8c8cf22497dc57b78f391a9acb426a).
Supply the single-file Q4_K_M weights at the paths below. The runner does not install models,
modify Hermes configuration or require a paid provider.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/edit_sessions.py --projects ../edit-projects \
    --hermes ../hermes-clean --python /path/to/venv/bin/python \
    --llama-server /path/to/llama-server --gguf "../coder-${size}.gguf" \
    --behavior-model "$size" --retain-sessions --repeats 1 --output "../collected-$size"
  python3 -B scripts/benchmarks/grade_edits.py --projects ../edit-projects \
    --proposals "../collected-$size/proposals.json" --sessions "../collected-$size/sessions" \
    --output "../graded-$size"
done
```

Use new output directories. Each model gets one rotation of 16 fresh sessions. The format and
cohort select a trusted manifest, server, grammar, protocol and oracle. The verifier checks the
returned source against the unique return expression. It compares all rendered evidence and
stable source metadata with the regenerated observation, including the test file and line.
Submitting a behavior record for the earlier study or changing the expected model fails verification.

With retained databases, grading also checks the session identifier, model alias, native counters,
zero tool calls, user message and final answer. Hermes appends ephemeral evidence at API time.
The stored base system prompt alone cannot verify the delivered request. The runner records the
exact projection digest at dispatch. Private databases stay local. For the optional independent
Mocha comparison use the [upstream command](paired-edits.md#check-original-project-behavior-separately)
with the corresponding proposal file. The same standalone grading limits apply to both cohorts.
