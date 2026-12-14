# Repository evaluation on 14 December 2026

[Reproduce the measurements](paired-repository-benchmark.md) · [Current status](../CURRENT_STATUS.md#development-checkpoint-2026-12-14)

**Keep the default analyzer and context strategy unchanged.** The opt-in path selector found substantially
more of the requested import graph on these two revisions. None of the 14 scored Hermes answers passed.
Six further attempts could not be scored.

## What reproduced

The original eight-file fixture contains three questions repeated twice. We rescored all 12
[0.5B pilot answers](paired-hermes-results.json) and all 18
[original Coder answers](paired-hermes-coder-results.json). The pilot still has zero successes per arm.
For the Coder runs we regenerated and checked the task and evidence hashes, rescored the answers and
recomputed paired token differences. The original databases were unavailable for a fresh counter audit.

| Cohort | Baseline | Full | Compact | Median compact minus full prompt tokens | Median compact minus baseline |
|---|---:|---:|---:|---:|---:|
| Original Coder | 2/6 | 2/6 | 2/6 | −142 | +73 |
| [New Coder replay](paired-hermes-coder-replay.json) | 3/6 | 2/6 | 2/6 | −142 | +73 |

The replay used the [frozen protocol](paired-hermes-coder-protocol.md), the same 18 input and projection
hash pairs, model and engine fingerprints, pinned Hermes checkout, settings and arm order. Each retained
database matched its SHA-256 and the independent reader reproduced its counters. Each replay prompt
used 153 more native tokens than its historical counterpart. The available historical evidence cannot
identify the source of that common offset. A fixed seed and prompt hashes did not guarantee identical
responses. Keep the two cohorts separate.

All Coder fixture sessions recorded one model call and no tool reads. The earlier full and compact arms
both exposed test files in the general impact list for a production-only question. The model included
extraneous tests. All six original successes were on test selection. In the replay, only the first
baseline response to the production impact question added a success. No rendering solved the rounding
defect. Shorter formatting preserved the membership ambiguity and provided no file contents for the fix.

## What the real projects show

The [retrieval observations](paired-repository-retrieval.json) retain the revision, source digest, snapshot
token, provider identities, coverage, selected paths, witness distances, brief hashes and generation times.
The [case manifests and verification command](paired-repository-benchmark.md#frozen-questions-and-acceptance)
define the expected paths. V8 parsed 200 Nexus and four p-limit Git blobs independently of the Nexus
provider. The resulting 28 and two expected sets all agreed. No benchmark project code was executed.

| Role | Cases | Default hits / expected | Default returned | Default exact sets | Experimental hits / expected | Experimental exact sets |
|---|---:|---:|---:|---:|---:|---:|
| Production consumers | 22 | 45/110 | 56 | 0 | 110/110 | 22 |
| Tests | 8 | 3/10 | 3 | 2 | 10/10 | 8 |
| Total | 30 | 48/120 | 59 | 2 | 120/120 | 30 |

Default precision was 81.4% and recall 40.0%. The experimental brief returned exactly 120 paths, giving
100% for both **on this development set**. Both measurements use the actual delivered path lists.
All 28 Nexus cases reported partial standard coverage including source limits. The experiment always
reports partial structural evidence. The 2,048-byte rendering budget dropped no selected item.

- The 11 unexpected default paths were tests in production lists. For p-limit, the default impact list
  associated both test programs with the declaration file and returned neither as a candidate test.
  The experimental graph binds the JavaScript import literally and the TypeScript check to the declaration.
- Post-hoc filtering of the experimental witnesses by maximum distance gives 51, 86, 107, 119 and 120
  hits at one through five hops. At two hops 12 sets were exact. Of the 72 default misses, 34 were
  farther than two hops and 38 were within two. Depth alone cannot account for all the misses.
- These cases helped develop the selector. They overlap through shared routing modules and include
  only two projects. The provider, graph granularity, depth, role heuristic and rendering changed together.
  These data do not establish the contribution of any one change or generalization to semantic dependencies.
- Median per-question generation was 4,693 ms for Context Pack plus Impact and 1,362 ms for the
  role-specific Impact brief. The operations produce different evidence and ran in fixed order on a
  shared CPU alongside other work. No latency or end-to-end speedup claim follows.

## Hermes on the five core questions

The agent received a sorted source inventory plus the question. Each attempt had the same available
read tool and no write tool. The experiment fixed 20 positions across four arms before starting.
The [individual session observations](paired-repository-sessions.json) preserve the original outcomes.

| Arm | Planned | Scored | Passed | Wrong set | Invalid answer | Timeout | Agent error |
|---|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 5 | 3 | 0 | 1 | 2 | 2 | 0 |
| Full | 5 | 3 | 0 | 1 | 2 | 1 | 1 |
| Compact | 5 | 4 | 0 | 1 | 3 | 1 | 0 |
| Adaptive | 5 | 4 | 0 | 3 | 1 | 1 | 0 |

Three of five groups have completed responses and native usage for all four arms. The registry-readiness
question timed out in all four. On the operation-tree question, baseline timed out and Hermes stopped
the full arm for repetition. The 135-second worker timeout and all other budgets were kept fixed.
The host was shared and some validation overlapped with inference. These results cannot attribute the
timeouts to a specific arm or support a speed comparison.

| Median paired difference on three complete groups | Prompt tokens | Total tokens |
|---|---:|---:|
| Full minus baseline | +200 | +199 |
| Compact minus baseline | +38 | +77 |
| Adaptive minus baseline | +38 | +49 |
| Adaptive minus full | −162 | −151 |

No tool calls were recorded in the 15 sessions with read telemetry. Some p-limit responses printed
a tool request as text. No usage was imputed to the five timeouts. The independent database reader
reproduced the 15 retained sessions and their file hashes. Hermes turn calls differed from persisted
API counts on the first compact answer (2 versus 1) and the interrupted full answer (1 versus 0).
The table uses persisted counters. Neither price estimates nor actual charges were observed.

On the five questions the default retrieval returned 3 of 13 requested paths and the adaptive brief
returned all 13. With the pinned server tokenizer, minified expected JSON took 6–38 tokens for these
questions and 6–75 across all 30, below the 160-token completion cap. A longer generated response
can still exhaust that budget.

## Interpretation and next test

A four-file answer was present in the adaptive system context for the first Nexus task. The model
returned just the target path. This is a concrete case where retrieval succeeded and answer use failed.
The Nexus user prompts contained 7,593–7,638 characters, including the complete source inventory.
The p-limit prompts contained 380–426. The longer inventory, evidence placement, small model and
tool-use behavior are plausible factors. The design cannot isolate their effects.

Use a held-out repository and predeclare the expected patch, boundary tests, unchanged files and failure
policy. First compare the same verified evidence in two placements with a fixed file inventory and
an idle host. Then test authorized small patches through the existing guarded worker. Measure regressions
and first-attempt acceptance before promoting a strategy. The present results do not establish the
product targets for token savings, rework, elapsed time, acceptance or conflict detection.

## Provenance

Nexus started at PR #79, `e6e65acbf14324a2f62e0999983fb49a379ddfdc`. Tests used Linux, Node 22.22.2,
Git 2.43.0, Python 3.12.3 for the driver and Python 3.11.15 for the Hermes worker. The original replay
used the starting code. Repository inference ran from an isolated development snapshot based on local
`75c0646`. The two project revisions remained pinned. The implementation hash covers producer source,
benchmark scripts and the dependency lockfile. The separate manifest hashes bind the questions.

The checked-in observations preserve the recording format used during development. Later changes added
per-case timing, clearer missing-data handling, explicit read-limit exclusions and execution counts.
Regeneration checked the five standard projections and adaptive texts against the recorded inputs.
One invalid answer contained a random temporary directory name. Its published text substitutes
`<temporary-trial>` and retains the original SHA-256. Rescoring produced the same result.
Native database contents remain private. Timing, session files and implementation fingerprints are
run-specific. The [observation tests](../../tests/test_paired_observations.py) rescore the published
answers and path sets without needing model assets.

## Validation record

The original Linux Node suite passed 1,897 tests with 15 skipped. On the combined changes,
`npm run check` passed and `npm test -- --test-reporter=tap` passed 1,919 with zero failures
and 15 skipped. The skips cover the 14 optional Serena/Docker checks and the opt-in guarded
worker. The CI Lite Python selections ran 385 tests with three skips and zero failures.
They retain the two host-specific plugin exclusions. All nine frozen project questions passed.

The [ICM branch CI run](https://github.com/dinisroxo99/hermes-nexus/actions/runs/49273472876)
passed separately. Its first run caught an edit to the revision-bound ICM authority document.
Restoring that document and keeping examples in the Context Pack contract preserved the
original witness. The new evaluation runner and observations were tested locally in Linux.
