# Two-module response format calibration

On 14 December 2026 the Named format produced one accepted change in four matched
comparisons. Lines produced none. The [predeclared rule](paired-format-protocol.md) selects
Named for the next experiment. One paired win on two development tasks is a weak signal.
The four context strategies still need a separate comparison using fresh requests.

## What changed

The [previous comparison](paired-cross-results.md) found 29 pairs of numbers in 32 answers.
This run held both source files and the change request fixed within each pair. The Lines
instructions number the two edit locations and require unlabelled replies. Named supplies
role labels in the instructions and requires the following two prefixes in the grammar root.

```text
provider: <replacement expression>
caller: <replacement expression>
```

The [parser](../../scripts/benchmarks/calibration-parse.mjs) removes the labels before the
shared AST checks. Only the trusted alias `result` can restore the existing call. It must
appear exactly once, unconditionally. Only the two approved expression spans may change.
The named format changes both the instructions and the constrained decoder. The comparison
cannot isolate their individual effects. Both formats received no supplementary evidence.

## Results

| Qwen2.5-Coder | Format | Valid syntax | Required call kept | Patches tested | Accepted | Total tokens |
|---|---|---:|---:|---:|---:|---:|
| 1.5B | Lines | 2/2 | 0/2 | 0 | 0/2 | 2,122 |
| 1.5B | Named | 2/2 | 0/2 | 0 | 0/2 | 2,151 |
| 7B | Lines | 2/2 | 0/2 | 0 | 0/2 | 2,122 |
| 7B | Named | 2/2 | 2/2 | 1 | 1/2 | 2,154 |

Each row totals two fresh, local Hermes sessions. All eight completed with one API call
and zero tool calls each. Named used 29 more tokens at 1.5B and 32 more at 7B over the two
tasks. All four Lines answers returned the same pair of numbers, `1.1` and `1.2`. Both 1.5B
Named answers also omitted the required call. All these pairs were rejected before patching.

With Named, 7B returned the following for the d3-array task.

```text
provider: null
caller: result || empty
```

The grader expanded `result` to `transpose(arguments)` and `empty` to a new array literal.
The resulting patch returns null for a matrix with zero rows and keeps `zip()` returning
a fresh empty array. It passed 4 new, 7 provider and 8 caller checks. It passed all five
original zip tests and five of six transpose tests. The remaining test expects the old
return value for zero rows. The patch applies to this fork requirement only.

For Ramda, Named at 7B preserved the call in the proposed consumer but repeated the existing
`isNil` expression. The atomic grader rejected the pair as unchanged. No caller regression
rate is available for groups without a tested patch. The one tested patch had no regressions.

## Controls and verification

The [two new cases](../../scripts/benchmarks/calibration-cases.json) use the same pinned
d3-array and Ramda revisions as the earlier study. Each original and caller-only control
failed every new requirement. Provider-only edits passed the new requirements and broke two
caller checks per task. The two complete references passed all 38 primary checks. They
passed all six selected upstream caller tests. Two of seven provider tests encode superseded
requirements. The Ramda fork intentionally includes the empty string in `isNil` while keeping
`isNotNil("")` true. Neither library was modified upstream.

The two models used the same collector developed on `4987957`. Each proposal file records
the implementation digest and pinned runtime. The original run checked the private snapshot
hashes, messages, model, tool counts and native usage. Public replay reproduced every record
except the private verification flags. The shared code also reproduced all 32 earlier scores,
checks and upstream diagnostics with their original instructions and grammar.

| Model | Input records | Grading records |
|---|---|---|
| 1.5B | [Proposals](paired-format-1.5b-proposals.json) | [Outcomes](paired-format-1.5b-outcomes.json) |
| 7B | [Proposals](paired-format-7b-proposals.json) | [Outcomes](paired-format-7b-outcomes.json) |

## Reproduce the decision

Use the [project setup](paired-edits.md#reproduce-grading-without-a-model) and
[Mocha tools](paired-edits.md#check-original-project-behavior-separately) from the earlier
study with Node 22 and Python 3.12. Choose fresh output directories. Public grading does
not need a model. Omit `--tools` to skip the compatibility diagnostic.

```bash
for size in 1.5b 7b; do
  python3 -B scripts/benchmarks/grade_calibration.py --projects ../edit-projects \
    --proposals "docs/development/paired-format-${size}-proposals.json" \
    --tools ../edit-tools --output "../format-replay-$size"
done
PYTHONPATH=scripts/benchmarks python3 -B - <<'PY'
import json
from pathlib import Path
from calibration_summary import compare
print(compare([json.loads(Path(f"../format-replay-{size}/result.json").read_bytes()) for size in ("1.5b", "7b")]))
PY
python3 -B -m unittest discover -s tests -p 'test_calibration*.py'
node --test tests/calibration-*.test.js
```

For a new collection use [the existing local model setup](paired-cross.md#collect-locally).
Replace `cross_sessions.py` with `calibration_sessions.py`, use new output directories and
keep the same two model sizes. Supply the resulting proposal file and its matching private
`--sessions` directory to the calibration grader. Keep all existing records intact.

For the next strategy comparison freeze the Named labels, prompt structure and grammar root
used here. Keep the two development cases out of the evaluation set. Require hidden executable
checks and original, provider-only, caller-only and complete reference controls on every new
task. The existing production defaults remain unchanged.
