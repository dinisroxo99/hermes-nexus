# Missing inputs for an explicit ICM stage

On 15 December 2026 the optional [stage input check](../project-intelligence/04_ICM_AND_CONTEXT_PACK.md#optional-stage-input-check)
found all 14 missing input names across 22 controlled cases. No extra names were
reported. Twelve cases lacked sufficient evidence. The check abstained in all
twelve. This measures a deterministic comparison of names. It provides no
evidence of an improvement in generated patches or agent behavior.

## Projects and ground truth

The [runner](../../scripts/benchmarks/check-stage-inputs.mjs) uses the two source
revisions, provider and caller modules, and test files in the frozen
[Examples manifest](../../scripts/benchmarks/example-cases.json). It verifies each
Git object and records a SHA-256 for each input file. The [public results](stage-input-results.json)
include both revisions, the manifest digest, all expectations, outcomes and byte deltas.

| Project | Modules | Test files |
|---|---|---|
| [d3-array](https://github.com/d3/d3-array/tree/94d4541626ae3ac6c847e3d4c6e31aca1a8879b4) | `src/leastIndex.js`, `src/scan.js` | `test/leastIndex-test.js`, `test/scan-test.js` |
| [Ramda](https://github.com/ramda/ramda/tree/980b3bf7712adb8ad8b5d9b2c6aca525cb3cf143) | `source/mean.js`, `source/median.js` | `test/mean.js`, `test/median.js` |

Neither library supplies the stage contract. The runner creates a disposable clone
per project, checks out the pinned commit and verifies the clean tree. It starts
with an absent stage and then writes a controlled `00-review/CONTEXT.md`. These
overlays are deliberately uncommitted. The four names `target`, `caller`,
`target-test` and `caller-test` refer to the real files above. Withholding a name
models a partial handoff. The files remain on disk. Neither code execution nor
workspace access depends on these labels.

Both requests select the same stage and task paths. The control omits
`suppliedInputs`. The treatment supplies a list, possibly empty. In each pair the
runner compares the task, selected files and tests, workspaces, constraints and
policy. The selected document digest must match the overlay whenever retained.
Diagnostics are disabled to check that incomplete evidence remains visible.

## Results

Each project uses the same eleven scenarios. The rows below describe one project.

| Scenario | Expected observation | Cases |
|---|---|---:|
| No names, only source names, one test missing | 4, 2 and 1 missing names respectively | 3 |
| All four supplied, explicitly empty requirements | Covered | 2 |
| No document, no declaration, duplicate key, wrong stage | Withhold conclusion | 4 |
| Truncated requested excerpt, zero document limit | Withhold conclusion | 2 |

| Across both projects | Cases | Missing names found | False positives | Omissions | No conclusion |
|---|---:|---:|---:|---:|---:|
| Existing selection without the option | 22 | 0/14 | 0 | 14 | 22 |
| Explicit input comparison | 22 | 14/14 | 0 | 0 | 12 |

Each wrong extra name counts as one false positive. An expected missing name left
unreported counts as one omission. Unknown cases have no scorable missing names.
The runner also requires the expected status and abstention reason. The control
has no input comparison by design. Its omissions describe the prior coverage gap.

The opt-in response added 20–171 UTF-8 bytes per case. The largest increase was
the four-name declaration with all names supplied. A local compatibility check
compared each of the 22 control packs with the same request and checkout on
[`c8e42c9`](https://github.com/dinisroxo99/hermes-nexus/commit/c8e42c9d3cc6ff9a6954bd345445fd5a6b0bad21).
All fields matched. A second collection reproduced the JSON byte for byte.
Separate fixture tests cover duplicate index entries, byte-budget eviction,
redaction, caller validation and the HTTP route.

## Reproduce

Use Linux with Node 22, Git, Nexus dependencies from `npm ci` and the
[pinned checkouts](paired-edits.md#reproduce-grading-without-a-model).
Only the two project directories are needed. Their Git object stores must
contain the revisions above. The runner uses local clones, an isolated project
registry and the normal task context builder. It needs no model or upstream tools.

```bash
node scripts/benchmarks/check-stage-inputs.mjs ../edit-projects > ../stage-inputs.json
cmp docs/development/stage-input-results.json ../stage-inputs.json
node --test tests/task-context*.test.js tests/icm*.test.js tests/task-brief*.test.js \
  tests/stage-input-evaluation.test.js
```

These are two repetitions of a controlled matrix. Real project teams may use
different names, formats and handoff processes. Presence of an input name says
nothing about its contents, freshness or successful review. Next, measure stale
references against known changes while preserving abstention on missing evidence.
