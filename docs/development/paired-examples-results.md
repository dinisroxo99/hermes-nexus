# Executable examples on two-module changes

On 14 December 2026 the Examples arm made one more edit testable at 7B. **Neither arm
produced an accepted change.** Both 1.5B attempts on Ramda stopped for repetition. The
[frozen rule](paired-examples-protocol.md) leaves the comparison incomplete. Keep Compact
as the control and Named as the grammar. The study changes no production defaults.

## Matched first attempts

Each question began with a verified direct import, followed by the same request, both source
files and the same two edit sites. Examples added three executable checks after the import
line. Both arms used local Qwen2.5-Coder-Instruct Q4_K_M under Hermes with tools disabled.
Each row compares the first attempt from each arm. Totals include input, cache and output
tokens as recorded by Hermes.

| Model | Change and direct consumer | Compact | Examples | Total tokens, Compact → Examples |
|---|---|---|---|---|
| 1.5B | `leastIndex` → `scan` | Regression | Same patch | 1,031 → 1,066 (+35) |
| 1.5B | `mean` → `median` | Repetition stop | Repetition stop | Unknown |
| 7B | `leastIndex` → `scan` | Repeated call | Same invalid answer | 1,038 → 1,080 (+42) |
| 7B | `mean` → `median` | Unchanged | Regression | 1,403 → 1,476 (+73) |

All six completed replies parsed as Named expressions. Both 7B d3-array replies used the
provider result three times. The 7B Compact answer on Ramda repeated both original
expressions. These three replies failed before patch execution. The remaining three passed
all 15 invocation probes and failed all nine visible post-change checks. Each broke at
least one hidden caller check. Each completed turn used one model call. Both stopped turns
reported two worker calls with no positive persisted token counts. Neither interruption
counts as a failed patch or as zero tokens. No session was retried by the study.

### A missing index in d3-array

The request changes only the missing index on the comparator path to null. The delegated
unary accessor keeps its original −1 sentinel. `scan` must continue to return undefined
for either kind of miss and preserve zero as a valid position. The example prefix added

```js
leastIndex([null,NaN]) === null
scan([null,NaN]) === undefined
scan([2,8]) === 0
```

Both 1.5B replies instead converted the index and the provider result to booleans. Each
failed all five change checks and ten of eleven caller checks. The reference returns
`min < 0 ? null : min` on the comparator path and uses `result ?? -1` in the caller.

### An inconsistent unit conversion in Ramda

In the fork, mean returns KiB and median still returns bytes. At 7B the Examples response
multiplied the arithmetic mean by 1,024 and multiplied again in the caller. It failed all
seven change checks and seven of ten caller checks. The reference divides by 1,024 in
mean and multiplies by 1,024 in median. Empty median still returns NaN without invoking
mean. The experiment covers small integer byte counts and selected coercions.

## Controls and evidence

The [projection](../../scripts/benchmarks/example-probes.mjs) accepts a narrow set of
single-array calls with literal arguments. It checks the operator's declared outputs by
calling the pinned exports directly. It never evaluates arbitrary example strings. The
visible inputs and expected results are separate from the [hidden checks](../../scripts/benchmarks/example-acceptance.mjs).
Examples run on the original and the reference before dispatch. Later visible diagnostics
cannot change the hidden score. A missing diagnostic still blocks a reference.

| Task | New behavior | Provider preserved | Caller preserved | Call counts | Caller failures with provider only |
|---|---:|---:|---:|---:|---:|
| d3-array | 5 | 8 | 11 | 5 | 3 |
| Ramda | 7 | 6 | 10 | 5 | 7 |

Originals and caller-only controls failed all 12 new requirements. Provider-only controls
passed all provider checks but broke ten caller checks. Full references passed 57/57
assertions, including one intentional zero-call bypass. The four upstream Mocha files
passed 20/20 on the original trees. Both references preserved all nine upstream caller
tests and deliberately changed four original provider expectations. Full library suites
were outside this study.

| Model | Attempts and native counters | Controls and scores |
|---|---|---|
| 1.5B | [Proposals](paired-examples-1.5b-proposals.json) | [Outcomes](paired-examples-1.5b-outcomes.json) |
| 7B | [Proposals](paired-examples-7b-proposals.json) | [Outcomes](paired-examples-7b-outcomes.json) |

The two tokenizers measured 16 and 55 standalone prefix tokens for d3-array and 15 and
72 for Ramda, including the newline. The full request digest for each arm is under
`inputs`. The observation's top-level prompt digest covers the shared body. The recorded
brief also retains a prose rendering for provenance. Only the selected prefix was sent.

Private replay verified all eight first user messages, models, native usage records and
zero tool counts, plus the six completed answers. A separate local comparison matched
each stored system prompt to its digest. Within each model the system texts agreed after
normalizing the four copies of the temporary directory name per session. Different path
tokens may affect total usage. The public replay reproduced the controls, grades and
measurements without session databases. It cannot verify private messages, runtime
enforcement or monetary cost. The [collector](https://github.com/dinisroxo99/hermes-nexus/commit/bedeb098105c225a7d69a76813686c1f814ca9c1)
has the same tree as the local revision recorded in proposals. The
[grader](https://github.com/dinisroxo99/hermes-nexus/commit/ddccb051c8b45a54bd155b1e644ac46dc8f6efc4)
also checks the first prompt on stopped turns with reported calls. The earlier grades
were unchanged after that check. All 24 earlier format and invocation records replayed
unchanged under their own protocols.

## Reproduce

Use the [pinned projects and Mocha tools](paired-edits.md#reproduce-grading-without-a-model)
with Node 22, Python 3.12 and a clean Nexus checkout with dependencies installed.
Use new output directories. Exit 2 with a saved report means a partial measurement.
A missing report is an error.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/grade_examples.py --projects ../edit-projects \
    --tools ../edit-tools --proposals "docs/development/paired-examples-$size-proposals.json" \
    --output "../examples-replay-$size" || test $? = 2 || exit 1
  test -s "../examples-replay-$size/result.json" || exit 1
done
python3 -B -m unittest discover -s tests -p 'test_examples*.py'
node --test tests/example-*.test.js
```

To collect a new run, prepare the [local model files, engine, tokenizer and Hermes](paired-named.md#collect-a-new-sample).
Use only trusted checkouts. Disposable clones and VM contexts do not confine arbitrary code.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/example_sessions.py --projects ../edit-projects \
    --model-size "$size" --hermes ../hermes-clean --python /path/to/venv/bin/python \
    --llama-server /path/to/llama-server --gguf "../coder-$size.gguf" \
    --retain-sessions --output "../examples-$size" || test $? = 2 || exit 1
  test -s "../examples-$size/proposals.json" || exit 1
done
```

Use the new proposals file and add `--sessions "../examples-$size/sessions"` to the grading
command for private verification. Keep the SQLite files private. Public replay checks
the declared token counts against the pinned values. Collection recounts both prefixes.

## Next experiment

The public examples caught every executable regression in this small sample. Test whether
one bounded correction with a failed public check improves acceptance over one correction
without that feedback. Keep the first attempt, reserve hidden assertions for scoring,
and report additional tokens, interruptions and accepted changes separately. Restrict
the experiment to development cases until there is evidence of a benefit.
