# Two-module changes and preserved behavior

The [protocol](paired-cross-protocol.md) specifies four new fork requests. Each changes the
behavior of a real function in d3-array or Ramda while keeping its direct caller compatible.
Both files are supplied. This evaluates bounded editing after discovery.

## Opt-in change contract

[buildChangeContractBrief](../../src/lib/change-contract-brief.js) accepts the same registered
project and options as the [static import brief](../../src/lib/static-import-brief.js).
The operator supplies one requested change and one to six preservation examples.

```js
const brief = buildChangeContractBrief(projectId, {
  target: "src/count.js",
  caller: "src/threshold/sturges.js",
  examples: {
    change: ["count([null])", "0", "undefined"],
    preserve: [["count([0])", "1"], ["thresholdSturges([])", "1"]]
  }
}, options);
```

The brief binds the two source hashes to the revision and the direct static import witness.
A direct import establishes a file relationship. It cannot prove the function is called at
runtime. Coverage stays partial. The operator's declarations have their own digest and
`operator_declared` origin. These are bounded strings for display. Nexus never executes
them or uses them as write authorization. Their correctness is the operator's responsibility.

Use `brief.compact` for the structural statement or `brief.text` for that statement plus
the labeled before, after and preservation examples. Both paths must pass the context filters.
Missing direct evidence, conflicting examples, instructions outside the allowed syntax or an
oversize brief stop construction. The default is 768 UTF-8 bytes with an allowed range of 128
through 2,048. An example cannot be dropped to make the brief fit. This producer is opt-in.
It leaves ordinary context selection and Hermes runtime configuration unchanged.

## Collect locally

Use Linux with Node 22, Python 3.12 and Git. Prepare the [pinned projects](paired-edits.md#reproduce-grading-without-a-model)
and the [same two model files and Hermes checkout](paired-behavior.md#collect-the-comparison).
Keep the matching `llama-tokenize` next to `llama-server`. The [collector](../../scripts/benchmarks/cross_sessions.py)
checks the model, engine and tokenizer digests. The 192-token ceiling covers the added evidence
only. Model usage comes from native session counters. Always use new output directories.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/cross_sessions.py --projects ../edit-projects \
    --model-size "$size" --hermes ../hermes-clean --python /path/to/venv/bin/python \
    --llama-server /path/to/llama-server --gguf "../coder-${size}.gguf" \
    --retain-sessions --output "../cross-$size"
done
```

The runner records the scheduled attempts before dispatch and checkpoints the report after
each one. A failed preflight prevents inference. A local server and a tool-free Hermes agent
produce each answer in a fresh checkout. The grammar uses distinct variable lists for each
expression. It can still yield invalid proposals. Keep session databases private.

## Grade without a model

For the optional compatibility diagnostic prepare a dedicated tool directory with the two
[upstream dependencies](paired-edits.md#check-original-project-behavior-separately).
Omit `--tools` to skip Mocha. Omit `--sessions` to replay public records. Only private replay
can verify native counters, model, tool count, first user message and final answer.
The private database stores a base prompt. The extra system context is ephemeral, so its
dispatch digest cannot independently prove delivery to the model.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/grade_cross.py --projects ../edit-projects \
    --proposals "../cross-$size/proposals.json" --sessions "../cross-$size/sessions" \
    --tools ../edit-tools --output "../cross-graded-$size"
done
python3 -B -m unittest discover -s tests -p 'test_cross*.py'
node --test tests/change-contract-brief.test.js tests/cross-*.test.js
```

The [grader](../../scripts/benchmarks/grade_cross.py) rebuilds the two files, evidence and
instructions from the trusted manifest. It checks hashes, session bindings, order, model settings
and the recorded token bounds. Recomputing the evidence token counts requires the matching
model and tokenizer. The grader independently verifies the two expressions, expands trusted
aliases and checks the exact file and Git changes before and after the tests. A valid answer
must retain any `result` call exactly once, unconditionally. Invalid and unchanged answers
produce no patch. Interrupted sessions remain unscored.

Inspect `report.md`, `edits.csv`, `result.json`, `patches/` and `references/`. The report
separates provider and caller regressions. Mocha uses eight unmodified upstream files and
can disagree with a changed fork requirement. The [supplemental sweep](../../scripts/benchmarks/cross-sweep.mjs)
was added after collection began. It checks 2,200 inputs and assertions across all four
reference patches, including custom iterators, count boundaries and out-of-range indices.
It records the first eight failures and a digest over the full failure list for each tested
patch. Neither diagnostic alters primary scores. Use only the pinned trusted projects.
The expression validator, isolated clones and VM checks do not provide host confinement.
