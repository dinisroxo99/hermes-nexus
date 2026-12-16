# Hermes Nexus

**Project Intelligence and coordination for AI coding agents**

AI models can produce more of the implementation. This project explores the
context, boundaries and project knowledge needed to make that work inspectable
and better coordinated, especially when several agents work on the same codebase.

Hermes Nexus evolved from **Hermes Project Map**, its original working name.
The new name reflects a scope that has grown beyond code visualization.

## Why this exists

For the author, Codex began as a coding assistant. As more implementation was
delegated to AI, the human focus shifted toward architecture, decomposition,
direction and validation. Experiments with Hermes, reusable profiles and ICM
inspired a broader project-intelligence layer. This is the author's development
experience, not a universal claim about those tools. [Read the evolution →](docs/VISION.md)

## The problem

Multi-agent coding needs more than the ability to generate code:

- selective context, rather than a full repository dump;
- project identity and Git/worktree awareness;
- evidence of change impact;
- explicit task boundaries;
- coordination between concurrent changes, even across different files;
- project history that does not override current code.

ICM, discovered through Clif Notes, inspired structured, selective context.
**In this design, ICM is an input to Project Intelligence, not the entire
system.** Smaller prompts alone do not establish whether two changes are compatible.

## The approach

Current context composition:

```text
Task + Project Identity / Git Revision + ICM
     + Analyzer Providers / normalized code evidence
     → bounded Task Context Pack
```

This is deterministic evidence selection, not arbitrary LLM summarization.
Packs carry provenance, limits and incomplete-coverage signals. The separate
Impact v2 operation adds bounded change-impact evidence. The effective-scope and task-conflict routes
consume these observations. The current-project question CLI retrieves symbol, test, file-impact and Git-history evidence.

## Hermes relationship

| Hermes owns execution | This project owns project intelligence |
|---|---|
| Runtime, agents, profiles/SOULs | Project identity, understanding and ICM |
| Model/provider execution | Code analysis and bounded Context Packs |
| Kanban/tasks, workers, dispatch | Impact and effective task-scope intelligence |
| Worktrees, sessions, retries | Conflict intelligence and project knowledge |

This is an ownership boundary, not a completion checklist. **The service is not
a replacement for Hermes or another orchestrator.** An AnalyzerProvider analyzes
code evidence; it is not the LLM/provider routing that belongs to Hermes.
Automatic Hermes guard integration remains planned.

## Core concepts

[Concepts →](docs/CONCEPTS.md): Profile != Model · ICM != Runtime · Project
Identity · Git Revision / Worktree · Context Pack · Analyzer Provider Layer ·
Structural vs semantic evidence · Impact · Workspace vs Effective Task Scope ·
WRITE / RESERVED / WATCH / IMPACT · Conflict Intelligence · Project Expert.

## Current status

For an installed Hermes development profile, see
[running a revision-bound task through Context and Impact](docs/development/hermes-development.md).
The command uses the selected profile's real tool dispatcher without
a model call. The same guide covers guarded delivery and release checks.

For a registered project, the service can:

- Observe file creates, moves and complete directory transfers using real source and destination evidence.
  [Scope operations](docs/development/project-operation-observation.md)
- Compare proposed tasks across revisions and report corroborated dependencies and declaration overlaps.
  [Task conflicts](docs/development/task-conflicts.md) ·
  [Comparison with 64 Git merges](docs/development/task-conflict-evaluation.md) ·
  [Shared paths when scope analysis is inconclusive](docs/development/shared-path-advisory.md) ·
  [Proposed edits and review priority](docs/development/edit-range-evaluation.md) ·
  [Checking draft revisions before merge](docs/development/draft-drift-evaluation.md) ·
  [Verified final edit intervals](docs/development/final-range-evaluation.md) ·
  [Executable contracts after clean merges](docs/development/merge-contract-evaluation.md) ·
  [Selecting checks from original coverage](docs/development/selection-evaluation.md) ·
  [Fallback for incomplete coverage](docs/development/fallback-evaluation.md) ·
  [Contract selection timing and setup costs](docs/development/timing-evaluation.md) ·
  [Git read costs and isolated blob reuse](docs/development/blob-evaluation.md) ·
  [Bounded Git tree lookups](docs/development/tree-evaluation.md) ·
  [Fallback at Git listing limits](docs/development/limit-evaluation.md) ·
  [Cost of discovering module paths](docs/development/explicit-path-evaluation.md) ·
  [Path reuse across tasks](docs/development/path-reuse-evaluation.md) ·
  [Alternating tasks under a shared byte limit](docs/development/alternating-path-evaluation.md) ·
  [Directory listings and path lists](docs/development/tree-policy-evaluation.md) ·
  [Switching after a confirmed overflow](docs/development/overflow-switch-evaluation.md) ·
  [Confirming larger Git listings](docs/development/bounded-confirmation-evaluation.md) ·
  [Exact reads for one task](docs/development/task-fallback-evaluation.md) ·
  [Collecting paths during base reads](docs/development/task-paths-evaluation.md) ·
  [Reusing paths after confirmed overflow](docs/development/confirmed-paths-evaluation.md) ·
  [Reading Git blobs in bounded groups](docs/development/batch-blobs-evaluation.md) ·
  [When an edit drops an import](docs/development/shrinking-graphs-evaluation.md) ·
  [Sizing Git blob groups](docs/development/sized-blobs-evaluation.md) ·
  [Reading large Git objects on demand](docs/development/demand-blobs-evaluation.md) ·
  [When Git object positions affect timing](docs/development/blob-position-evaluation.md) ·
  [Finding naturally large imports](docs/development/natural-graphs-evaluation.md) ·
  [How import order affects predicted reads](docs/development/import-order-evaluation.md) ·
  [Reconsidering blocked Git object groups](docs/development/reconsider-groups-evaluation.md)
- Produce a reviewable patch in an isolated Hermes worker using explicit operator grants intersected with
  fresh scope results. An independent oracle verified a real locally selected edit.
  [Guarded worker](docs/development/hermes-guarded-worker.md)
- Answer project questions through the CLI or HTTP, optionally combining current evidence with validated
  historical receipts and local-model citation selection.
  [Project questions](docs/development/project-symbol-location.md) · [Run history](docs/development/run-history.md)
- Request a bounded list of relevant symbols, affected files and candidate tests in one compact response.
  [Task brief](docs/development/task-brief.md)
- Check an ICM stage's required inputs and compare supplied file digests with the project observation.
  [Input names](docs/project-intelligence/04_ICM_AND_CONTEXT_PACK.md#optional-stage-input-check) ·
  [File references](docs/project-intelligence/04_ICM_AND_CONTEXT_PACK.md#optional-stage-reference-check) ·
  [Comparison across releases](docs/development/stage-references.md)
- Trace explicit ICM stage dependencies and inspect a closed cycle or unresolved evidence.
  [Dependency contract](docs/project-intelligence/04_ICM_AND_CONTEXT_PACK.md#optional-stage-dependency-check) ·
  [Evaluation on two projects](docs/development/stage-dependencies.md)
- Compare a proposed ICM transition with both endpoint declarations.
  [Transition contract](docs/project-intelligence/04_ICM_AND_CONTEXT_PACK.md#optional-stage-transition-check) ·
  [Paired cases](docs/development/stage-transitions.md)
- Sync a project's validated run history and observe API usage on selected Kanban workers.
  [Run history](docs/development/run-history.md) · [Worker usage](docs/development/worker-usage-observer.md)
- Reproduce measured baseline/Nexus experiments and score deterministic questions against a frozen corpus.
  [One correction with a public failure](docs/development/paired-feedback-results.md) ·
  [Executable examples and hidden checks](docs/development/paired-examples-results.md) ·
  [Named vs Once and direct call counts](docs/development/paired-once-results.md) ·
  [Named comparison on four new changes](docs/development/paired-named-results.md) ·
  [Collect and replay](docs/development/paired-named.md) ·
  [Response format calibration](docs/development/paired-format-results.md) ·
  [Two-module contracts](docs/development/paired-cross.md) ·
  [Caller preservation results](docs/development/paired-cross-results.md) ·
  [Adaptive behavior evidence](docs/development/paired-behavior.md) ·
  [Two-model comparison](docs/development/paired-behavior-results.md) ·
  [Real code changes](docs/development/paired-edit-results.md) · [Replay the acceptance tests](docs/development/paired-edits.md) ·
  [Paired repository evaluation](docs/development/paired-repository-results.md) ·
  [Paired benchmark](docs/development/paired-hermes-benchmark.md) · [Frozen evaluation](docs/development/project-question-evaluation.md) · [Verified dataset export](docs/development/validated-datasets.md)
- Check service readiness, monitor an observation window, and back up and restore the project registry and
  validated history. [Operations and recovery](docs/development/operations-and-recovery.md)

The [current development checkpoint](docs/CURRENT_STATUS.md#development-checkpoint-2026-12-14) records the
remaining product and runtime dependencies. Historical installation records follow.

Public code checkpoint `050540d0ebb3899198a5695eaec913de59cb1b8d` (merge of
PR #38) is included in this revision; the PR #38 docs/code delta is **not
copied into local installations**. Git presence is not profile installation.
This document does not auto-track HEAD. Dated 2026-09-28, `origin/main` was
observed as `643eb3ab6433389f99264bc2b0a1aff7389ddc5d` (PR #37 `--merge`;
**not** live); that SHA is now an ancestor of `050540d0`. Canonical Git
`tools.py` overlay sha256 `5dabeda0…` is on that observed main and remains
at this checkpoint (historical PR #37); content equality ≠ ancestry of
historical `e62463e` and ≠ every installed file. `provides_tools` still
exactly two names (`project_task_context`, `project_impact`). No recopy.
Live service, rollback pin, and earlier SHA inventories are in
[CURRENT_STATUS](docs/CURRENT_STATUS.md). Step 3 was historically accepted at
`4d8d23e564e355d84916b93d890762ac0c7498ee`
and composer at `e9faf6a3f1e18224479e45b0f1afa2f1ac8405c5` (main merge ff1093e7cfaf447bc063a22b8edaa3feed1e1b6d; legacy feat/787f662 not included).
Those identities are not interchangeable. E0–E7 merged as PRs #17–#24; E7 is
plugin Python; Step 4 enforcement is not started.

- **Complete:** project foundation; Step 1 Project Identity / Revision; Step 2
  Task Context Pack; Step 2.5 Analyzer Provider Layer.
- **Implemented:** local HTTP API and graph UI, bounded discovery/overview,
  canonical ICM indexing and workspace matching, persisted project identity,
  Git/worktree evidence and revision-aware caches, read-only Context Packs,
  normalized provider selection/fallback, Node.js routing through the existing
  JavaScript-capable native analyzer and snapshot-bound external data validation.
- **Complete:** Step 3 — bounded file/multi-file Impact v2 and optional test
  candidates, separate from earlier node-based graph impact.
- **Accepted two-tool publication / H-only offline adoption:** [DEV-ADOPTION-1](docs/hermes-plugin-installation.md#dev-adoption-1--approved-development-adoption),
  `project_task_context` / `project_impact` for six development profiles. Nine
  legacy tools remain deferred. G1 is rejected; R1/R2 remain OPEN/HIGH, not fixed.
- **Composer checkpoint (read-only):** `compose_effective_task_scope` exists in plugin at `e9faf6a3f1e18224479e45b0f1afa2f1ac8405c5` (main@ff1093e7...); read-only local, sem tool/rota/schemas; labels only WRITE and WATCH; RESERVED/IMPACT `not_emitted`. `feat/legacy-project-map-t_d032c9fe@787f662df941ea8461efeb0db86f51ad569a461c` / adapter 1A do not enter this delta. Step 4 not initiated as coordination/enforcement.
- **ETS caller exposure (dated 2026-09-25, not live):** pin, `scope_enabled`, SOUL and proofs in [ETS profile exposure](docs/ETS_PROFILE_EXPOSURE.md). Pin `6ebb7aaa7ae7027c3e590a51bdbf5b5935651776`; hide-by-omit — `register()` adds `project_effective_task_scope` only when `scope_enabled` is exactly true (omitted/false ≠ true). `provides_tools` stays exactly the two core tools; the ETS name does not enter the global yaml. Independent pinned copies (not symlinks) with `scope_enabled: true` on orchestrator, architect, implementer, tester, reviewer and documenter. `default` and `workspace-manager` excluded; workspace-manager has no flag. ETS is read-only classification; WRITE is not authorization. `includeTests` omitted in the plugin ≠ true; SOUL is instructions, not a wrapper. When obtaining ETS: Context, then Impact and ETS with `includeTests` true; standalone Impact keeps the tool default. Orchestrator card `t_8318a878` is the old TUI / long session (tools not loaded; `ETS_ORCHESTRATOR_EXPOSE_LIVE_PROOF_JS_NOT_EXECUTED`). After that TUI quit, a new session ran the live proof; operator-authorized record only: `evidence_found`; ETS `incomplete`; WRITE 1; WATCH 5. Incomplete ≠ safety; WRITE does not authorize.
Operator-authorized implementer, tester, and reviewer SOUL hashes and inspect live proofs for ETS profile exposure are recorded in [ETS profile exposure](docs/ETS_PROFILE_EXPOSURE.md).
- **In development:** ETS exposes bound task classifications and a read-only comparison of two scopes.
  The operator can retrieve source evidence, audit a Git diff and inspect offline telemetry. Runtime
  confinement across the ordinary gateway and continuous deployment of history collection remain open. [Development checkpoint](docs/CURRENT_STATUS.md#development-checkpoint-2026-11-09)

Native C#/.NET, TypeScript, JavaScript/JSX and Node.js analysis is **structural**,
not compiler-grade semantic analysis. Node.js remains classified as `nodejs`, but
resolves to the existing TypeScript/JavaScript analyzer for graph/search/context/
expand. CommonJS `require()` relationships and `.mjs`/`.cjs` coverage are not
complete compiler truth. Python has semantic evidence only when the optional image
is built and enabled; Go/Rust/Java remain observation-only.
Bash/PowerShell have bounded text observation. Provider
extensibility does not mean semantic support for all languages or safe execution
of arbitrary plugins.

Context source retrieval requires Linux/WSL `/proc/self/fd` verification and
otherwise fails closed to partial metadata-only evidence. Packs are bounded
observations, not complete atomic snapshots or enforced WRITE permissions.

[Current status and evidence →](docs/CURRENT_STATUS.md) ·
[AnalyzerProvider contract and proposal →](docs/project-intelligence/19_ANALYZER_PROVIDER_LAYER.md)

## Architecture

Solid paths show the current evidence boundary; the dashed history path is planned.
The Hermes adapter must be configured separately; automatic task integration is
not implied by HTTP support.

```mermaid
flowchart LR
    U[User] --> H["Hermes: agents and runtime"]
    H -->|"HTTP client"| P["Independent Project Intelligence service"]
    P --> G["Git and repository evidence"]
    P --> I["ICM and canonical documents"]
    P -.-> K["Validated project history: PLANNED"]
```

The service returns evidence to Hermes; it does not dispatch workers. The graph
UI and HTTP service remain independently usable.

[Public architecture and context-flow diagrams →](docs/ARCHITECTURE.md) ·
[Detailed technical documentation →](docs/project-intelligence/00_INDEX.md)

## Try the current service

With Node.js and npm installed, follow the
[first-run setup](docs/adding-projects.md#first-run-setup) to initialize local,
untracked configuration without overwriting existing files, adapt the project
locator and assign a persisted ID for Task Context Pack. Then run from the
repository root:

```bash
npm ci
npm start
```

Open `http://localhost:8770`. Health check: `curl http://localhost:8770/api/health`.
The server binds to all interfaces by default; keep it on a trusted local
network. See the [service reference](docs/SERVICE_REFERENCE.md) for Docker,
configuration, registration, endpoints, compatibility notes and troubleshooting.

Development verification: `npm test` and `npm run check`.

## Roadmap

```text
COMPLETE: Project foundation → Project Identity / Revision
          → Task Context Pack → Analyzer Provider Layer
          → Impact v2
IMPLEMENTED: Bounded scope operations → conflict comparisons → isolated guarded changes
             → native history ingestion → cited local Project Expert → paired evaluations
OPEN: Full host/fleet operational acceptance and generalization of benchmark outcomes
```

This follows the [active implementation plan](.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md),
not a delivery-date commitment. Context efficiency and better coordination are
objectives to evaluate, not measured savings or guarantees.

## Documentation

- [Vision](docs/VISION.md) — the author's experience and project direction.
- [Concepts](docs/CONCEPTS.md) — vocabulary, evidence levels and boundaries.
- [Architecture](docs/ARCHITECTURE.md) — current composition and future layers.
- [Current status](docs/CURRENT_STATUS.md) — checkpoint-backed capabilities.
- [Service reference](docs/SERVICE_REFERENCE.md) — current API and operations.
- [Documentation index](docs/README.md) — setup, integration and technical guides.
