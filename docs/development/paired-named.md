# Replaying the four-arm Named comparison

The [frozen protocol](paired-named-protocol.md) specifies one attempt per task, strategy and
model. The [four requests](../../scripts/benchmarks/named-cases.json) change eight previously
unedited files across d3-array and Ramda. These are isolated study forks. Each prompt already
contains both modules, the exact editable expressions and the variables in scope.

The four strategies are Baseline (no extra evidence), Full (`nexus` in the data, a JSON
import witness), Compact (a one-line import description), and Adaptive (Compact plus one
change and two preservation examples). Only the extra evidence varies within a task and
model. Every response must have a `provider:` line followed by a `caller:` line as in the
[format calibration](paired-format-results.md). A valid response can still be wrong.

| Provider | Requested behavior | Preserved direct consumer |
|---|---|---|
| `minIndex` | One-based positions and zero if absent | `leastIndex` remains zero-based with −1 if absent |
| `quantile` | Percentages in the default export | `median` remains the 50th percentile |
| `all` | False for empty arrays and strings | `none` remains true on empty input |
| `times` | Undefined at coerced zero | `repeat` returns a fresh empty array at zero |

## Collect a new sample

Use Linux with Node 22, Python 3.12 and Git. Run `npm ci` in the Nexus checkout. Prepare the
[pinned projects](paired-edits.md#reproduce-grading-without-a-model), the [two model files
and clean Hermes runtime](paired-behavior.md#collect-the-comparison) and the matching
`llama-tokenize` next to `llama-server`. Use a new directory per run. Keep SQLite records private.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/cross_sessions.py --named --projects ../edit-projects \
    --model-size "$size" --hermes ../hermes-clean --python /path/to/venv/bin/python \
    --llama-server /path/to/llama-server --gguf "../coder-$size.gguf" \
    --retain-sessions --output "../named-$size" || test "$?" = 2 || exit 1
done
```

The [collector](../../scripts/benchmarks/cross_sessions.py) saves the ordered schedule before
dispatch, verifies the runtime, rebuilds direct edges from Nexus and checks actual added token
counts against the common cap of 192. Each session has a fresh clone, home, server and no tools.
The default CLI without `--named` retains the previous cross-module study. Both collection and
grading return 2 for incomplete measurements. Inspect `measurement` and every execution state
before interpreting results. A missing or unreadable report is an error.

## Replay without inference

Prepare the [pinned Mocha and internmap tools](paired-edits.md#check-original-project-behavior-separately)
in a dedicated parent. The following example uses new local records. To replay published data
substitute `docs/development/paired-named-$size-proposals.json` for the proposals and omit
`--sessions`. Omit `--tools` to skip the original Mocha tests.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/grade_named.py --projects ../edit-projects \
    --proposals "../named-$size/proposals.json" --sessions "../named-$size/sessions" \
    --tools ../edit-tools --output "../graded-named-$size" || test "$?" = 2 || exit 1
  cat "../graded-named-$size/report.md" || exit 1
done
python3 -B -m unittest discover -s tests -p 'test_named*.py'
node --test tests/named-*.test.js
```

The [grader](../../scripts/benchmarks/grade_named.py) reconstructs the inputs from pinned
sources and binds them to the protocol, schedule, prompt, evidence and grammar. Private replay
additionally checks SQLite digests, model, tools, native counters and completed messages. The
database stores the base prompt. Extra system context is ephemeral, so its digest verifies
the selected text without independently proving delivery. Exact evidence token recounts require
the pinned tokenizer and each GGUF.

Inspect `report.md`, `edits.csv`, `result.json`, `patches/` and `references/`. Invalid answers and
answers leaving either edit unchanged fail without running a patch. `requiredCall` measures
exactly one unconditional use of the provider result alias when both expressions parse.
The percentile task edits only a call argument, so its call stays fixed and the field is null.
Read `callBinding` and `syntaxValid` to distinguish that case from an unparseable reply.

Only tested patches have regression observations. The [primary checks](../../scripts/benchmarks/named-acceptance.mjs)
execute both modules in the same graph. A primary pass requires all new, preserved provider
and preserved caller checks. The grader runs four controls per task. The [supplemental
checks](../../scripts/benchmarks/named-boundaries.mjs) were added after collection began.
These and the original upstream files diagnose limitations separately. They do not change
scores. Use only the verified pinned trees. The supplemental checks import their real modules
directly and disposable clones provide no host confinement.

Each pairwise delta uses the measured tasks shared by that pair. The four-arm `matchedTokens`
total uses the same tasks across all four strategies within one model. Missing native usage
stays unknown. Compare the task sets before making any cross-model comparison.
