# ICM input references across four releases

On 15 December 2026 the [optional digest comparison](../project-intelligence/04_ICM_AND_CONTEXT_PACK.md#optional-stage-reference-check)
identified all eight content changes and all 20 matches in 32 historical file
comparisons. The other four files existed in only one of the releases in each
pair. Nexus withheld judgment on those four and on all eight additional controls.
Every request passed the earlier name check. The new comparison distinguished
changed artifacts from unchanged ones even when all required names were present.

## What changed between releases

| Project | Earlier release | Later release | Changed | Identical | Only in the earlier / later release |
|---|---|---|---|---|---|
| d3-array, `src/` | [v3.0.0](https://github.com/d3/d3-array/tree/8e32738209fa2dd8a9903a23186e9d1205c4ede6) | [v3.2.4](https://github.com/d3/d3-array/tree/94d4541626ae3ac6c847e3d4c6e31aca1a8879b4) | `ascending.js`, `median.js` | `leastIndex.js` | `set.js` / `rank.js` |
| Ramda, `source/` | [v0.27.2](https://github.com/ramda/ramda/tree/1a5d40bb143738d7366aa26e5e2957e42ecd7ce6) | [v0.30.1](https://github.com/ramda/ramda/tree/980b3bf7712adb8ad8b5d9b2c6aca525cb3cf143) | `mean.js`, `median.js` | `T.js` | `composeK.js` / `addIndexRight.js` |

The [manifest](../../scripts/benchmarks/stage-reference-cases.json) pins both Git
commits per project. The [runner](../../scripts/benchmarks/check-stage-references.mjs)
extracts four blobs per release with Git. It computes SHA-256 over the blob bytes,
confirms both differences and the shared digest, and checks that the exclusive
paths are absent in the opposite Git trees. These checks are independent of
the task context collector. The [recorded inputs and outcomes](stage-reference-results.json)
include both sets of paths, digests and each comparison. CI independently
[recomputes expected verdicts](../../tests/stage-reference-evaluation.test.js)
from the retained paths and digests without a network connection.

## Paired observations

Each release is checked out in a temporary directory. The working files must
agree with the pinned blobs before the runner adds a controlled review stage.
The stage declaration is part of the evaluation. Neither upstream library
provides it. Both calls in each pair use the same project, stage, supplied
names, task paths and diagnostics limit. One adds file references. The runner
checks that the source digest, task, policy, selected files and tests, symbols,
code references, workspaces, constraints and name coverage remain equal.

| Supplied references and observed checkout | Pairs | Files | Match | Mismatch | Unknown |
|---|---:|---:|---:|---:|---:|
| Same release on both sides | 4 | 16 | 16 | 0 | 0 |
| Earlier references against later files | 2 | 8 | 2 | 4 | 2 |
| Later references against earlier files | 2 | 8 | 2 | 4 | 2 |
| **Historical comparisons** | **8** | **32** | **20** | **8** | **4** |

There were no false mismatches or missed changes among the 28 comparable files.
Only four distinct changed paths are involved. Each was tested in both
directions. A mismatch establishes different bytes. The direction comes from
the known releases, so an arbitrary caller digest cannot establish which side
is newer, who produced the file or whether it is fit for use.

## When evidence is insufficient

Each later checkout also has two controlled request pairs. One limits source
file size to 160 bytes, excluding the stable file. The other adds a conflicting
case variant of that file, a symbolic link to it and a nested project with a
matching artifact. Each of these eight checks returned `unknown`. Case collisions
gave `ambiguous_path`. The remaining six gave `not_observed`, the same reason as
the four historical files that were absent. This prevents an exclusion from
being misreported as a content change. Unsafe caller paths are rejected before
project lookup and are tested separately.

A second local run reproduced the report byte for byte. All 12 controls without
references matched the output of [d26b335](https://github.com/dinisroxo99/hermes-nexus/commit/d26b335e7bd4bd11745d01982d75eac2457936fc)
field for field on the same checkouts. The previous [22 name checks](stage-inputs.md)
also reproduced unchanged. This deterministic evaluation uses no inference,
executes no upstream project code and cannot measure the effect on model behavior.

## Reproduce

Use Git, Linux with a case-sensitive filesystem and Node 22.22.2. Start from a
clean Nexus checkout and a fresh directory for the two local repositories.

```bash
npm ci
mkdir ../reference-projects
git clone --depth 1 --branch v3.2.4 https://github.com/d3/d3-array.git ../reference-projects/d3-array
git -C ../reference-projects/d3-array fetch --no-tags --depth 1 origin refs/tags/v3.0.0:refs/tags/v3.0.0
git clone --depth 1 --branch v0.30.1 https://github.com/ramda/ramda.git ../reference-projects/ramda
git -C ../reference-projects/ramda fetch --no-tags --depth 1 origin refs/tags/v0.27.2:refs/tags/v0.27.2
node scripts/benchmarks/check-stage-references.mjs ../reference-projects > ../references.json
cmp docs/development/stage-reference-results.json ../references.json
node --test --test-concurrency=2 tests/task-context*.test.js tests/icm*.test.js \
  tests/task-brief*.test.js tests/stage-*-evaluation.test.js tests/create-name-key.test.js
```

The runner uses only local Git transfers after setup. Run it on trusted
checkouts. Temporary directories and a bounded source observation do not
provide process isolation.
