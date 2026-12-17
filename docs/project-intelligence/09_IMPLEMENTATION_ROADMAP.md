# Implementation Roadmap

> **Roundtable review v4:** REVISED — approved with refinements — 2026-09-17  
> Companion review: `reviews/09_IMPLEMENTATION_ROADMAP_ROUNDTABLE.md`


## Implementation and acceptance

Use the [implementation snapshot](../CURRENT_STATUS.md#implementation-snapshot)
for current capabilities and [coordination status](../../coordenacao/STATUS.md)
for the next authorized action. The [November delivery table](../CURRENT_STATUS.md#development-checkpoint-2026-11-09)
records evidence for steps 4–9 at that checkpoint. The numbered phases below
are the original design order, not a list of missing features.

## Guiding rule

Do not start by building more orchestration.

Strengthen the Project Intelligence path and integrate it with the orchestration Hermes already provides.

Nexus is for personal, local use in a controlled environment with trusted internal providers. Prioritize functional correctness, data integrity, simplicity, maintainability, and real usage scenarios. Do not make defensive improvements for artificial scenarios a delivery gate.

## Stabilization before NEX-ARCH-06

The M6 publication NO-GO at `0be785e` prompted stabilization. The later scoped
closures below supersede that decision only for the accepted work. They do not
reopen NEX-ARCH-04/05, authorize a successor or establish production readiness.

| Item | Scope | Status |
| --- | --- | --- |
| [NEX-STAB-01](../../coordenacao/tarefas/NEX-STAB-01.md#encerramento-no-âmbito-localgit) | ICM artifact readiness, mandatory refusals/limits, evidence provenance, identifiable module loads and architecture policy. | Closed at `2fb1616` for the current local/Git scope. In-memory receipt limitation deferred; structural candidate archived. Scoped Git publication GO, not published by this decision. |
| [NEX-STAB-02 — prioridade dos caminhos explícitos](../../coordenacao/tarefas/NEX-STAB-02.md) | Prefer [eligible explicit paths](04_ICM_AND_CONTEXT_PACK.md#explicit-path-priority) during collection, selection and byte trimming; report observed omissions. | Closed and accepted for the M2 functional scope at `92ce1bc`. Both commits match the validated delta; 94 focused tests and independent review reused. Scoped technical GO for Git publication, not a push or rollout. |
| NEX-STAB-03 — comunicação de incompletude | Compare the full result and the final Hermes summary from the same authorized invocation. M6 confirmed that the API and plugin preserve the indicators; loss in the summary is unproven. Fix only the layer shown to drop them. | Future proposal, not started. |
| NEX-STAB-04 — precisão da análise de impacto | Separate built-in import provenance from homonymous local declarations. Preserve the local-import control while removing the false test association observed for `node:util`, `format.js` and `format.d.ts`. | Future proposal, not started. |
| NEX-STAB-05 — paridade `workflowStage` | The [base plugin](../hermes-tool-integration.md#tool-availability) does not expose the HTTP field. Decide whether to retain that boundary or add parity. If parity is approved, preserve identity checks and rejection of invalid input. The divergence predates the M6 interval. | Future proposal, not started; contract decision required. |

NEX-ARCH-06 remains unstarted. It and any evidence collection on real projects
require separate authorization. The remote CI Lite and second-project release
checks remain separate from this stabilization queue.

## Current roadmap terminology

The numbered list below is the broader historical phase order. It is not
the active-plan step numbering.

```
Current roadmap terminology:
Step 4 = Effective Task Scope
Step 5 = Conflict Engine
Step 6 = Hermes Guard integration
```

Former “Phase 2 — Scope/Conflict Engine” spans more than one Roadmap Step:
impact normalization is largely Roadmap Step 3 (implemented); scope
resolution is Roadmap Step 4; task-to-task overlap detection is Roadmap
Step 5. Historical Phase 3 Hermes Guard maps to Roadmap Step 6. This
mapping does not implement any of those steps. See
[38_STEP4_ENTRY_CONTRACT.md](38_STEP4_ENTRY_CONTRACT.md).

## Phase order

```text
0. Re-verify repository state
0.5 Stabilize projectId / board / worktree identity
1. ICM Resolver + Context Pack
2. Impact → Scope → Conflict Engine
3. Hermes Guard / Kanban integration
4. Hermes telemetry ingestion
5. Project Expert
6. Observability / Learning Data
7. Benchmark and optimize
```

## Phase 0 — Re-verify repository

Before changing code:

```bash
git status
git log --oneline -15
npm test
npm run check
```

Then inspect:

```text
src/lib/analyzer-service.js
src/lib/project-discovery.js
src/lib/project-registry.js
intelligence route files
ICM modules
existing Hermes plugin/integration
tests/
docs/
```

Output:

```text
docs/current-state-verified.md
```

Do not implement from assumptions contained in this pack if the repository has evolved.

## Phase 0.5 — Project identity and isolation

Deliver:

```text
stable projectId
board → project mapping
worktree → parent project resolution
cross-project query guards
```

Do this before project-scoped memory/history is added.

## Phase 1 — ICM Resolver + Context Pack

Deliver:

```text
ICM discovery/parse/validate/resolve
project task context
bounded Context Pack
revision/source metadata
```

No agent routing.

No provider routing.

No Kanban implementation.

## Phase 2 — Scope/Conflict Engine

Deliver:

```text
impact normalization
WRITE/RESERVED/WATCH/IMPACT
task-to-task overlap detection
revision invalidation
explainable conflict result
```

Do not build a distributed scheduler.

## Phase 3 — Hermes integration

Deliver a thin integration/plugin:

```text
task claim → prepare context/scope
pre LLM → inject bounded context
pre tool → scope guard
completion → record result
```

Reuse Hermes Kanban/worktrees.

## Phase 4 — Hermes telemetry ingestion

Ingest runtime-native task/run/tool/API/token telemetry and attach Project Map context/scope metadata. Do not build a competing task lifecycle database.

## Phase 5 — Project Expert

Start without fine-tuning.

Deliver:

```text
ask_project
project-scoped retrieval
read-only answer synthesis
evidence/citations to code/project artifacts
history retrieval
```

Use a small local model if viable.

## Phase 6 — Observability / training data

Deliver:

```text
runs
events
metrics
feedback
artifact references
dataset export
```

Do not train a new model yet.

Collect clean data first.

## Phase 7 — Evaluation

Compare:

```text
Hermes baseline
vs
Hermes + Project Map bounded context
```

Measure:

```text
success rate
prompt tokens
completion tokens
tool calls
time
retries
human corrections
conflict incidents
```

Only after evidence should further architecture be added.

## Recommended merge discipline

Each phase should be split into micro-commits:

```text
tests first / contract first
implementation
routes/integration
docs
```

After every commit:

```bash
npm test
npm run check
git diff --check
git status
```

## Phase gates

A phase does not start solely because the previous code was merged.

Required gates:

```text
tests green
docs updated
source-of-truth owner clear
rollback/rebuild path defined
security implications reviewed
benchmark baseline captured when relevant
```

Cross-cutting Phase 0.5 also includes the canonical entity model from `30_STATE_AND_DATA_MODEL.md`.
