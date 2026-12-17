# Documentation

[Project home](../README.md)

## Start here

| Question | Read |
|---|---|
| Why does this project exist? | [Vision](VISION.md) |
| What do the terms mean? | [Concepts](CONCEPTS.md) |
| How does it fit with Hermes? | [Public architecture](ARCHITECTURE.md) |
| What can I use now? | [Implementation snapshot](CURRENT_STATUS.md#implementation-snapshot) |
| How do I start? | [First-run setup](adding-projects.md#first-run-setup) · [First Context Pack](SERVICE_REFERENCE.md#task-context-pack) |
| What can my Hermes profile call? | [Tool availability](hermes-tool-integration.md#tool-availability) · [Installation](hermes-plugin-installation.md#installing-the-tracked-plugin) |
| Do two tasks overlap? | [Task conflicts](development/task-conflicts.md) |
| Where is a symbol, or which tests might be affected? | [Project questions](development/project-symbol-location.md) |
| Which paths changed, or is a proposed destination absent? | [Diff audit](development/task-diff-audit.md) · [Create observation](development/create-observation.md) |
| What can I measure from actual sessions and logs? | [Session usage](development/session-usage.md) · [Log comparison](development/log-inspector.md) |
| How do I propose an isolated edit or a directory move? | [Guarded worker](development/hermes-guarded-worker.md) · [Scope operations](development/project-operation-observation.md) |
| How are accepted runs and service recovery verified? | [Run history](development/run-history.md) · [Operations](development/operations-and-recovery.md) |
| How do I get a compact task summary? | [Task brief](development/task-brief.md) |
| How do I observe individual worker requests? | [Worker usage](development/worker-usage-observer.md) |
| How much did the measured model use? | [Paired benchmark](development/paired-hermes-benchmark.md) |
| Can I export verified learning examples? | [Validated datasets](development/validated-datasets.md) |
| How is question retrieval evaluated? | [Frozen question suite](development/project-question-evaluation.md) |
| What defects remain open or deferred? | [Known issues and deferred technical debt](KNOWN_ISSUES.md) |
| How do I run it or call the API? | [Service reference](SERVICE_REFERENCE.md) |
| How is bounded specialist work planned and admitted? | [Orchestration V1](orchestration/00_OVERVIEW.md) |

For host-specific evidence, see the [development checkpoint](development/hermes-development.md#installed-development-checkpoint-2026-12-16).
For pending delivery checks, see [release criteria](development/hermes-development.md#release-criteria).
A recorded installation is not a guarantee about another checkout or profile.

## Setup and service guides

- [Service reference](SERVICE_REFERENCE.md) — local/Docker quick starts, current
  endpoints, discovery/registration, configuration and examples formerly in README.
- [Adding projects](adding-projects.md) — registration, identity and locations.
- [Analyzer implementation](analyzers-implementation.md) — analyzer internals.
- [Analyzer execution and troubleshooting](analyzers-execution.md) — operation
  and troubleshooting.
- [Hermes integration](hermes-tool-integration.md) — base and optional tools,
  client-side revision checks, provenance and fallback.
- [Hermes plugin setup guide](hermes-plugin-installation.md) — DEV-ADOPTION-1,
  revision-pinned configuration/rollback, legacy deferral and INFRA-1 status.
- [Project ICM](project-icm.md) — canonical manifest and index contracts.
- [Effective task scope HTTP route](effective-task-scope-http-route.md) — `POST .../effective-task-scope` feature record.
- [Step 4 first RESERVED item (Track B)](step4-reserved-track-b-item.md) — first nonempty `RESERVED` item from the Track B witness.
- [Track A1 symbol resolution](track-a1-symbol-resolution.md) — Track A1 declaration-evidence producer/adapter feature record.
- [Symbol-target completeness witness](symbol-target-completeness-witness.md) — in-repo ArchW completeness witness producer feature record.
- [ETS A1+completeness consume](effective-task-scope-symbol-consume.md) — Slice 4 (bounded) ETS consume of A1+completeness witness (PR #57).
- [ETS adapter witness pass-through](effective-task-scope-adapter-witness-passthrough.md) — Slice 4 (bounded) C1: adapter forwards an optional completeness-witness envelope (PR #59); not Step 4 complete.
- [ETS explicit create intent](effective-task-scope-create-intent.md) — historical slices and conditions for classification, not authorization.
- [Create-destination absence witness](create-destination-absence-witness.md) — the pure-input absence witness v1 (S2a) producer (D0+D1, PR #62), adapter allow-list (D2, PR #63) and composer consumption (D3, PR #64); no FS create.

The tracked plugin is delivered in source, not automatically installed into the
approved fleet. Legacy examples are archived, not the current procedure. For Hermes
commands and runtime capabilities, use the
[official Hermes documentation](https://hermes-agent.nousresearch.com/docs/).

## Technical architecture

Start with the [Project Intelligence technical index](project-intelligence/00_INDEX.md).
It links the existing detailed contracts, target design and cross-cutting
architecture without duplicating them in the public overview.

Useful entry points:

- [Architecture decisions](project-intelligence/02_DECISIONS_FROM_CHATS.md).
- [Target architecture](project-intelligence/03_TARGET_ARCHITECTURE.md).
- [Implemented Context Pack contract](project-intelligence/04_ICM_AND_CONTEXT_PACK.md).
- [Project identity and revision contract](project-intelligence/18_PROJECT_IDENTITY_AND_ISOLATION.md).
- [Analyzer Provider Layer](project-intelligence/19_ANALYZER_PROVIDER_LAYER.md) —
  implemented normalization, external data validation and optional Serena/Python execution.
- [Serena/Python runtime](../docker/serena-python/README.md) — pinned image build,
  opt-in configuration, sandbox contract and real integration tests.
- [Scope, impact and conflicts](project-intelligence/06_SCOPE_IMPACT_CONFLICTS.md).
- [State ownership and data model](project-intelligence/30_STATE_AND_DATA_MODEL.md).
- [Project Expert data pipeline](project-intelligence/26_PROJECT_EXPERT_DATA_PIPELINE.md).
- [Knowledge precedence and drift](project-intelligence/28_KNOWLEDGE_PRECEDENCE_AND_DRIFT.md).
- [Technical roadmap](project-intelligence/09_IMPLEMENTATION_ROADMAP.md).

For implementation, follow [AGENTS.md](../AGENTS.md) and its active-plan pointer.
This public documentation does not supersede that plan or authorize another
implementation phase. Historical phase numbers and active-plan step numbers
are different sequences; use capability names and verified commits to compare.

## Reusable diagrams

All diagrams are Mermaid text; no binary image assets are required.

| Diagram | Location |
|---|---|
| Codex → Hermes → Profiles → ICM → Project Intelligence | [Vision](VISION.md#how-the-problem-emerged) |
| User → Hermes → Project Intelligence → repository/knowledge | [Architecture](ARCHITECTURE.md#system-boundary) |
| Context, Impact, Task Brief, scope and conflict comparison | [Task flow](ARCHITECTURE.md#task-flow) |
| WRITE / RESERVED / WATCH / IMPACT across parallel tasks | [Concepts](CONCEPTS.md#write--reserved--watch--impact) |
| Project questions, validated history and optional synthesis | [Project Expert](ARCHITECTURE.md#project-expert) |

The README also includes a compact system-boundary diagram. Keep implemented,
planned and proposed labels, groups and line styles when reusing diagrams.

## Evaluation records

These reports describe particular samples and revisions, not service guarantees.

<details>
<summary>Conflict, selection and Git observation studies</summary>

- [Comparison with 64 Git merges](development/task-conflict-evaluation.md)
- [Shared paths when scope analysis is inconclusive](development/shared-path-advisory.md)
- [Proposed edits and review priority](development/edit-range-evaluation.md)
- [Checking draft revisions before merge](development/draft-drift-evaluation.md)
- [Verified final edit intervals](development/final-range-evaluation.md)
- [Executable contracts after clean merges](development/merge-contract-evaluation.md)
- [Selecting checks from original coverage](development/selection-evaluation.md)
- [Fallback for incomplete coverage](development/fallback-evaluation.md)
- [Contract selection timing and setup costs](development/timing-evaluation.md)
- [Git read costs and isolated blob reuse](development/blob-evaluation.md)
- [Bounded Git tree lookups](development/tree-evaluation.md)
- [Fallback at Git listing limits](development/limit-evaluation.md)
- [Cost of discovering module paths](development/explicit-path-evaluation.md)
- [Path reuse across tasks](development/path-reuse-evaluation.md)
- [Alternating tasks under a shared byte limit](development/alternating-path-evaluation.md)
- [Directory listings and path lists](development/tree-policy-evaluation.md)
- [Switching after a confirmed overflow](development/overflow-switch-evaluation.md)
- [Confirming larger Git listings](development/bounded-confirmation-evaluation.md)
- [Exact reads for one task](development/task-fallback-evaluation.md)
- [Collecting paths during base reads](development/task-paths-evaluation.md)
- [Reusing paths after confirmed overflow](development/confirmed-paths-evaluation.md)
- [Reading Git blobs in bounded groups](development/batch-blobs-evaluation.md)
- [When an edit drops an import](development/shrinking-graphs-evaluation.md)
- [Sizing Git blob groups](development/sized-blobs-evaluation.md)
- [Reading large Git objects on demand](development/demand-blobs-evaluation.md)
- [When Git object positions affect timing](development/blob-position-evaluation.md)
- [Finding naturally large imports](development/natural-graphs-evaluation.md)
- [How import order affects predicted reads](development/import-order-evaluation.md)
- [Reconsidering blocked Git object groups](development/reconsider-groups-evaluation.md)

</details>

<details>
<summary>Paired experiments, question retrieval and dataset export</summary>

- [One correction with a public failure](development/paired-feedback-results.md)
- [Executable examples and hidden checks](development/paired-examples-results.md)
- [Named vs Once and direct call counts](development/paired-once-results.md)
- [Named comparison on four new changes](development/paired-named-results.md)
- [Collect and replay](development/paired-named.md)
- [Response format calibration](development/paired-format-results.md)
- [Two-module contracts](development/paired-cross.md)
- [Caller preservation results](development/paired-cross-results.md)
- [Adaptive behavior evidence](development/paired-behavior.md)
- [Two-model comparison](development/paired-behavior-results.md)
- [Real code changes](development/paired-edit-results.md)
- [Replay the acceptance tests](development/paired-edits.md)
- [Paired repository evaluation](development/paired-repository-results.md)
- [Paired benchmark](development/paired-hermes-benchmark.md)
- [Frozen evaluation](development/project-question-evaluation.md)
- [Verified dataset export](development/validated-datasets.md)

</details>

## Historical material and naming

The deep architecture directory retains historical checkpoints, decision
provenance and review/audit documents. They are useful for tracing rationale,
not proof of the current implementation. They are not required reading for a
new visitor or normal task context.

**Hermes Nexus** evolved from **Hermes Project Map**. Older proposals use
`project_map_*` names; they are not the registered tools of the current plugin.
“Agent OS” in those designs refers to runtime responsibilities owned by Hermes.

Numbered technical filenames are preserved. Two documents use the `19_` prefix:
the implemented analyzer-provider contract and the planned Hermes telemetry
design. Refer to their full filenames rather than renumbering or conflating them.
